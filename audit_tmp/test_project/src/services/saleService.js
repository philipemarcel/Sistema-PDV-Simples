import { getDatabase } from '../config/database.js';
import { PromotionService } from './promotionService.js';

export class SaleService {
  constructor(db = null) {
    this._customDb = db;
    this.promotionService = new PromotionService(db);
  }

  get db() {
    return this._customDb || getDatabase();
  }

  /**
   * Finaliza uma venda utilizando transações atômicas ACID.
   * Em caso de qualquer erro ou estoque insuficiente, o SQLite desfaz 100%
   * das operações via Rollback automático.
   */
  createSale({ usuario_id, cliente_id = null, itens = [], forma_pagamento, pagamentos = [], parcelas = 1, valor_pago = null, acrescimo = 0, total_acrescimo = 0, acrescimo_cartao = undefined, acrescimo_loja = undefined }) {
    if (!usuario_id) {
      throw new Error('Usuário/Operador responsável pela venda é obrigatório.');
    }

    if (!Array.isArray(itens) || itens.length === 0) {
      throw new Error('A venda deve conter pelo menos um item.');
    }

    const formasValidas = ['DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'MULTIPLO', 'CREDITO_LOJA'];
    if (!formasValidas.includes(forma_pagamento)) {
      throw new Error(`Forma de pagamento inválida. Escolha entre: ${formasValidas.join(', ')}.`);
    }

    const parcelasNum = Math.max(1, parseInt(parcelas, 10) || 1);
    if (!['CARTAO_CREDITO', 'PIX', 'CREDITO_LOJA', 'MULTIPLO'].includes(forma_pagamento) && parcelasNum > 1) {
      throw new Error('Parcelamento permitido apenas para pagamento com Cartão de Crédito, PIX, Crediário ou Múltiplos.');
    }

    // Executa tudo dentro de uma Transação ACID no SQLite
    return this.db.transaction(() => {
      let totalBruto = 0;
      let totalDesconto = 0;
      const itensProcessados = [];

      // 1. Validação de estoque e cálculo de preços item por item
      for (const item of itens) {
        const { produto_id, quantidade, desconto = 0 } = item;

        if (!produto_id) {
          throw new Error('ID do produto não informado em um dos itens.');
        }

        const qtd = parseInt(quantidade, 10);
        if (isNaN(qtd) || qtd <= 0) {
          throw new Error(`Quantidade inválida para o produto ${produto_id}.`);
        }

        // Busca o produto com bloqueio de leitura
        const prod = this.db.prepare(`
          SELECT id, nome, categoria_id, preco_venda, quantidade_estoque, ativo
          FROM produtos
          WHERE id = ?
        `).get(produto_id);

        if (!prod) {
          throw new Error(`Produto com código/SKU "${produto_id}" não foi encontrado.`);
        }

        if (prod.ativo !== 1) {
          throw new Error(`O produto "${prod.nome}" está inativo para vendas.`);
        }

        // Verificação estrita de estoque (Evita concorrência e estoque negativo)
        if (prod.quantidade_estoque < qtd) {
          throw new Error(
            `Estoque insuficiente para o produto "${prod.nome}". Solicitado: ${qtd}, Disponível em estoque: ${prod.quantidade_estoque}.`
          );
        }

        const precoUnit = prod.preco_venda;
        const subtotalBruto = precoUnit * qtd;

        // Se não foi passado desconto manual, verifica se há promoção ativa para o produto ou categoria
        let descValor = Math.max(0, parseFloat(desconto) || 0);
        if (descValor === 0) {
          const promoCheck = this.promotionService.calculateBestDiscount(prod.id, prod.categoria_id, precoUnit);
          if (promoCheck.desconto > 0) {
            descValor = promoCheck.desconto * qtd;
          }
        }

        const subtotalLiquido = Math.max(0, subtotalBruto - descValor);

        totalBruto += subtotalBruto;
        totalDesconto += descValor;

        itensProcessados.push({
          produto_id: prod.id,
          nome: prod.nome,
          quantidade: qtd,
          quantidade_anterior: prod.quantidade_estoque,
          quantidade_nova: prod.quantidade_estoque - qtd,
          preco_unitario: precoUnit,
          desconto_aplicado: descValor,
          subtotal: subtotalLiquido
        });
      }

      // Separação contábil: Taxas de cartão repassadas vs Acréscimos próprios da loja
      let acrescimoCartaoValor = 0;
      let acrescimoLojaValor = 0;
      const acrescimoInformado = Math.max(0, parseFloat(acrescimo || total_acrescimo) || 0);

      if (acrescimo_cartao !== undefined || acrescimo_loja !== undefined) {
        acrescimoCartaoValor = Math.max(0, parseFloat(acrescimo_cartao) || 0);
        acrescimoLojaValor = Math.max(0, parseFloat(acrescimo_loja) || 0);
      } else {
        if (forma_pagamento === 'CARTAO_CREDITO' || forma_pagamento === 'CARTAO_DEBITO') {
          acrescimoCartaoValor = acrescimoInformado;
          acrescimoLojaValor = 0;
        } else if (forma_pagamento === 'CREDITO_LOJA' || forma_pagamento === 'PIX' || forma_pagamento === 'DINHEIRO') {
          acrescimoLojaValor = acrescimoInformado;
          acrescimoCartaoValor = 0;
        } else if (forma_pagamento === 'MULTIPLO') {
          const hasCartao = Array.isArray(pagamentos) && pagamentos.some(p => p.forma_pagamento === 'CARTAO_CREDITO' || p.forma_pagamento === 'CARTAO_DEBITO');
          if (hasCartao) {
            acrescimoCartaoValor = acrescimoInformado;
          } else {
            acrescimoLojaValor = acrescimoInformado;
          }
        }
      }

      const acrescimoValor = parseFloat((acrescimoCartaoValor + acrescimoLojaValor).toFixed(2));
      const totalLiquido = Math.max(0, (totalBruto - totalDesconto) + acrescimoValor);

      // Validação de troco se pagamento for dinheiro
      let troco = 0;
      if (forma_pagamento === 'DINHEIRO' && valor_pago !== null && valor_pago !== undefined) {
        const pago = parseFloat(valor_pago);
        if (pago < totalLiquido) {
          throw new Error(`Valor pago em dinheiro (R$ ${pago.toFixed(2)}) é inferior ao total da venda (R$ ${totalLiquido.toFixed(2)}).`);
        }
        troco = pago - totalLiquido;
      }

      // 2. Registra o cabeçalho da venda com nome textual do operador
      let operadorNome = 'Caixa';
      if (usuario_id) {
        const uRow = this.db.prepare('SELECT nome FROM usuarios WHERE id = ?').get(usuario_id);
        if (uRow && uRow.nome) operadorNome = uRow.nome;
      }

      const insertVenda = this.db.prepare(`
        INSERT INTO vendas (
          usuario_id, operador_nome, cliente_id, total_bruto, total_desconto, total_acrescimo, acrescimo_cartao, acrescimo_loja, total_liquido, forma_pagamento, parcelas, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONCLUIDA')
      `);
      const infoVenda = insertVenda.run(
        usuario_id,
        operadorNome,
        cliente_id || null,
        totalBruto,
        totalDesconto,
        acrescimoValor,
        acrescimoCartaoValor,
        acrescimoLojaValor,
        totalLiquido,
        forma_pagamento,
        parcelasNum
      );
      const vendaId = infoVenda.lastInsertRowid;

      // 3. Insere itens da venda, baixa o estoque e registra histórico
      const insertItem = this.db.prepare(`
        INSERT INTO itens_venda (
          venda_id, produto_id, quantidade, preco_unitario, desconto_aplicado, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?)
      `);

      const updateEstoque = this.db.prepare(`
        UPDATE produtos
        SET quantidade_estoque = ?, atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
      `);

      const insertMovimentacao = this.db.prepare(`
        INSERT INTO movimentacoes_estoque (
          produto_id, tipo, quantidade, quantidade_anterior, quantidade_nova, motivo, usuario_id
        ) VALUES (?, 'VENDA', ?, ?, ?, ?, ?)
      `);

      for (const it of itensProcessados) {
        // Insere item da venda
        insertItem.run(
          vendaId,
          it.produto_id,
          it.quantidade,
          it.preco_unitario,
          it.desconto_aplicado,
          it.subtotal
        );

        // Subtrai do estoque
        updateEstoque.run(it.quantidade_nova, it.produto_id);

        // Registra movimentação de auditoria
        insertMovimentacao.run(
          it.produto_id,
          it.quantidade,
          it.quantidade_anterior,
          it.quantidade_nova,
          `Venda PDV #${vendaId}`,
          usuario_id
        );
      }

      // 4. Registra detalhamento de pagamentos (suporte a múltiplos métodos e parcelamentos)
      if (Array.isArray(pagamentos) && pagamentos.length > 0) {
        const insertPagto = this.db.prepare(`
          INSERT INTO venda_pagamentos (venda_id, forma_pagamento, valor, parcelas)
          VALUES (?, ?, ?, ?)
        `);
        const insertParcela = this.db.prepare(`
          INSERT INTO parcelas_credito (
            venda_id, cliente_id, numero_parcela, total_parcelas, valor, data_vencimento, status
          ) VALUES (?, ?, ?, ?, ?, date('now', '+' || ? || ' months', 'localtime'), 'PENDENTE')
        `);

        for (const p of pagamentos) {
          let pValor = parseFloat(p.valor) || 0;
          if (pagamentos.length === 1 && forma_pagamento !== 'MULTIPLO') {
            pValor = totalLiquido;
          }
          if (p.forma_pagamento && pValor > 0) {
            const pParcelas = parseInt(p.parcelas) || 1;
            insertPagto.run(vendaId, p.forma_pagamento, pValor, pParcelas);
            
            if (pParcelas > 1) {
              if (!cliente_id) {
                throw new Error('Vendas parceladas a prazo exigem um cliente vinculado.');
              }
              const valorParcela = parseFloat((pValor / pParcelas).toFixed(2));
              for (let i = 1; i <= pParcelas; i++) {
                insertParcela.run(vendaId, cliente_id, i, pParcelas, valorParcela, i);
              }
            }
          }
        }
      }

      return {
        id: vendaId,
        venda_id: vendaId,
        cliente_id: cliente_id || null,
        total_bruto: totalBruto,
        total_desconto: totalDesconto,
        total_acrescimo: acrescimoValor,
        acrescimo_cartao: acrescimoCartaoValor,
        acrescimo_loja: acrescimoLojaValor,
        liquido_loja: parseFloat((totalBruto - totalDesconto + acrescimoLojaValor).toFixed(2)),
        total_liquido: totalLiquido,
        forma_pagamento,
        parcelas: parcelasNum,
        troco: parseFloat(troco.toFixed(2)),
        itens: itensProcessados
      };
    })();
  }

  /**
   * Estorno / Reembolso de Venda com devolução atômica de estoque (ACID)
   */
  refundSale({ venda_id, motivo, admin_id }) {
    if (!venda_id) throw new Error('ID da venda para estorno é obrigatório.');
    if (!motivo || !motivo.trim()) throw new Error('O motivo do estorno é obrigatório.');
    if (!admin_id) throw new Error('Administrador responsável é obrigatório.');

    return this.db.transaction(() => {
      const venda = this.db.prepare('SELECT * FROM vendas WHERE id = ?').get(venda_id);
      if (!venda) {
        throw new Error('Venda não encontrada.');
      }

      if (venda.status === 'ESTORNADA') {
        throw new Error('Esta venda já foi estornada anteriormente.');
      }

      // 1. Atualiza status da venda para ESTORNADA
      this.db.prepare(`UPDATE vendas SET status = 'ESTORNADA' WHERE id = ?`).run(venda_id);

      // 2. Insere registro de devolução contábil
      this.db.prepare(`
        INSERT INTO devolucoes (venda_id, usuario_admin_id, motivo, valor_estornado)
        VALUES (?, ?, ?, ?)
      `).run(venda_id, admin_id, motivo.trim(), venda.total_liquido);

      // 3. Devolve os itens ao estoque e registra movimentações de auditoria
      const itens = this.db.prepare('SELECT * FROM itens_venda WHERE venda_id = ?').all(venda_id);

      const updateEstoque = this.db.prepare(`
        UPDATE produtos
        SET quantidade_estoque = quantidade_estoque + ?, atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
      `);

      const insertMovimentacao = this.db.prepare(`
        INSERT INTO movimentacoes_estoque (
          produto_id, tipo, quantidade, quantidade_anterior, quantidade_nova, motivo, usuario_id
        ) VALUES (?, 'ESTORNO', ?, ?, ?, ?, ?)
      `);

      const selectProduto = this.db.prepare('SELECT id, nome, quantidade_estoque FROM produtos WHERE id = ?');

      for (const item of itens) {
        const prod = selectProduto.get(item.produto_id);
        const qtdAnterior = prod ? prod.quantidade_estoque : 0;
        const qtdNova = qtdAnterior + item.quantidade;

        updateEstoque.run(item.quantidade, item.produto_id);

        insertMovimentacao.run(
          item.produto_id,
          item.quantidade,
          qtdAnterior,
          qtdNova,
          `Estorno Venda #${venda_id}: ${motivo.trim()}`,
          admin_id
        );
      }

      return {
        venda_id,
        status: 'ESTORNADA',
        valor_estornado: venda.total_liquido,
        itens_devolvidos: itens.length,
        motivo: motivo.trim()
      };
    })();
  }

  /**
   * Busca os dados completos de uma venda pelo ID
   */
  getSaleById(id) {
    const venda = this.db.prepare(`
      SELECT 
        v.id, v.usuario_id, COALESCE(v.operador_nome, u.nome, 'Caixa') as operador_nome,
        v.cliente_id, cl.nome as cliente_nome, cl.cpf as cliente_cpf, cl.telefone as cliente_telefone, cl.apelido as cliente_apelido,
        v.total_bruto, v.total_desconto, COALESCE(v.total_acrescimo, 0) as total_acrescimo,
        COALESCE(v.acrescimo_cartao, 0) as acrescimo_cartao,
        COALESCE(v.acrescimo_loja, 0) as acrescimo_loja,
        ROUND(v.total_bruto - v.total_desconto + COALESCE(v.acrescimo_loja, 0), 2) as liquido_loja,
        v.total_liquido,
        v.forma_pagamento, v.parcelas, v.status, v.criado_em
      FROM vendas v
      LEFT JOIN usuarios u ON u.id = v.usuario_id
      LEFT JOIN clientes cl ON cl.id = v.cliente_id
      WHERE v.id = ?
    `).get(id);

    if (!venda) return null;

    const itens = this.db.prepare(`
      SELECT 
        iv.id, iv.produto_id, 
        COALESCE(p.nome, 'Produto') as nome,
        COALESCE(p.nome, 'Produto') as produto_nome, 
        p.imagem_path,
        iv.quantidade, iv.preco_unitario, iv.desconto_aplicado, iv.subtotal
      FROM itens_venda iv
      LEFT JOIN produtos p ON p.id = iv.produto_id
      WHERE iv.venda_id = ?
    `).all(id);

    const devolucao = this.db.prepare(`
      SELECT d.*, u.nome as admin_nome
      FROM devolucoes d
      LEFT JOIN usuarios u ON u.id = d.usuario_admin_id
      WHERE d.venda_id = ?
    `).get(id);

    const pagamentosDetalhe = this.db.prepare(`
      SELECT forma_pagamento, valor, COALESCE(parcelas, 1) as parcelas FROM venda_pagamentos WHERE venda_id = ? ORDER BY id ASC
    `).all(id);

    return { 
      ...venda, 
      itens, 
      pagamentos: pagamentosDetalhe,
      devolucao: devolucao || null,
      estorno: devolucao || null
    };
  }
}
