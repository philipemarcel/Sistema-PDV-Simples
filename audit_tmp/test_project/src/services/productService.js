import { getDatabase } from '../config/database.js';

export class ProductService {
  constructor(db = null) {
    this._customDb = db;
  }

  get db() {
    return this._customDb || getDatabase();
  }

  /**
   * Lista produtos com suporte a busca, filtro de categoria e paginação
   */
  listProducts({ busca = '', categoria_id = null, ativo = null, page = 1, limit = 50 } = {}) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const offset = (pageNum - 1) * limitNum;

    const conditions = [];
    const params = [];

    if (busca && busca.trim()) {
      conditions.push('(p.id LIKE ? OR p.nome LIKE ?)');
      const term = `%${busca.trim()}%`;
      params.push(term, term);
    }

    if (categoria_id) {
      conditions.push('p.categoria_id = ?');
      params.push(categoria_id);
    }

    if (ativo !== null && ativo !== undefined && ativo !== '') {
      const isAtivo = (ativo === '1' || ativo === 1 || ativo === true || ativo === 'true');
      conditions.push('p.ativo = ?');
      params.push(isAtivo ? 1 : 0);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Consulta do total de registros para metadados de paginação
    const countSql = `SELECT COUNT(*) as total FROM produtos p ${whereClause}`;
    const { total } = this.db.prepare(countSql).get(...params);

    // Consulta dos itens paginados com junção na categoria
    const listSql = `
      SELECT 
        p.id, 
        p.nome, 
        p.categoria_id, 
        c.nome as categoria_nome,
        p.quantidade_estoque, 
        p.preco_custo,
        p.preco_venda, 
        p.imagem_path, 
        p.ativo, 
        p.criado_em, 
        p.atualizado_em
      FROM produtos p
      LEFT JOIN categorias c ON c.id = p.categoria_id
      ${whereClause}
      ORDER BY p.nome COLLATE NOCASE ASC
      LIMIT ? OFFSET ?
    `;

    const produtos = this.db.prepare(listSql).all(...params, limitNum, offset);

    return {
      produtos,
      paginacao: {
        total,
        page: pageNum,
        limit: limitNum,
        total_pages: Math.ceil(total / limitNum) || 1
      }
    };
  }

  getProductById(id) {
    const stmt = this.db.prepare(`
      SELECT 
        p.id, 
        p.nome, 
        p.categoria_id, 
        c.nome as categoria_nome,
        p.quantidade_estoque, 
        p.preco_custo,
        p.preco_venda, 
        p.imagem_path, 
        p.ativo, 
        p.criado_em, 
        p.atualizado_em
      FROM produtos p
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE p.id = ?
    `);
    return stmt.get(id);
  }

  /**
   * Métricas financeiras e de custo do estoque (Acesso exclusivo ADMIN)
   */
  getInventoryMetrics() {
    const sql = `
      SELECT 
        COUNT(*) as total_itens,
        COALESCE(SUM(quantidade_estoque), 0) as total_unidades,
        COALESCE(SUM(quantidade_estoque * preco_custo), 0) as custo_total_estoque,
        COALESCE(SUM(quantidade_estoque * preco_venda), 0) as valor_venda_estoque,
        COUNT(CASE WHEN preco_custo > 0 THEN 1 END) as itens_com_custo
      FROM produtos
      WHERE ativo = 1
    `;
    const row = this.db.prepare(sql).get();
    const lucroProjetado = Math.max(0, row.valor_venda_estoque - row.custo_total_estoque);
    const margemProjetadaPct = row.valor_venda_estoque > 0 
      ? (lucroProjetado / row.valor_venda_estoque) * 100 
      : 0;

    return {
      total_itens: row.total_itens,
      total_unidades: row.total_unidades,
      custo_total_estoque: parseFloat(row.custo_total_estoque.toFixed(2)),
      valor_venda_estoque: parseFloat(row.valor_venda_estoque.toFixed(2)),
      lucro_projetado: parseFloat(lucroProjetado.toFixed(2)),
      margem_projetada_pct: parseFloat(margemProjetadaPct.toFixed(1)),
      itens_com_custo: row.itens_com_custo
    };
  }

  getStockMetrics() {
    return this.getInventoryMetrics();
  }

  /**
   * Visão Geral Consolidada do Estoque por Categoria e Itens
   */
  getStockOverview() {
    const categoriesOverview = this.db.prepare(`
      SELECT 
        c.id as categoria_id,
        c.nome as categoria_nome,
        COUNT(p.id) as total_produtos,
        COALESCE(SUM(CASE WHEN p.ativo = 1 THEN p.quantidade_estoque ELSE 0 END), 0) as total_unidades,
        COALESCE(SUM(CASE WHEN p.ativo = 1 THEN p.quantidade_estoque * p.preco_venda ELSE 0 END), 0) as valor_venda_total,
        COALESCE(SUM(CASE WHEN p.ativo = 1 THEN p.quantidade_estoque * p.preco_custo ELSE 0 END), 0) as custo_total
      FROM categorias c
      LEFT JOIN produtos p ON p.categoria_id = c.id
      WHERE c.ativo = 1
      GROUP BY c.id, c.nome
      ORDER BY total_unidades DESC, c.nome ASC
    `).all();

    const totals = this.db.prepare(`
      SELECT 
        COUNT(p.id) as total_produtos,
        COALESCE(SUM(p.quantidade_estoque), 0) as total_unidades,
        COALESCE(SUM(p.quantidade_estoque * p.preco_venda), 0) as valor_venda_total,
        COALESCE(SUM(p.quantidade_estoque * p.preco_custo), 0) as custo_total,
        COUNT(DISTINCT p.categoria_id) as total_categorias,
        COUNT(CASE WHEN p.quantidade_estoque <= 0 THEN 1 END) as total_esgotados,
        COUNT(CASE WHEN p.quantidade_estoque > 0 AND p.quantidade_estoque <= 5 THEN 1 END) as total_estoque_baixo
      FROM produtos p
      WHERE p.ativo = 1
    `).get();

    const produtos = this.db.prepare(`
      SELECT 
        p.id, 
        p.nome, 
        p.categoria_id, 
        c.nome as categoria_nome,
        p.quantidade_estoque, 
        p.preco_custo,
        p.preco_venda, 
        p.imagem_path, 
        p.ativo
      FROM produtos p
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE p.ativo = 1
      ORDER BY p.quantidade_estoque ASC, p.nome ASC
    `).all();

    return {
      totais: totals,
      categorias: categoriesOverview,
      produtos
    };
  }

  /**
   * Cria novo produto com transação atômica registrando estoque inicial
   */
  createProduct({ id, nome, categoria_id, quantidade_estoque = 0, preco_custo = 0, preco_venda, imagem_path = null, ativo = 1, usuario_id }) {
    const cleanId = id !== undefined && id !== null ? String(id).trim() : '';
    if (!cleanId) {
      throw new Error('O código de barras ou SKU (ID) do item é obrigatório.');
    }
    if (!nome || !String(nome).trim()) {
      throw new Error('O nome do produto é obrigatório.');
    }
    if (!categoria_id) {
      throw new Error('A categoria do produto é obrigatória.');
    }

    const preco = parseFloat(preco_venda);
    if (isNaN(preco) || preco < 0) {
      throw new Error('O preço de venda deve ser um número maior ou igual a zero.');
    }

    const custo = preco_custo !== undefined && preco_custo !== null && preco_custo !== ''
      ? parseFloat(preco_custo)
      : 0.0;
    if (isNaN(custo) || custo < 0) {
      throw new Error('O preço de custo deve ser um número maior ou igual a zero.');
    }

    const qtdInicial = parseInt(quantidade_estoque, 10) || 0;
    if (qtdInicial < 0) {
      throw new Error('A quantidade inicial não pode ser negativa.');
    }

    // Valida se já existe um produto com este ID único
    const existing = this.db.prepare('SELECT id FROM produtos WHERE id = ?').get(cleanId);
    if (existing) {
      throw new Error(`Já existe um produto cadastrado com o código/SKU "${cleanId}".`);
    }

    // Valida existência da categoria
    const category = this.db.prepare('SELECT id, ativo FROM categorias WHERE id = ?').get(categoria_id);
    if (!category) {
      throw new Error('A categoria selecionada não existe.');
    }

    const cleanNome = String(nome).trim();
    const isAtivo = (ativo === 0 || ativo === '0' || ativo === false || ativo === 'false') ? 0 : 1;

    // Executa em transação ACID
    return this.db.transaction(() => {
      // 1. Insere o produto
      try {
        this.db.prepare(`
          INSERT INTO produtos (id, nome, categoria_id, quantidade_estoque, preco_custo, preco_venda, imagem_path, ativo)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(cleanId, cleanNome, categoria_id, qtdInicial, custo, preco, imagem_path, isAtivo);
      } catch (err) {
        if (err.message.includes('UNIQUE constraint failed: produtos.id') || err.message.includes('PRIMARY KEY')) {
          throw new Error(`Já existe um produto cadastrado com o código/SKU "${cleanId}".`);
        }
        throw err;
      }

      // 2. Se houver estoque inicial, registra movimentação
      if (qtdInicial > 0 && usuario_id) {
        this.db.prepare(`
          INSERT INTO movimentacoes_estoque (
            produto_id, tipo, quantidade, quantidade_anterior, quantidade_nova, motivo, usuario_id
          ) VALUES (?, 'ENTRADA_MANUAL', ?, 0, ?, 'Estoque inicial no cadastro', ?)
        `).run(cleanId, qtdInicial, qtdInicial, usuario_id);
      }

      return this.getProductById(cleanId);
    })();
  }

  /**
   * Atualiza informações cadastrais do produto
   */
  updateProduct(id, { nome, categoria_id, preco_custo, preco_venda, imagem_path, ativo }) {
    const product = this.getProductById(id);
    if (!product) {
      throw new Error('Produto não encontrado.');
    }

    const newNome = nome !== undefined ? nome.trim() : product.nome;
    const newCatId = categoria_id !== undefined ? categoria_id : product.categoria_id;
    const newPreco = preco_venda !== undefined ? parseFloat(preco_venda) : product.preco_venda;
    const newCusto = preco_custo !== undefined && preco_custo !== null && preco_custo !== ''
      ? parseFloat(preco_custo)
      : (product.preco_custo !== undefined ? product.preco_custo : 0.0);
    const newImg = imagem_path !== undefined ? imagem_path : product.imagem_path;
    let newAtivo = product.ativo;
    if (ativo !== undefined && ativo !== null) {
      newAtivo = (ativo === 0 || ativo === '0' || ativo === false || ativo === 'false') ? 0 : 1;
    }

    if (!newNome) {
      throw new Error('O nome do produto não pode ser vazio.');
    }
    if (isNaN(newPreco) || newPreco < 0) {
      throw new Error('O preço de venda deve ser maior ou igual a zero.');
    }
    if (isNaN(newCusto) || newCusto < 0) {
      throw new Error('O preço de custo deve ser maior ou igual a zero.');
    }

    // Valida categoria se foi alterada
    if (newCatId !== product.categoria_id) {
      const cat = this.db.prepare('SELECT id FROM categorias WHERE id = ?').get(newCatId);
      if (!cat) throw new Error('Categoria selecionada não existe.');
    }

    this.db.prepare(`
      UPDATE produtos
      SET nome = ?, categoria_id = ?, preco_custo = ?, preco_venda = ?, imagem_path = ?, ativo = ?, atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(newNome, newCatId, newCusto, newPreco, newImg, newAtivo, id);

    return this.getProductById(id);
  }

  /**
   * Realiza entrada ou saída manual de estoque garantindo integridade ACID
   */
  moveStock({ produto_id, tipo, quantidade, motivo, usuario_id }) {
    if (!['ENTRADA_MANUAL', 'SAIDA_MANUAL'].includes(tipo)) {
      throw new Error('O tipo de movimentação deve ser "ENTRADA_MANUAL" ou "SAIDA_MANUAL".');
    }

    const qtd = parseInt(quantidade, 10);
    if (isNaN(qtd) || qtd <= 0) {
      throw new Error('A quantidade deve ser um número inteiro maior que zero.');
    }

    if (!motivo || !motivo.trim()) {
      throw new Error('É obrigatório informar o motivo da movimentação de estoque.');
    }

    if (!usuario_id) {
      throw new Error('Identificação do usuário responsável é obrigatória.');
    }

    // Transação ACID com Rollback automático em caso de exceção
    return this.db.transaction(() => {
      // Bloqueio / Consulta do estado atual do produto
      const prod = this.db.prepare('SELECT id, nome, quantidade_estoque FROM produtos WHERE id = ?').get(produto_id);
      if (!prod) {
        throw new Error('Produto não encontrado.');
      }

      const qtdAnterior = prod.quantidade_estoque;
      let qtdNova = qtdAnterior;

      if (tipo === 'ENTRADA_MANUAL') {
        qtdNova = qtdAnterior + qtd;
      } else if (tipo === 'SAIDA_MANUAL') {
        if (qtdAnterior < qtd) {
          throw new Error(
            `Estoque insuficiente para efetuar a saída de ${qtd} unidade(s). Estoque atual do produto "${prod.nome}": ${qtdAnterior}.`
          );
        }
        qtdNova = qtdAnterior - qtd;
      }

      // 1. Atualiza estoque no produto
      this.db.prepare(`
        UPDATE produtos
        SET quantidade_estoque = ?, atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(qtdNova, produto_id);

      // 2. Registra histórico na tabela de auditoria de movimentações
      this.db.prepare(`
        INSERT INTO movimentacoes_estoque (
          produto_id, tipo, quantidade, quantidade_anterior, quantidade_nova, motivo, usuario_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(produto_id, tipo, qtd, qtdAnterior, qtdNova, motivo.trim(), usuario_id);

      return {
        produto_id,
        nome: prod.nome,
        tipo,
        quantidade: qtd,
        quantidade_anterior: qtdAnterior,
        quantidade_nova: qtdNova,
        motivo: motivo.trim()
      };
    })();
  }

  /**
   * Consulta o histórico de movimentações de um produto
   */
  getProductMovements(produto_id, { page = 1, limit = 50 } = {}) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const offset = (pageNum - 1) * limitNum;

    const countSql = 'SELECT COUNT(*) as total FROM movimentacoes_estoque WHERE produto_id = ?';
    const { total } = this.db.prepare(countSql).get(produto_id);

    const listSql = `
      SELECT 
        m.id, 
        m.tipo, 
        m.quantidade, 
        m.quantidade_anterior, 
        m.quantidade_nova, 
        m.motivo, 
        m.criado_em,
        u.nome as usuario_nome
      FROM movimentacoes_estoque m
      LEFT JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.produto_id = ?
      ORDER BY m.criado_em DESC
      LIMIT ? OFFSET ?
    `;

    const movimentacoes = this.db.prepare(listSql).all(produto_id, limitNum, offset);

    return {
      movimentacoes,
      paginacao: {
        total,
        page: pageNum,
        limit: limitNum,
        total_pages: Math.ceil(total / limitNum) || 1
      }
    };
  }

  /**
   * Exclui produto com verificação de vínculos em vendas
   */
  deleteProduct(id) {
    const prod = this.getProductById(id);
    if (!prod) {
      throw new Error('Produto não encontrado.');
    }

    // Verifica se existem vendas vinculadas
    const salesCount = this.db.prepare('SELECT COUNT(*) as count FROM itens_venda WHERE produto_id = ?').get(id);
    if (salesCount && salesCount.count > 0) {
      throw new Error(
        `Não é possível excluir o produto "${prod.nome}" porque ele já possui ${salesCount.count} venda(s) registrada(s). Você pode desativá-lo em vez de excluir.`
      );
    }

    this.db.prepare('DELETE FROM produtos WHERE id = ?').run(id);

    return {
      mensagem: `Produto "${prod.nome}" excluído com sucesso.`,
      imagem_path: prod.imagem_path
    };
  }
}
