import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { getDatabase, closeDatabase } from '../src/config/database.js';
import { seedUsers } from '../src/db/seed.js';
import { CategoryService } from '../src/services/categoryService.js';
import { ProductService } from '../src/services/productService.js';
import { SaleService } from '../src/services/saleService.js';

describe('Módulo 4: Relatórios Paginados, Reembolso ACID com Sudo Mode e Promoções', () => {
  let server;
  let baseUrl;
  let adminToken;
  let caixaToken;
  let db;
  let testCategoriaId;

  async function request(path, options = {}) {
    const url = `${baseUrl}${path}`;
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    let body = options.body;

    if (body && typeof body === 'object') {
      body = JSON.stringify(body);
    }

    const res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body
    });

    const data = await res.json().catch(() => null);
    return { status: res.status, body: data };
  }

  before(async () => {
    db = getDatabase(':memory:');
    seedUsers(db);
    CategoryService.clearCache();

    const cat = new CategoryService(db).createCategory({ nome: 'Bebidas Premium', descricao: 'Bebidas artesanais' });
    testCategoriaId = cat.id;

    const prodService = new ProductService(db);
    prodService.createProduct({
      id: 'SKU-M4-01',
      nome: 'Cerveja Artesanal IPA 500ml',
      categoria_id: cat.id,
      quantidade_estoque: 20,
      preco_venda: 15.00,
      usuario_id: 1
    });

    prodService.createProduct({
      id: 'SKU-M4-02',
      nome: 'Vinho Tinto Seco 750ml',
      categoria_id: cat.id,
      quantidade_estoque: 10,
      preco_venda: 50.00,
      usuario_id: 1
    });

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;

    const adminLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'admin', password: 'admin123' }
    });
    adminToken = adminLogin.body.token;

    const caixaLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { username: 'caixa1', password: 'caixa123' }
    });
    caixaToken = caixaLogin.body.token;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    closeDatabase();
  });

  // ==========================================
  // 1. REEMBOLSO / ESTORNO ACID COM SUDO MODE
  // ==========================================
  describe('1. Reembolso de Venda (ACID + Sudo Mode)', () => {
    let vendaId;

    before(async () => {
      // Cria uma venda de teste: 3 unidades de SKU-M4-01 (Estoque inicial 20 -> cai para 17)
      const res = await request('/api/vendas', {
        method: 'POST',
        headers: { Authorization: `Bearer ${caixaToken}` },
        body: {
          itens: [{ produto_id: 'SKU-M4-01', quantidade: 3 }],
          forma_pagamento: 'DINHEIRO',
          valor_pago: 50.00
        }
      });
      vendaId = res.body.venda.venda_id;

      // Confirma que o estoque baixou para 17
      const prod = db.prepare('SELECT quantidade_estoque FROM produtos WHERE id = ?').get('SKU-M4-01');
      assert.strictEqual(prod.quantidade_estoque, 17);
    });

    test('Tentativa de estorno SEM fornecer senha do administrador falha com 400', async () => {
      const res = await request(`/api/vendas/${vendaId}/estorno`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { motivo: 'Cliente desistiu' } // Sem senhaAdminAtual
      });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.erro.includes('senha atual do administrador'));
    });

    test('Tentativa de estorno com senha de admin INCORRETA falha com 403', async () => {
      const res = await request(`/api/vendas/${vendaId}/estorno`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { motivo: 'Cliente desistiu', senhaAdminAtual: 'senha_errada' }
      });

      assert.strictEqual(res.status, 403);
      assert.ok(res.body.erro.includes('Senha atual do administrador incorreta'));
    });

    test('Operador CAIXA não tem permissão para realizar estornos (RBAC 403)', async () => {
      const res = await request(`/api/vendas/${vendaId}/estorno`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${caixaToken}` },
        body: { motivo: 'Tentativa caixa', senhaAdminAtual: 'admin123' }
      });

      assert.strictEqual(res.status, 403);
    });

    test('Estorno com senha de admin CORRETA devolve estoque automaticamente e gera registros contábeis (ACID)', async () => {
      const res = await request(`/api/vendas/${vendaId}/estorno`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          motivo: 'Produto devolvido lacrado pelo cliente',
          senhaAdminAtual: 'admin123'
        }
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.estorno.status, 'ESTORNADA');
      assert.strictEqual(res.body.estorno.valor_estornado, 45.00);

      // 1. Confirma que o estoque voltou de 17 para 20
      const prod = db.prepare('SELECT quantidade_estoque FROM produtos WHERE id = ?').get('SKU-M4-01');
      assert.strictEqual(prod.quantidade_estoque, 20, 'Estoque deve ser restaurado após o estorno!');

      // 2. Confirma registro na tabela devolucoes
      const devRow = db.prepare('SELECT * FROM devolucoes WHERE venda_id = ?').get(vendaId);
      assert.ok(devRow);
      assert.strictEqual(devRow.valor_estornado, 45.00);

      // 3. Confirma auditoria em movimentacoes_estoque
      const movRow = db.prepare(`
        SELECT * FROM movimentacoes_estoque 
        WHERE produto_id = 'SKU-M4-01' AND tipo = 'ESTORNO'
        ORDER BY id DESC LIMIT 1
      `).get();
      assert.ok(movRow);
      assert.strictEqual(movRow.quantidade, 3);
      assert.strictEqual(movRow.quantidade_nova, 20);
    });

    test('Tentativa de estornar a mesma venda novamente deve falhar', async () => {
      const res = await request(`/api/vendas/${vendaId}/estorno`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { motivo: 'Segunda tentativa', senhaAdminAtual: 'admin123' }
      });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.erro.includes('já foi estornada'));
    });
  });

  // ==========================================
  // 2. RELATÓRIOS, PAGINAÇÃO (50 ITENS) E GRÁFICOS
  // ==========================================
  describe('2. Relatórios Financeiros Paginados e Gráficos Analíticos', () => {
    before(async () => {
      // Realiza algumas vendas ativas para alimentar os relatórios
      await request('/api/vendas', {
        method: 'POST',
        headers: { Authorization: `Bearer ${caixaToken}` },
        body: {
          itens: [{ produto_id: 'SKU-M4-01', quantidade: 2 }], // 30.00
          forma_pagamento: 'CARTAO_CREDITO',
          parcelas: 2
        }
      });

      await request('/api/vendas', {
        method: 'POST',
        headers: { Authorization: `Bearer ${caixaToken}` },
        body: {
          itens: [{ produto_id: 'SKU-M4-02', quantidade: 1 }], // 50.00
          forma_pagamento: 'PIX'
        }
      });
    });

    test('Operador CAIXA não pode acessar relatórios (403 Forbidden)', async () => {
      const res = await request('/api/relatorios/vendas', {
        headers: { Authorization: `Bearer ${caixaToken}` }
      });
      assert.strictEqual(res.status, 403);
    });

    test('ADMIN consulta relatório com limite de 50 itens por página e metadados de paginação', async () => {
      const res = await request('/api/relatorios/vendas?periodo=hoje&limit=50&page=1', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.paginacao.limit, 50);
      assert.strictEqual(res.body.paginacao.page, 1);
      assert.ok(res.body.paginacao.total >= 3);
      assert.ok(Array.isArray(res.body.vendas));
    });

    test('Relatório entrega dados para o gráfico de saídas por categoria e geral de cada categoria', async () => {
      const res = await request('/api/relatorios/vendas?periodo=hoje', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body.graficos.saidas_por_categoria));

      const catBebidas = res.body.graficos.saidas_por_categoria.find(c => c.categoria_nome === 'Bebidas Premium');
      assert.ok(catBebidas, 'Categoria deve constar no demonstrativo');
      assert.ok(catBebidas.total_itens > 0);
      assert.ok(Array.isArray(catBebidas.principais_produtos), 'Deve detalhar as saídas gerais da categoria');
    });

    test('Relatório entrega dados do gráfico temporal (Timeline) e ranking geral', async () => {
      const res = await request('/api/relatorios/vendas?periodo=hoje', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body.graficos.timeline));
      assert.ok(Array.isArray(res.body.itens_mais_vendidos));
      assert.ok(res.body.metricas.total_liquido_real > 0);
      assert.ok(res.body.metricas.total_estornado > 0, 'Deve contabilizar o estorno realizado');
    });

    test('Relatório entrega detalhamento de Preço de Custo x Venda (CMV e Lucro Real)', async () => {
      const res = await request('/api/relatorios/vendas?periodo=hoje', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.detalhamento_custo_venda, 'Deve conter detalhamento_custo_venda');
      const { custo_total_cmv, receita_total, lucro_total, margem_media_pct, produtos } = res.body.detalhamento_custo_venda;
      assert.strictEqual(typeof custo_total_cmv, 'number');
      assert.strictEqual(typeof receita_total, 'number');
      assert.strictEqual(typeof lucro_total, 'number');
      assert.strictEqual(typeof margem_media_pct, 'number');
      assert.ok(Array.isArray(produtos));
      assert.ok(produtos.length > 0);
      const item = produtos[0];
      assert.ok(item.produto_nome);
      assert.strictEqual(typeof item.preco_custo, 'number');
      assert.strictEqual(typeof item.custo_total_cmv, 'number');
      assert.strictEqual(typeof item.lucro_bruto_real, 'number');
    });

    test('Relatório entrega detalhamento de Total Bruto, Descontos e Itens Vendidos', async () => {
      const res = await request('/api/relatorios/vendas?periodo=hoje', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.detalhamento_total_bruto, 'Deve conter detalhamento_total_bruto');
      const { total_bruto, total_desconto, total_liquido, ticket_medio, total_itens_vendidos, vendas_com_desconto } = res.body.detalhamento_total_bruto;
      assert.strictEqual(typeof total_bruto, 'number');
      assert.strictEqual(typeof total_desconto, 'number');
      assert.strictEqual(typeof total_liquido, 'number');
      assert.strictEqual(typeof ticket_medio, 'number');
      assert.strictEqual(typeof total_itens_vendidos, 'number');
      assert.ok(Array.isArray(vendas_com_desconto));
    });

    test('Relatório entrega detalhamento de Métodos de Pagamento e Parcelamento no Crédito', async () => {
      const res = await request('/api/relatorios/vendas?periodo=hoje', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.detalhamento_metodos_pagamento, 'Deve conter detalhamento_metodos_pagamento');
      const { metodos, parcelamento_credito } = res.body.detalhamento_metodos_pagamento;
      assert.ok(Array.isArray(metodos));
      assert.ok(metodos.some(m => m.forma_pagamento === 'CARTAO_CREDITO' || m.forma_pagamento === 'PIX'));
      assert.ok(Array.isArray(parcelamento_credito));
    });
  });

  // ==========================================
  // 3. SISTEMA DE PROMOÇÕES E RECÁLCULO NA FRENTE DE CAIXA
  // ==========================================
  describe('3. Promoções Dinâmicas e Recálculo Automático', () => {
    test('ADMIN pode criar regra de promoção por categoria', async () => {
      const res = await request('/api/promocoes', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          nome: 'Desconto 10% Bebidas',
          tipo_alvo: 'CATEGORIA',
          alvo_id: testCategoriaId,
          tipo_desconto: 'PORCENTAGEM',
          valor_desconto: 10
        }
      });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.promocao.nome, 'Desconto 10% Bebidas');
    });

    test('Frente de Caixa recalcula valores automaticamente com base na promoção ativa', async () => {
      // Vinho custa R$ 50.00. Com 10% de promoção na categoria, desconto deve ser R$ 5.00 e total R$ 45.00
      const res = await request('/api/vendas', {
        method: 'POST',
        headers: { Authorization: `Bearer ${caixaToken}` },
        body: {
          itens: [{ produto_id: 'SKU-M4-02', quantidade: 1 }], // Preço 50.00
          forma_pagamento: 'PIX'
        }
      });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.venda.total_bruto, 50.00);
      assert.strictEqual(res.body.venda.total_desconto, 5.00, 'Promoção de 10% deve ser aplicada automaticamente');
      assert.strictEqual(res.body.venda.total_liquido, 45.00);
    });
  });
});
