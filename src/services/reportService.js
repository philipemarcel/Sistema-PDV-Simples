import { getDatabase } from '../config/database.js';

export class ReportService {
  constructor(db = null) {
    this._customDb = db;
  }

  get db() {
    return this._customDb || getDatabase();
  }

  /**
   * Constrói cláusula de data para as queries de relatório
   */
  _buildDateCondition(periodo = 'hoje', data_inicio = null, data_fim = null, dateColumn = 'criado_em') {
    if (data_inicio && data_fim) {
      return {
        clause: `${dateColumn} >= ? AND ${dateColumn} <= ?`,
        params: [`${data_inicio} 00:00:00`, `${data_fim} 23:59:59`]
      };
    }

    if (periodo === 'diario' || periodo === 'hoje') {
      return {
        clause: `date(${dateColumn}, 'localtime') = date('now', 'localtime')`,
        params: []
      };
    }

    if (periodo === 'semanal' || periodo === 'semana') {
      return {
        clause: `datetime(${dateColumn}, 'localtime') >= datetime('now', '-7 days', 'localtime')`,
        params: []
      };
    }

    if (periodo === 'mensal' || periodo === 'mes') {
      return {
        clause: `datetime(${dateColumn}, 'localtime') >= datetime('now', '-30 days', 'localtime')`,
        params: []
      };
    }

    // Padrão: hoje
    return {
      clause: `date(${dateColumn}, 'localtime') = date('now', 'localtime')`,
      params: []
    };
  }

  /**
   * Relatório completo com Paginação de 50 itens e Métricas Analíticas
   */
  getSalesReport({ periodo = 'hoje', data_inicio = null, data_fim = null, page = 1, limit = 50 } = {}) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const offset = (pageNum - 1) * limitNum;

    const { clause: vDateClause, params: vDateParams } = this._buildDateCondition(periodo, data_inicio, data_fim, 'v.criado_em');
    const { clause: dDateClause, params: dDateParams } = this._buildDateCondition(periodo, data_inicio, data_fim, 'd.criado_em');

    // 1. KPIs Financeiros
    const kpiVendasSql = `
      SELECT 
        COUNT(*) as qtd_concluidas,
        COALESCE(SUM(total_bruto), 0) as total_bruto,
        COALESCE(SUM(total_desconto), 0) as total_desconto,
        COALESCE(SUM(total_acrescimo), 0) as total_acrescimo,
        COALESCE(SUM(COALESCE(acrescimo_cartao, 0)), 0) as total_acrescimo_cartao,
        COALESCE(SUM(COALESCE(acrescimo_loja, 0)), 0) as total_acrescimo_loja,
        COALESCE(SUM(total_liquido), 0) as total_arrecadado
      FROM vendas v
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
    `;
    const kpisVendas = this.db.prepare(kpiVendasSql).get(...vDateParams);

    const kpiDevolucoesSql = `
      SELECT 
        COUNT(*) as qtd_estornos,
        COALESCE(SUM(valor_estornado), 0) as total_estornado
      FROM devolucoes d
      WHERE ${dDateClause}
    `;
    const kpisDevolucoes = this.db.prepare(kpiDevolucoesSql).get(...dDateParams);

    // Faturamento Líquido Real da Loja:
    // (Total Bruto - Total Desconto) + Acréscimos Retidos da Loja (não-cartão).
    // O acréscimo do cartão é taxa de maquininha repassada à operadora, portanto NÃO entra na conta do líquido.
    const faturamentoLiquidoReal = parseFloat(
      (kpisVendas.total_bruto - kpisVendas.total_desconto + (kpisVendas.total_acrescimo_loja || 0)).toFixed(2)
    );

    // 2. Método de Pagamento Predominante
    const metodoSql = `
      SELECT forma_pagamento, COUNT(*) as quantidade, SUM(total_liquido) as valor_total
      FROM vendas v
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
      GROUP BY forma_pagamento
      ORDER BY quantidade DESC
      LIMIT 1
    `;
    const metodoPredominante = this.db.prepare(metodoSql).get(...vDateParams) || {
      forma_pagamento: 'Nenhum',
      quantidade: 0,
      valor_total: 0
    };

    // 3. Demonstrativo de Saídas por Categoria
    const categoriaSql = `
      SELECT 
        COALESCE(c.id, 0) as categoria_id,
        COALESCE(c.nome, 'Geral') as categoria_nome,
        SUM(iv.quantidade) as total_itens,
        SUM(iv.subtotal) as faturamento_categoria
      FROM itens_venda iv
      JOIN vendas v ON v.id = iv.venda_id
      JOIN produtos p ON p.id = iv.produto_id
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
      GROUP BY c.id
      ORDER BY faturamento_categoria DESC
    `;
    const saídasPorCategoria = this.db.prepare(categoriaSql).all(...vDateParams);

    // Detalhamento dos produtos líderes de cada categoria
    const saídasPorCategoriaDetalhadas = saídasPorCategoria.map(cat => {
      const topItensSql = `
        SELECT 
          p.id as produto_id,
          p.nome as produto_nome,
          SUM(iv.quantidade) as quantidade_vendida,
          SUM(iv.subtotal) as valor_arrecadado
        FROM itens_venda iv
        JOIN vendas v ON v.id = iv.venda_id
        JOIN produtos p ON p.id = iv.produto_id
        WHERE v.status = 'CONCLUIDA' 
          AND ${cat.categoria_id === 0 ? 'p.categoria_id IS NULL' : 'p.categoria_id = ?'}
          AND ${vDateClause}
        GROUP BY p.id
        ORDER BY quantidade_vendida DESC
        LIMIT 3
      `;
      const itemParams = cat.categoria_id === 0 ? [...vDateParams] : [cat.categoria_id, ...vDateParams];
      const topProdutos = this.db.prepare(topItensSql).all(...itemParams);
      return {
        ...cat,
        principais_produtos: topProdutos
      };
    });

    // 4. Ranking Geral de Itens Mais Vendidos
    const rankingItensSql = `
      SELECT 
        p.id as produto_id,
        p.nome as produto_nome,
        p.imagem_path,
        COALESCE(c.nome, 'Geral') as categoria_nome,
        SUM(iv.quantidade) as total_vendido,
        SUM(iv.subtotal) as total_faturado
      FROM itens_venda iv
      JOIN vendas v ON v.id = iv.venda_id
      JOIN produtos p ON p.id = iv.produto_id
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
      GROUP BY p.id
      ORDER BY total_vendido DESC
      LIMIT 5
    `;
    const itensMaisVendidos = this.db.prepare(rankingItensSql).all(...vDateParams);

    // 5. Dados para o Gráfico Temporal (Timeline)
    let timelineGroupFormat = '%H:00';
    if (periodo === 'semanal' || periodo === 'semana') {
      timelineGroupFormat = '%d/%m';
    } else if (periodo === 'mensal' || periodo === 'mes') {
      timelineGroupFormat = '%d/%m';
    }

    const timelineSql = `
      SELECT 
        strftime('${timelineGroupFormat}', v.criado_em, 'localtime') as tempo_label,
        COUNT(*) as total_vendas,
        SUM(v.total_liquido) as total_valor,
        COALESCE(SUM(v.total_bruto), 0) as total_bruto
      FROM vendas v
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
      GROUP BY tempo_label
      ORDER BY v.criado_em ASC
    `;
    const dadosGraficoTimeline = this.db.prepare(timelineSql).all(...vDateParams);

    // 6. Lista Paginada de Vendas (50 por página)
    const countVendasSql = `SELECT COUNT(*) as total FROM vendas v WHERE ${vDateClause}`;
    const { total: totalVendasGeral } = this.db.prepare(countVendasSql).get(...vDateParams);

    const listVendasSql = `
      SELECT 
        v.id, v.usuario_id, COALESCE(v.operador_nome, u.nome, 'Caixa') as operador_nome,
        v.cliente_id, cl.nome as cliente_nome, cl.cpf as cliente_cpf, cl.telefone as cliente_telefone, cl.apelido as cliente_apelido,
        v.total_bruto, v.total_desconto, COALESCE(v.total_acrescimo, 0) as total_acrescimo,
        COALESCE(v.acrescimo_cartao, 0) as acrescimo_cartao,
        COALESCE(v.acrescimo_loja, 0) as acrescimo_loja,
        ROUND(v.total_bruto - v.total_desconto + COALESCE(v.acrescimo_loja, 0), 2) as liquido_loja,
        v.total_liquido,
        v.forma_pagamento, v.parcelas, v.status, v.criado_em,
        d.id as estorno_id, d.motivo as estorno_motivo, d.valor_estornado
      FROM vendas v
      LEFT JOIN usuarios u ON u.id = v.usuario_id
      LEFT JOIN clientes cl ON cl.id = v.cliente_id
      LEFT JOIN devolucoes d ON d.venda_id = v.id
      WHERE ${vDateClause}
      ORDER BY v.id DESC
      LIMIT ? OFFSET ?
    `;
    const vendasPaginadas = this.db.prepare(listVendasSql).all(...vDateParams, limitNum, offset);

    // Detalhamento de pagamentos para vendas (especialmente método MULTIPLO)
    const vendaIds = vendasPaginadas.map(v => v.id);
    if (vendaIds.length > 0) {
      try {
        const placeholders = vendaIds.map(() => '?').join(',');
        const allPagamentos = this.db.prepare(`
          SELECT vp.venda_id, vp.forma_pagamento, vp.valor, COALESCE(vp.parcelas, 1) as parcelas
          FROM venda_pagamentos vp
          WHERE vp.venda_id IN (${placeholders})
          ORDER BY vp.id ASC
        `).all(...vendaIds);

        const pagamentosPorVenda = {};
        for (const p of allPagamentos) {
          if (!pagamentosPorVenda[p.venda_id]) {
            pagamentosPorVenda[p.venda_id] = [];
          }
          pagamentosPorVenda[p.venda_id].push({
            forma_pagamento: p.forma_pagamento,
            valor: p.valor,
            parcelas: p.parcelas
          });
        }

        for (const v of vendasPaginadas) {
          v.pagamentos = pagamentosPorVenda[v.id] || [];
        }
      } catch (errPagto) {
        console.warn('[REPORT SERVICE] Aviso ao carregar venda_pagamentos:', errPagto.message);
        for (const v of vendasPaginadas) {
          v.pagamentos = [];
        }
      }
    }

    // 7. Detalhamento Métodos de Pagamento
    const metodosSql = `
      SELECT 
        forma_pagamento,
        COUNT(*) as quantidade,
        ROUND(SUM(total_bruto), 2) as total_bruto,
        ROUND(SUM(total_desconto), 2) as total_desconto,
        ROUND(SUM(COALESCE(total_acrescimo, 0)), 2) as total_acrescimo,
        ROUND(SUM(COALESCE(acrescimo_cartao, 0)), 2) as total_acrescimo_cartao,
        ROUND(SUM(COALESCE(acrescimo_loja, 0)), 2) as total_acrescimo_loja,
        ROUND(SUM(total_bruto - total_desconto + COALESCE(acrescimo_loja, 0)), 2) as liquido_loja,
        ROUND(SUM(total_liquido), 2) as valor_total
      FROM vendas v
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
      GROUP BY forma_pagamento
      ORDER BY valor_total DESC
    `;
    const metodosDistribuicao = this.db.prepare(metodosSql).all(...vDateParams);
    const metodosComPercentual = metodosDistribuicao.map(m => ({
      ...m,
      total_bruto: parseFloat((m.total_bruto || 0).toFixed(2)),
      total_desconto: parseFloat((m.total_desconto || 0).toFixed(2)),
      total_acrescimo: parseFloat((m.total_acrescimo || 0).toFixed(2)),
      total_acrescimo_cartao: parseFloat((m.total_acrescimo_cartao || 0).toFixed(2)),
      total_acrescimo_loja: parseFloat((m.total_acrescimo_loja || 0).toFixed(2)),
      liquido_loja: parseFloat((m.liquido_loja || 0).toFixed(2)),
      valor_total: parseFloat((m.valor_total || 0).toFixed(2)),
      percentual: faturamentoLiquidoReal > 0 ? parseFloat(((m.liquido_loja / faturamentoLiquidoReal) * 100).toFixed(1)) : 0,
      ticket_medio: m.quantidade > 0 ? parseFloat((m.liquido_loja / m.quantidade).toFixed(2)) : 0
    }));

    const parcelasCreditoSql = `
      SELECT 
        COALESCE(parcelas, 1) as parcelas,
        COUNT(*) as quantidade,
        ROUND(SUM(total_liquido), 2) as valor_total
      FROM vendas v
      WHERE v.status = 'CONCLUIDA' AND v.forma_pagamento = 'CARTAO_CREDITO' AND ${vDateClause}
      GROUP BY parcelas
      ORDER BY parcelas ASC
    `;
    const parcelasCredito = this.db.prepare(parcelasCreditoSql).all(...vDateParams);

    const detalhamentoMetodos = {
      metodos: metodosComPercentual,
      parcelamento_credito: parcelasCredito
    };

    // 8. Detalhamento Custo x Venda (Receita Líquida Real, CMV e Lucro)
    const custoVendaSql = `
      SELECT 
        p.id as produto_id,
        p.nome as produto_nome,
        p.imagem_path,
        COALESCE(c.nome, 'Geral') as categoria_nome,
        SUM(iv.quantidade) as quantidade_vendida,
        COALESCE(p.preco_custo, 0) as preco_custo,
        ROUND(AVG(iv.preco_unitario), 2) as preco_venda_medio,
        ROUND(SUM(iv.quantidade * COALESCE(p.preco_custo, 0)), 2) as custo_total_cmv,
        ROUND(SUM(iv.subtotal), 2) as receita_total,
        ROUND(SUM(iv.subtotal - (iv.quantidade * COALESCE(p.preco_custo, 0))), 2) as lucro_bruto_real,
        CASE 
          WHEN SUM(iv.subtotal) > 0 THEN ROUND(((SUM(iv.subtotal - (iv.quantidade * COALESCE(p.preco_custo, 0)))) / SUM(iv.subtotal)) * 100, 1)
          ELSE 0 
        END as margem_lucro_pct
      FROM itens_venda iv
      JOIN vendas v ON v.id = iv.venda_id
      JOIN produtos p ON p.id = iv.produto_id
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
      GROUP BY p.id
      ORDER BY lucro_bruto_real DESC
    `;
    const produtosCustoVenda = this.db.prepare(custoVendaSql).all(...vDateParams);

    let totalCustoCMV = 0;
    let totalReceitaCustoVenda = 0;
    let totalLucroReal = 0;
    for (const item of produtosCustoVenda) {
      totalCustoCMV += item.custo_total_cmv;
      totalReceitaCustoVenda += item.receita_total;
      totalLucroReal += item.lucro_bruto_real;
    }
    const receitaTotal = faturamentoLiquidoReal;
    const totalTransacionado = parseFloat(kpisVendas.total_arrecadado.toFixed(2));
    const lucroTotal = parseFloat((receitaTotal - totalCustoCMV).toFixed(2));
    const margemMediaPct = receitaTotal > 0 
      ? parseFloat(((lucroTotal / receitaTotal) * 100).toFixed(1)) 
      : 0;
    const markupMedioPct = totalCustoCMV > 0
      ? parseFloat(((lucroTotal / totalCustoCMV) * 100).toFixed(1))
      : 0;

    // Agregação de Receita Líquida por Categoria
    const categoriasLiquidoMap = {};
    for (const p of produtosCustoVenda) {
      const catNome = p.categoria_nome || 'Geral';
      if (!categoriasLiquidoMap[catNome]) {
        categoriasLiquidoMap[catNome] = {
          categoria_nome: catNome,
          quantidade_vendida: 0,
          custo_total_cmv: 0,
          receita_total: 0,
          lucro_bruto_real: 0
        };
      }
      categoriasLiquidoMap[catNome].quantidade_vendida += p.quantidade_vendida;
      categoriasLiquidoMap[catNome].custo_total_cmv += p.custo_total_cmv;
      categoriasLiquidoMap[catNome].receita_total += p.receita_total;
      categoriasLiquidoMap[catNome].lucro_bruto_real += p.lucro_bruto_real;
    }
    const categoriasReceitaLiquida = Object.values(categoriasLiquidoMap).map(c => {
      const rec = parseFloat(c.receita_total.toFixed(2));
      const custo = parseFloat(c.custo_total_cmv.toFixed(2));
      const lucro = parseFloat(c.lucro_bruto_real.toFixed(2));
      const margem = rec > 0 ? parseFloat(((lucro / rec) * 100).toFixed(1)) : 0;
      const part = receitaTotal > 0 ? parseFloat(((rec / receitaTotal) * 100).toFixed(1)) : 0;
      return {
        ...c,
        receita_total: rec,
        custo_total_cmv: custo,
        lucro_bruto_real: lucro,
        margem_lucro_pct: margem,
        participacao_pct: part
      };
    }).sort((a, b) => b.receita_total - a.receita_total);

    // Contagem de itens para métricas volumétricas
    const totalItensSql = `
      SELECT COALESCE(SUM(iv.quantidade), 0) as total_itens
      FROM itens_venda iv
      JOIN vendas v ON v.id = iv.venda_id
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
    `;
    const { total_itens: totalItensVendidos } = this.db.prepare(totalItensSql).get(...vDateParams);

    const ticketMedioLiquido = kpisVendas.qtd_concluidas > 0 ? parseFloat((receitaTotal / kpisVendas.qtd_concluidas).toFixed(2)) : 0;
    const precoMedioLiquidoItem = totalItensVendidos > 0 ? parseFloat((receitaTotal / totalItensVendidos).toFixed(2)) : 0;

    const detalhamentoCustoVenda = {
      total_bruto: parseFloat(kpisVendas.total_bruto.toFixed(2)),
      total_desconto: parseFloat(kpisVendas.total_desconto.toFixed(2)),
      total_acrescimo: parseFloat((kpisVendas.total_acrescimo || 0).toFixed(2)),
      total_acrescimo_cartao: parseFloat((kpisVendas.total_acrescimo_cartao || 0).toFixed(2)),
      total_acrescimo_loja: parseFloat((kpisVendas.total_acrescimo_loja || 0).toFixed(2)),
      receita_total: receitaTotal,
      total_transacionado: totalTransacionado,
      custo_total_cmv: parseFloat(totalCustoCMV.toFixed(2)),
      lucro_total: lucroTotal,
      margem_media_pct: margemMediaPct,
      markup_medio_pct: markupMedioPct,
      ticket_medio_liquido: ticketMedioLiquido,
      total_itens_vendidos: totalItensVendidos,
      preco_medio_item: precoMedioLiquidoItem,
      qtd_vendas: kpisVendas.qtd_concluidas,
      categorias: categoriasReceitaLiquida,
      metodos_pagamento: metodosComPercentual,
      produtos: produtosCustoVenda
    };

    // 9. Detalhamento Total Bruto e Descontos
    const vendasBrutoSql = `
      SELECT 
        v.id,
        v.criado_em,
        v.cliente_id,
        cl.nome as cliente_nome,
        v.total_bruto,
        v.total_desconto,
        COALESCE(v.total_acrescimo, 0) as total_acrescimo,
        COALESCE(v.acrescimo_cartao, 0) as acrescimo_cartao,
        COALESCE(v.acrescimo_loja, 0) as acrescimo_loja,
        ROUND(v.total_bruto - v.total_desconto + COALESCE(v.acrescimo_loja, 0), 2) as liquido_loja,
        v.total_liquido,
        v.forma_pagamento,
        COALESCE(v.operador_nome, u.nome, 'N/A') as operador_nome
      FROM vendas v
      LEFT JOIN usuarios u ON u.id = v.usuario_id
      LEFT JOIN clientes cl ON cl.id = v.cliente_id
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
      ORDER BY v.id DESC
      LIMIT 200
    `;
    const todasVendasBruto = this.db.prepare(vendasBrutoSql).all(...vDateParams);
    const vendasComDesconto = todasVendasBruto.filter(v => v.total_desconto > 0);
    const vendasComAcrescimo = todasVendasBruto.filter(v => v.total_acrescimo > 0);
    const vendasPrecoCheio = todasVendasBruto.filter(v => (v.total_desconto || 0) === 0 && (v.total_acrescimo || 0) === 0);

    const ticketMedioBruto = kpisVendas.qtd_concluidas > 0 ? parseFloat((kpisVendas.total_bruto / kpisVendas.qtd_concluidas).toFixed(2)) : 0;
    const precoMedioItemBruto = totalItensVendidos > 0 ? parseFloat((kpisVendas.total_bruto / totalItensVendidos).toFixed(2)) : 0;
    const taxaDescontoPct = kpisVendas.total_bruto > 0 ? parseFloat(((kpisVendas.total_desconto / kpisVendas.total_bruto) * 100).toFixed(1)) : 0;
    const taxaAcrescimoPct = kpisVendas.total_bruto > 0 ? parseFloat((((kpisVendas.total_acrescimo || 0) / kpisVendas.total_bruto) * 100).toFixed(1)) : 0;
    const fatorConversaoPct = kpisVendas.total_bruto > 0 ? parseFloat(((faturamentoLiquidoReal / kpisVendas.total_bruto) * 100).toFixed(1)) : 0;

    // Categorias no Faturamento Bruto
    const categoriasBrutoSql = `
      SELECT 
        COALESCE(c.nome, 'Geral') as categoria_nome,
        SUM(iv.quantidade) as quantidade_itens,
        ROUND(SUM(iv.quantidade * iv.preco_unitario), 2) as faturamento_bruto
      FROM itens_venda iv
      JOIN vendas v ON v.id = iv.venda_id
      JOIN produtos p ON p.id = iv.produto_id
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
      GROUP BY c.id
      ORDER BY faturamento_bruto DESC
    `;
    const categoriasBrutoList = this.db.prepare(categoriasBrutoSql).all(...vDateParams).map(cat => ({
      ...cat,
      participacao_pct: kpisVendas.total_bruto > 0 ? parseFloat(((cat.faturamento_bruto / kpisVendas.total_bruto) * 100).toFixed(1)) : 0,
      preco_medio_item: cat.quantidade_itens > 0 ? parseFloat((cat.faturamento_bruto / cat.quantidade_itens).toFixed(2)) : 0
    }));

    // Top Produtos no Faturamento Bruto
    const produtosBrutoSql = `
      SELECT 
        p.id as produto_id,
        p.nome as produto_nome,
        p.imagem_path,
        COALESCE(c.nome, 'Geral') as categoria_nome,
        SUM(iv.quantidade) as quantidade_vendida,
        ROUND(AVG(iv.preco_unitario), 2) as preco_tabela,
        ROUND(SUM(iv.quantidade * iv.preco_unitario), 2) as faturamento_bruto
      FROM itens_venda iv
      JOIN vendas v ON v.id = iv.venda_id
      JOIN produtos p ON p.id = iv.produto_id
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE v.status = 'CONCLUIDA' AND ${vDateClause}
      GROUP BY p.id
      ORDER BY faturamento_bruto DESC
      LIMIT 50
    `;
    const produtosBrutoList = this.db.prepare(produtosBrutoSql).all(...vDateParams).map(prod => ({
      ...prod,
      participacao_pct: kpisVendas.total_bruto > 0 ? parseFloat(((prod.faturamento_bruto / kpisVendas.total_bruto) * 100).toFixed(1)) : 0
    }));

    const detalhamentoTotalBruto = {
      total_bruto: parseFloat(kpisVendas.total_bruto.toFixed(2)),
      total_desconto: parseFloat(kpisVendas.total_desconto.toFixed(2)),
      total_acrescimo: parseFloat((kpisVendas.total_acrescimo || 0).toFixed(2)),
      total_acrescimo_cartao: parseFloat((kpisVendas.total_acrescimo_cartao || 0).toFixed(2)),
      total_acrescimo_loja: parseFloat((kpisVendas.total_acrescimo_loja || 0).toFixed(2)),
      total_liquido: faturamentoLiquidoReal,
      total_transacionado: parseFloat(kpisVendas.total_arrecadado.toFixed(2)),
      ticket_medio: ticketMedioLiquido,
      ticket_medio_bruto: ticketMedioBruto,
      preco_medio_item: precoMedioItemBruto,
      taxa_desconto_pct: taxaDescontoPct,
      taxa_acrescimo_pct: taxaAcrescimoPct,
      fator_conversao_pct: fatorConversaoPct,
      total_itens_vendidos: totalItensVendidos,
      todas_vendas: todasVendasBruto,
      vendas_com_desconto: vendasComDesconto,
      vendas_com_acrescimo: vendasComAcrescimo,
      vendas_preco_cheio: vendasPrecoCheio,
      categorias_bruto: categoriasBrutoList,
      produtos_bruto: produtosBrutoList,
      metodos_pagamento: metodosComPercentual
    };

    return {
      periodo_selecionado: periodo,
      metricas: {
        total_bruto: parseFloat(kpisVendas.total_bruto.toFixed(2)),
        total_desconto: parseFloat(kpisVendas.total_desconto.toFixed(2)),
        total_acrescimo: parseFloat((kpisVendas.total_acrescimo || 0).toFixed(2)),
        total_acrescimo_cartao: parseFloat((kpisVendas.total_acrescimo_cartao || 0).toFixed(2)),
        total_acrescimo_loja: parseFloat((kpisVendas.total_acrescimo_loja || 0).toFixed(2)),
        total_estornado: parseFloat(kpisDevolucoes.total_estornado.toFixed(2)),
        total_liquido_real: parseFloat(faturamentoLiquidoReal.toFixed(2)),
        total_transacionado: parseFloat(kpisVendas.total_arrecadado.toFixed(2)),
        quantidade_vendas: kpisVendas.qtd_concluidas,
        quantidade_estornos: kpisDevolucoes.qtd_estornos,
        metodo_predominante: metodoPredominante
      },
      detalhamento_custo_venda: detalhamentoCustoVenda,
      detalhamento_total_bruto: detalhamentoTotalBruto,
      detalhamento_metodos_pagamento: detalhamentoMetodos,
      graficos: {
        timeline: dadosGraficoTimeline,
        saidas_por_categoria: saídasPorCategoriaDetalhadas
      },
      itens_mais_vendidos: itensMaisVendidos,
      paginacao: {
        total: totalVendasGeral,
        page: pageNum,
        limit: limitNum,
        total_pages: Math.ceil(totalVendasGeral / limitNum) || 1
      },
      vendas: vendasPaginadas
    };
  }

  /**
   * Exporta relatório de vendas para CSV com detalhamento de pagamentos múltiplos
   */
  exportSalesReportCsv(params = {}) {
    const report = this.getSalesReport({ ...params, page: 1, limit: 10000 });
    const vendas = report.vendas || [];
    let csvContent = '\uFEFF';
    csvContent += 'ID_Venda;Data_Hora;Cliente;Operador;Forma_Pagamento;Parcelas;Total_Bruto_R$;Descontos_R$;Acrescimo_Loja_R$;Taxa_Cartao_R$;Total_Liquido_Loja_R$;Total_Pago_Cliente_R$;Status;Estorno_Motivo\n';

    for (const v of vendas) {
      const dataHora = new Date(v.criado_em).toLocaleString('pt-BR');
      const clienteNomeFmt = v.cliente_nome ? `${v.cliente_nome}${v.cliente_cpf ? ' (' + v.cliente_cpf + ')' : ''}` : 'Consumidor Não Identificado';
      const cliente = `"${clienteNomeFmt.replace(/"/g, '""')}"`;
      const operador = `"${(v.operador_nome || 'Caixa').replace(/"/g, '""')}"`;
      let forma = v.forma_pagamento;
      if (v.forma_pagamento === 'MULTIPLO' && Array.isArray(v.pagamentos) && v.pagamentos.length > 0) {
        const detalhe = v.pagamentos.map(p => {
          let l = p.forma_pagamento;
          if (p.forma_pagamento === 'DINHEIRO') l = 'Dinheiro';
          else if (p.forma_pagamento === 'PIX') l = 'PIX';
          else if (p.forma_pagamento === 'CARTAO_DEBITO') l = 'Débito';
          else if (p.forma_pagamento === 'CARTAO_CREDITO') l = 'Crédito';
          else if (p.forma_pagamento === 'CREDITO_LOJA') l = 'Crediário';
          const parc = p.parcelas && p.parcelas > 1 ? ` (${p.parcelas}x)` : '';
          return `${l}${parc}: R$ ${parseFloat(p.valor).toFixed(2).replace('.', ',')}`;
        }).join(' | ');
        forma = `"MULTIPLO [${detalhe}]"`;
      }
      const parcelas = v.parcelas || 1;
      const bruto = (v.total_bruto || 0).toFixed(2).replace('.', ',');
      const desc = (v.total_desconto || 0).toFixed(2).replace('.', ',');
      const acrLoja = (v.acrescimo_loja || 0).toFixed(2).replace('.', ',');
      const acrCartao = (v.acrescimo_cartao || 0).toFixed(2).replace('.', ',');
      const liquidoLoja = (v.liquido_loja !== undefined ? v.liquido_loja : (v.total_bruto - v.total_desconto + (v.acrescimo_loja || 0))).toFixed(2).replace('.', ',');
      const totalPago = (v.total_liquido || 0).toFixed(2).replace('.', ',');
      const status = v.status;
      const motivo = `"${(v.estorno_motivo || '').replace(/"/g, '""')}"`;

      csvContent += `${v.id};${dataHora};${cliente};${operador};${forma};${parcelas};${bruto};${desc};${acrLoja};${acrCartao};${liquidoLoja};${totalPago};${status};${motivo}\n`;
    }

    return csvContent;
  }
}
