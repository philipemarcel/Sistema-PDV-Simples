import { getDatabase } from '../config/database.js';
import { normalizeSearchText, ensureSqliteNormText } from '../utils/search.js';
import { toCents, fromCents, numericInput, nonNegativeInteger, positiveInteger } from '../utils/money.js';

const priceValue = (value, label) => fromCents(toCents(numericInput(value, label), label));

export function getValidityWindow(refDate = new Date()) {
  const base = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const pad = (n) => String(n).padStart(2, '0');
  const formatYMD = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hoje = formatYMD(base);

  const targetMonth = base.getMonth() + 3;
  const limitDate = new Date(base.getFullYear(), targetMonth, base.getDate());
  if (limitDate.getMonth() !== (targetMonth % 12)) {
    limitDate.setDate(0);
  }
  const limite3Meses = formatYMD(limitDate);
  return { hoje, limite3Meses };
}

export function computeProductValidityInfo(dataValidade, refDate = new Date()) {
  const clean = dataValidade ? String(dataValidade).trim() : '';
  if (!clean) {
    return {
      data_validade: null,
      status_validade: 'SEM_VALIDADE',
      dias_para_vencer: null
    };
  }

  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return {
      data_validade: clean,
      status_validade: 'SEM_VALIDADE',
      dias_para_vencer: null
    };
  }

  const [y, m, d] = parts;
  const expDate = new Date(y, m - 1, d);
  const todayDate = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const diasParaVencer = Math.round((expDate.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));
  const { hoje, limite3Meses } = getValidityWindow(refDate);

  let statusValidade = 'EM_DIA';
  if (clean < hoje) {
    statusValidade = 'VENCIDO';
  } else if (clean <= limite3Meses) {
    statusValidade = 'VENCENDO_3M';
  }

  return {
    data_validade: clean,
    status_validade: statusValidade,
    dias_para_vencer: diasParaVencer
  };
}

export function computeProductInstallmentInfo(product = {}) {
  const rawParcelas = product.parcelas_prazo;
  const rawValorParcela = product.valor_parcela_prazo;

  const parcelas = rawParcelas !== null && rawParcelas !== undefined && rawParcelas !== ''
    ? parseInt(rawParcelas, 10)
    : null;
  const valorParcelaNum = rawValorParcela !== null && rawValorParcela !== undefined && rawValorParcela !== ''
    ? Number(rawValorParcela)
    : null;

  if (!parcelas || isNaN(parcelas) || parcelas < 1 || !valorParcelaNum || isNaN(valorParcelaNum) || valorParcelaNum <= 0) {
    return {
      parcelas_prazo: null,
      valor_parcela_prazo: null,
      preco_prazo_total: null,
      acrescimo_prazo_unitario: 0
    };
  }

  const valorParcelaCents = Math.round((valorParcelaNum + Number.EPSILON) * 100);
  const precoPrazoTotalCents = valorParcelaCents * parcelas;
  const precoVendaCents = Math.round(((Number(product.preco_venda) || 0) + Number.EPSILON) * 100);
  const acrescimoUnitarioCents = Math.max(0, precoPrazoTotalCents - precoVendaCents);

  return {
    parcelas_prazo: parcelas,
    valor_parcela_prazo: fromCents(valorParcelaCents),
    preco_prazo_total: fromCents(precoPrazoTotalCents),
    acrescimo_prazo_unitario: fromCents(acrescimoUnitarioCents)
  };
}

export class ProductService {
  constructor(db = null) {
    this._customDb = db;
  }

  get db() {
    return this._customDb || getDatabase();
  }

  normalizeInstallmentOption(parcelasRaw, valorParcelaRaw) {
    const isParcelasEmpty = parcelasRaw === undefined || parcelasRaw === null || String(parcelasRaw).trim() === '' || Number(parcelasRaw) === 0;
    const isValorEmpty = valorParcelaRaw === undefined || valorParcelaRaw === null || String(valorParcelaRaw).trim() === '' || Number(valorParcelaRaw) === 0;

    if (isParcelasEmpty && isValorEmpty) {
      return { parcelas_prazo: null, valor_parcela_prazo: null };
    }

    if (isParcelasEmpty || isValorEmpty) {
      throw new Error('Para configurar o valor a prazo, informe tanto a quantidade de parcelas quanto o valor da parcela (ou deixe ambos em branco).');
    }

    const parcelas = positiveInteger(parcelasRaw, 'Quantidade de parcelas a prazo');
    const valorParcela = priceValue(valorParcelaRaw, 'Valor da parcela a prazo');
    if (valorParcela <= 0) {
      throw new Error('O valor da parcela a prazo deve ser maior que zero.');
    }

    return {
      parcelas_prazo: parcelas,
      valor_parcela_prazo: valorParcela
    };
  }

  normalizeExpirationDate(raw) {
    if (raw === undefined) return undefined;
    if (raw === null) return null;
    const str = String(raw).trim();
    if (!str) return null;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      throw new Error('A data de validade informada é inválida. Use o formato AAAA-MM-DD.');
    }

    const [y, m, d] = str.split('-').map(Number);
    const parsed = new Date(y, m - 1, d);
    if (
      parsed.getFullYear() !== y ||
      parsed.getMonth() + 1 !== m ||
      parsed.getDate() !== d
    ) {
      throw new Error('A data de validade informada não existe no calendário.');
    }

    return str;
  }

  _enrichProductValidity(product, refDate = new Date()) {
    if (!product) return product;
    const info = computeProductValidityInfo(product.data_validade, refDate);
    const installmentInfo = computeProductInstallmentInfo(product);
    return {
      ...product,
      data_validade: info.data_validade,
      status_validade: info.status_validade,
      dias_para_vencer: info.dias_para_vencer,
      parcelas_prazo: installmentInfo.parcelas_prazo,
      valor_parcela_prazo: installmentInfo.valor_parcela_prazo,
      preco_prazo_total: installmentInfo.preco_prazo_total,
      acrescimo_prazo_unitario: installmentInfo.acrescimo_prazo_unitario
    };
  }

  /**
   * Resumo consolidado de produtos ativos vencidos ou vencendo em até 3 meses
   */
  getExpirationAlertsSummary(refDate = new Date()) {
    const { hoje, limite3Meses } = getValidityWindow(refDate);

    const rows = this.db.prepare(`
      SELECT 
        p.id,
        p.nome,
        p.categoria_id,
        c.nome as categoria_nome,
        p.quantidade_estoque,
        p.preco_venda,
        p.parcelas_prazo,
        p.valor_parcela_prazo,
        p.imagem_path,
        p.data_validade,
        p.ativo
      FROM produtos p
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE p.ativo = 1
        AND p.data_validade IS NOT NULL
        AND p.data_validade != ''
        AND p.data_validade <= ?
      ORDER BY p.data_validade ASC, p.quantidade_estoque DESC, p.nome COLLATE NOCASE ASC
    `).all(limite3Meses);

    const enriched = rows.map(r => this._enrichProductValidity(r, refDate));
    let totalVencidos = 0;
    let totalVencendo3m = 0;
    let unidadesEmAlerta = 0;

    for (const item of enriched) {
      if (item.status_validade === 'VENCIDO') {
        totalVencidos++;
      } else if (item.status_validade === 'VENCENDO_3M') {
        totalVencendo3m++;
      }
      unidadesEmAlerta += Number(item.quantidade_estoque || 0);
    }

    return {
      hoje,
      limite_3_meses: limite3Meses,
      total_vencidos: totalVencidos,
      total_vencendo_3m: totalVencendo3m,
      vencidos_count: totalVencidos,
      vencendo_3_meses_count: totalVencendo3m,
      total_em_alerta: totalVencidos + totalVencendo3m,
      unidades_em_alerta: unidadesEmAlerta,
      produtos_alerta: enriched
    };
  }

  /**
   * Lista produtos com suporte a busca, filtro de categoria, status de validade e paginação
   */
  listProducts({ busca = '', categoria_id = null, ativo = null, validade = null, page = 1, limit = 50 } = {}, cargo = 'ADMIN') {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const offset = (pageNum - 1) * limitNum;

    const now = new Date();
    const { hoje, limite3Meses } = getValidityWindow(now);

    const conditions = [];
    const params = [];

    if (busca && busca.trim()) {
      ensureSqliteNormText(this.db);
      const tokens = normalizeSearchText(busca).split(/\s+/).filter(Boolean);
      if (tokens.length > 0) {
        tokens.forEach((tok) => {
          conditions.push('(NORM_TEXT(p.id) LIKE ? OR NORM_TEXT(p.nome) LIKE ?)');
          const term = `%${tok}%`;
          params.push(term, term);
        });
      }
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

    const valFilter = validade ? String(validade).trim().toUpperCase() : '';
    if (valFilter === 'ALERTA' || valFilter === 'ALERTA_3M' || valFilter === 'ALERTA_VALIDADE') {
      conditions.push("p.data_validade IS NOT NULL AND p.data_validade != '' AND p.data_validade <= ?");
      params.push(limite3Meses);
    } else if (valFilter === 'VENCENDO_3M') {
      conditions.push("p.data_validade IS NOT NULL AND p.data_validade != '' AND p.data_validade >= ? AND p.data_validade <= ?");
      params.push(hoje, limite3Meses);
    } else if (valFilter === 'VENCIDO') {
      conditions.push("p.data_validade IS NOT NULL AND p.data_validade != '' AND p.data_validade < ?");
      params.push(hoje);
    } else if (valFilter === 'EM_DIA') {
      conditions.push("p.data_validade IS NOT NULL AND p.data_validade != '' AND p.data_validade > ?");
      params.push(limite3Meses);
    } else if (valFilter === 'COM_VALIDADE') {
      conditions.push("p.data_validade IS NOT NULL AND p.data_validade != ''");
    } else if (valFilter === 'SEM_VALIDADE') {
      conditions.push("(p.data_validade IS NULL OR p.data_validade = '')");
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Consulta do total de registros para metadados de paginação
    const countSql = `SELECT COUNT(*) as total FROM produtos p ${whereClause}`;
    const { total } = this.db.prepare(countSql).get(...params);

    const orderByClause = (valFilter && valFilter !== 'SEM_VALIDADE')
      ? 'ORDER BY p.data_validade ASC, p.criado_em DESC, p.rowid DESC'
      : 'ORDER BY p.criado_em DESC, p.rowid DESC';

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
        p.parcelas_prazo,
        p.valor_parcela_prazo,
        p.imagem_path, 
        p.data_validade,
        p.ativo, 
        p.criado_em, 
        p.atualizado_em
      FROM produtos p
      LEFT JOIN categorias c ON c.id = p.categoria_id
      ${whereClause}
      ${orderByClause}
      LIMIT ? OFFSET ?
    `;

    const rawProdutos = this.db.prepare(listSql).all(...params, limitNum, offset);
    const produtos = rawProdutos.map(p => this._enrichProductValidity(p, now));

    return {
      produtos: cargo === 'CAIXA' ? produtos.map(({ preco_custo, ...item }) => item) : produtos,
      ...(cargo !== 'CAIXA' ? { metricas_estoque: this.getInventoryMetrics(now) } : {}),
      alertas_validade: this.getExpirationAlertsSummary(now),
      paginacao: {
        total,
        page: pageNum,
        limit: limitNum,
        total_pages: Math.ceil(total / limitNum) || 1
      }
    };
  }

  getProductById(id, cargo = 'ADMIN') {
    const stmt = this.db.prepare(`
      SELECT 
        p.id, 
        p.nome, 
        p.categoria_id, 
        c.nome as categoria_nome,
        p.quantidade_estoque, 
        p.preco_custo,
        p.preco_venda, 
        p.parcelas_prazo,
        p.valor_parcela_prazo,
        p.imagem_path, 
        p.data_validade,
        p.ativo, 
        p.criado_em, 
        p.atualizado_em
      FROM produtos p
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE p.id = ?
    `);
    const product = stmt.get(id);
    if (!product) return product;
    const enriched = this._enrichProductValidity(product);
    if (cargo === 'CAIXA') delete enriched.preco_custo;
    return enriched;
  }

  /**
   * Métricas financeiras e de custo do estoque (Acesso exclusivo ADMIN)
   */
  getInventoryMetrics(refDate = new Date()) {
    const { hoje, limite3Meses } = getValidityWindow(refDate);
    const sql = `
      SELECT 
        COUNT(*) as total_itens,
        COALESCE(SUM(quantidade_estoque), 0) as total_unidades,
        COALESCE(SUM(quantidade_estoque * preco_custo), 0) as custo_total_estoque,
        COALESCE(SUM(quantidade_estoque * preco_venda), 0) as valor_venda_estoque,
        COUNT(CASE WHEN preco_custo > 0 THEN 1 END) as itens_com_custo,
        COUNT(CASE WHEN data_validade IS NOT NULL AND data_validade != '' AND data_validade < ? THEN 1 END) as itens_vencidos,
        COUNT(CASE WHEN data_validade IS NOT NULL AND data_validade != '' AND data_validade >= ? AND data_validade <= ? THEN 1 END) as itens_vencendo_3m
      FROM produtos
      WHERE ativo = 1
    `;
    const row = this.db.prepare(sql).get(hoje, hoje, limite3Meses);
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
      itens_com_custo: row.itens_com_custo,
      itens_vencidos: row.itens_vencidos || 0,
      itens_vencendo_3m: row.itens_vencendo_3m || 0
    };
  }

  getStockMetrics() {
    return this.getInventoryMetrics();
  }

  /**
   * Visão Geral Consolidada do Estoque por Categoria e Itens
   */
  getStockOverview(cargo = 'ADMIN') {
    const now = new Date();
    const { hoje, limite3Meses } = getValidityWindow(now);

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
        COUNT(CASE WHEN p.quantidade_estoque > 0 AND p.quantidade_estoque <= 5 THEN 1 END) as total_estoque_baixo,
        COUNT(CASE WHEN p.data_validade IS NOT NULL AND p.data_validade != '' AND p.data_validade < ? THEN 1 END) as total_vencidos,
        COUNT(CASE WHEN p.data_validade IS NOT NULL AND p.data_validade != '' AND p.data_validade >= ? AND p.data_validade <= ? THEN 1 END) as total_vencendo_3m
      FROM produtos p
      WHERE p.ativo = 1
    `).get(hoje, hoje, limite3Meses);

    const rawProdutos = this.db.prepare(`
      SELECT 
        p.id, 
        p.nome, 
        p.categoria_id, 
        c.nome as categoria_nome,
        p.quantidade_estoque, 
        p.preco_custo,
        p.preco_venda, 
        p.parcelas_prazo,
        p.valor_parcela_prazo,
        p.imagem_path, 
        p.data_validade,
        p.ativo,
        p.criado_em
      FROM produtos p
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE p.ativo = 1
      ORDER BY p.criado_em DESC, p.rowid DESC
    `).all();

    const produtos = rawProdutos.map(p => this._enrichProductValidity(p, now));

    return {
      totais: cargo === 'CAIXA' ? Object.fromEntries(Object.entries(totals).filter(([key])=>key !== 'custo_total')) : totals,
      categorias: cargo === 'CAIXA' ? categoriesOverview.map(({custo_total,...row})=>row) : categoriesOverview,
      produtos: cargo === 'CAIXA' ? produtos.map(({preco_custo,...row})=>row) : produtos
    };
  }

  /**
   * Cria novo produto com transação atômica registrando estoque inicial
   */
  createProduct({ id, nome, categoria_id, quantidade_estoque = 0, preco_custo = 0, preco_venda, parcelas_prazo = null, valor_parcela_prazo = null, imagem_path = null, data_validade = null, ativo = 1, usuario_id }) {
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

    const preco = priceValue(preco_venda, 'Preço de venda');
    const custo = priceValue(preco_custo, 'Preço de custo');
    const qtdInicial = nonNegativeInteger(quantidade_estoque, 'Quantidade inicial');

    const validadeNorm = this.normalizeExpirationDate(data_validade) ?? null;
    const installmentNorm = this.normalizeInstallmentOption(parcelas_prazo, valor_parcela_prazo);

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
          INSERT INTO produtos (id, nome, categoria_id, quantidade_estoque, preco_custo, preco_venda, parcelas_prazo, valor_parcela_prazo, imagem_path, data_validade, ativo)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(cleanId, cleanNome, categoria_id, qtdInicial, custo, preco, installmentNorm.parcelas_prazo, installmentNorm.valor_parcela_prazo, imagem_path, validadeNorm, isAtivo);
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
  updateProduct(id, { nome, categoria_id, preco_custo, preco_venda, parcelas_prazo, valor_parcela_prazo, imagem_path, data_validade, ativo }) {
    const product = this.getProductById(id);
    if (!product) {
      throw new Error('Produto não encontrado.');
    }

    const newNome = nome !== undefined ? nome.trim() : product.nome;
    const newCatId = categoria_id !== undefined ? categoria_id : product.categoria_id;
    const newPreco = priceValue(preco_venda !== undefined ? preco_venda : product.preco_venda, 'Preço de venda');
    const newCusto = priceValue(preco_custo !== undefined ? preco_custo : (product.preco_custo ?? 0), 'Preço de custo');
    const newImg = imagem_path !== undefined ? imagem_path : product.imagem_path;
    const newValidade = data_validade !== undefined
      ? this.normalizeExpirationDate(data_validade)
      : (product.data_validade || null);

    let newParcelasPrazo = product.parcelas_prazo ?? null;
    let newValorParcelaPrazo = product.valor_parcela_prazo ?? null;
    if (parcelas_prazo !== undefined || valor_parcela_prazo !== undefined) {
      const pArg = parcelas_prazo !== undefined ? parcelas_prazo : product.parcelas_prazo;
      const vArg = valor_parcela_prazo !== undefined ? valor_parcela_prazo : product.valor_parcela_prazo;
      const installmentNorm = this.normalizeInstallmentOption(pArg, vArg);
      newParcelasPrazo = installmentNorm.parcelas_prazo;
      newValorParcelaPrazo = installmentNorm.valor_parcela_prazo;
    }

    let newAtivo = product.ativo;
    if (ativo !== undefined && ativo !== null) {
      newAtivo = (ativo === 0 || ativo === '0' || ativo === false || ativo === 'false') ? 0 : 1;
    }

    if (!newNome) {
      throw new Error('O nome do produto não pode ser vazio.');
    }

    // Valida categoria se foi alterada
    if (newCatId !== product.categoria_id) {
      const cat = this.db.prepare('SELECT id FROM categorias WHERE id = ?').get(newCatId);
      if (!cat) throw new Error('Categoria selecionada não existe.');
    }

    this.db.prepare(`
      UPDATE produtos
      SET nome = ?, categoria_id = ?, preco_custo = ?, preco_venda = ?, parcelas_prazo = ?, valor_parcela_prazo = ?, imagem_path = ?, data_validade = ?, ativo = ?, atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(newNome, newCatId, newCusto, newPreco, newParcelasPrazo, newValorParcelaPrazo, newImg, newValidade, newAtivo, id);

    return this.getProductById(id);
  }

  /**
   * Realiza entrada ou saída manual de estoque garantindo integridade ACID
   */
  moveStock({ produto_id, tipo, quantidade, motivo, usuario_id }) {
    if (!['ENTRADA_MANUAL', 'SAIDA_MANUAL'].includes(tipo)) {
      throw new Error('O tipo de movimentação deve ser "ENTRADA_MANUAL" ou "SAIDA_MANUAL".');
    }

    const qtd = positiveInteger(quantidade);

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

      nonNegativeInteger(qtdNova, 'Estoque resultante');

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
