import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { getDatabase, closeDatabase } from '../src/config/database.js';
import { seedUsers } from '../src/db/seed.js';
import { CategoryService } from '../src/services/categoryService.js';
import { ProductService } from '../src/services/productService.js';

describe('Módulo 3: Frente de Caixa e Transações Atômicas de Vendas (ACID)', () => {
  let server;
  let baseUrl;
  let adminToken;
  let caixaToken;
  let db;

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

    // Cria dados de teste
    const cat = new CategoryService(db).createCategory({ nome: 'Alimentos', descricao: 'Itens de mercado' });
    const prodService = new ProductService(db);
    prodService.createProduct({
      id: 'SKU-CAIXA-01',
      nome: 'Biscoito Recheado 140g',
      categoria_id: cat.id,
      quantidade_estoque: 10,
      preco_venda: 4.50,
      usuario_id: 1
    });

    prodService.createProduct({
      id: 'SKU-CAIXA-02',
      nome: 'Café Torrado 500g',
      categoria_id: cat.id,
      quantidade_estoque: 5,
      preco_venda: 18.90,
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

  test('Operador CAIXA realiza venda em DINHEIRO com sucesso e troco calculado', async () => {
    const res = await request('/api/vendas', {
      method: 'POST',
      headers: { Authorization: `Bearer ${caixaToken}` },
      body: {
        itens: [
          { produto_id: 'SKU-CAIXA-01', quantidade: 2 } // 2 x 4.50 = 9.00
        ],
        forma_pagamento: 'DINHEIRO',
        valor_pago: 10.00,
        pagamentos: [{ forma_pagamento: 'DINHEIRO', valor: 9.00 }],
        cliente_id: null
      }
    });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.venda.total_liquido, 9.00);
    assert.strictEqual(res.body.venda.troco, 1.00);
    assert.strictEqual(res.body.venda.forma_pagamento, 'DINHEIRO');

    // Verifica se baixou o estoque de 10 para 8
    const prodRes = await request('/api/produtos/SKU-CAIXA-01', {
      headers: { Authorization: `Bearer ${caixaToken}` }
    });
    assert.strictEqual(prodRes.body.produto.quantidade_estoque, 8);

    // Verifica auditoria de movimentação do tipo VENDA
    const movRow = db.prepare(`
      SELECT * FROM movimentacoes_estoque 
      WHERE produto_id = 'SKU-CAIXA-01' AND tipo = 'VENDA'
      ORDER BY id DESC LIMIT 1
    `).get();
    assert.ok(movRow);
    assert.strictEqual(movRow.quantidade, 2);
    assert.strictEqual(movRow.quantidade_anterior, 10);
    assert.strictEqual(movRow.quantidade_nova, 8);
  });

  test('Operador realiza venda no CARTÃO DE CRÉDITO com parcelamento', async () => {
    const res = await request('/api/vendas', {
      method: 'POST',
      headers: { Authorization: `Bearer ${caixaToken}` },
      body: {
        itens: [
          { produto_id: 'SKU-CAIXA-02', quantidade: 2 } // 2 x 18.90 = 37.80
        ],
        forma_pagamento: 'CARTAO_CREDITO',
        parcelas: 3,
        pagamentos: [{ forma_pagamento: 'CARTAO_CREDITO', valor: 37.80 }],
        cliente_id: null
      }
    });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.venda.total_liquido, 37.80);
    assert.strictEqual(res.body.venda.parcelas, 3);
  });

  test('Operador realiza venda via PIX', async () => {
    const res = await request('/api/vendas', {
      method: 'POST',
      headers: { Authorization: `Bearer ${caixaToken}` },
      body: {
        itens: [
          { produto_id: 'SKU-CAIXA-01', quantidade: 1 }
        ],
        forma_pagamento: 'PIX'
      }
    });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.venda.forma_pagamento, 'PIX');
  });

  test('Tentativa de venda com estoque insuficiente dispara ROLLBACK atômico', async () => {
    // Café SKU-CAIXA-02 começou com 5, vendemos 2 no teste anterior, resta 3
    const res = await request('/api/vendas', {
      method: 'POST',
      headers: { Authorization: `Bearer ${caixaToken}` },
      body: {
        itens: [
          { produto_id: 'SKU-CAIXA-02', quantidade: 10 } // Pede 10 mas só tem 3
        ],
        forma_pagamento: 'DINHEIRO',
        valor_pago: 200.00
      }
    });

    assert.strictEqual(res.status, 400);
    assert.ok(res.body.erro.includes('Estoque insuficiente'));

    // Verifica que o estoque permanece 3 e não foi alterado
    const prod = db.prepare('SELECT quantidade_estoque FROM produtos WHERE id = ?').get('SKU-CAIXA-02');
    assert.strictEqual(prod.quantidade_estoque, 3, 'Estoque deve ser revertido após erro (Rollback ACID)');
  });

  test('Consulta de comprovante de venda por ID (/api/vendas/:id)', async () => {
    // Realiza uma venda rápida
    const vRes = await request('/api/vendas', {
      method: 'POST',
      headers: { Authorization: `Bearer ${caixaToken}` },
      body: {
        itens: [{ produto_id: 'SKU-CAIXA-01', quantidade: 1 }],
        forma_pagamento: 'CARTAO_DEBITO'
      }
    });

    const vendaId = vRes.body.venda.venda_id;

    const res = await request(`/api/vendas/${vendaId}`, {
      headers: { Authorization: `Bearer ${caixaToken}` }
    });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.venda.id, vendaId);
    assert.ok(res.body.venda.itens.length >= 1);
    assert.ok(res.body.venda.itens[0].nome, 'Item deve ter a propriedade nome preenchida');
    assert.ok(res.body.venda.itens[0].produto_nome, 'Item deve ter a propriedade produto_nome preenchida');
    assert.notStrictEqual(res.body.venda.itens[0].nome, 'undefined');
  });
});
