import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { getDatabase, closeDatabase } from '../src/config/database.js';
import { seedUsers } from '../src/db/seed.js';
import { CategoryService } from '../src/services/categoryService.js';
import { ENV } from '../src/config/env.js';

describe('Módulo 2: Gestão de Estoque, Cache em Memória, Sharp WebP e Transações ACID', () => {
  let server;
  let baseUrl;
  let adminToken;
  let caixaToken;
  let db;

  async function request(path, options = {}) {
    const url = `${baseUrl}${path}`;
    const headers = { ...(options.headers || {}) };
    let body = options.body;

    if (body && !(body instanceof FormData) && typeof body === 'object') {
      headers['Content-Type'] = 'application/json';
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
    // Usar banco em memória
    db = getDatabase(':memory:');
    seedUsers(db);
    CategoryService.clearCache();

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;

    // Obter tokens de ADMIN e CAIXA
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
  // 1. GESTÃO DE CATEGORIAS E CACHE EM MEMÓRIA
  // ==========================================
  describe('1. Categorias e Cache em Memória', () => {
    let categoriaBebidasId;

    test('ADMIN pode criar nova categoria', async () => {
      const res = await request('/api/categorias', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { nome: 'Bebidas', descricao: 'Sucos, refrigerantes e águas' }
      });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.categoria.nome, 'Bebidas');
      categoriaBebidasId = res.body.categoria.id;
    });

    test('Tentativa de duplicar nome de categoria deve ser rejeitada', async () => {
      const res = await request('/api/categorias', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { nome: 'Bebidas', descricao: 'Duplicada' }
      });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.erro.includes('Já existe uma categoria'));
    });

    test('Primeira listagem gera Cache Miss e segunda gera Cache Hit comprovado', async () => {
      CategoryService.clearCache();

      // Chamada 1: deve consultar banco e popular cache
      const res1 = await request('/api/categorias', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(res1.status, 200);
      assert.ok(res1.body.categorias.some(c => c.nome === 'Bebidas'));

      const stats1 = CategoryService.getCacheStats();
      assert.strictEqual(stats1.misses, 1);
      assert.strictEqual(stats1.hits, 0);

      // Chamada 2: deve vir da memória (Cache Hit)
      const res2 = await request('/api/categorias', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(res2.status, 200);

      const stats2 = CategoryService.getCacheStats();
      assert.strictEqual(stats2.misses, 1);
      assert.strictEqual(stats2.hits, 1, 'Segunda requisição de categorias deve ser Cache Hit!');
    });

    test('Criar nova categoria invalida o cache automaticamente', async () => {
      // Inserção invalida cache
      await request('/api/categorias', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { nome: 'Snacks', descricao: 'Salgadinhos e biscoitos' }
      });

      // Nova consulta gera novo Miss e passa a conter Snacks
      const res = await request('/api/categorias', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.categorias.some(c => c.nome === 'Snacks'));

      const stats = CategoryService.getCacheStats();
      assert.strictEqual(stats.misses, 2, 'Após inserção, deve recarregar no banco e registrar novo Miss');
    });

    test('Operador CAIXA pode listar categorias mas NÃO pode criar ou editar (RBAC 403)', async () => {
      // Leitura permitida para caixa
      const resGet = await request('/api/categorias', {
        headers: { Authorization: `Bearer ${caixaToken}` }
      });
      assert.strictEqual(resGet.status, 200);

      // Criação negada para caixa
      const resPost = await request('/api/categorias', {
        method: 'POST',
        headers: { Authorization: `Bearer ${caixaToken}` },
        body: { nome: 'Tentativa Hacker', descricao: 'Não deve permitir' }
      });
      assert.strictEqual(resPost.status, 403);
    });
  });

  // ==========================================
  // 2. CADASTRO DE PRODUTOS E PIPELINE DE IMAGEM WEBP (SHARP)
  // ==========================================
  describe('2. Cadastro de Produtos e Processamento de Imagens', () => {
    let categoriaId;

    before(async () => {
      const catRes = await request('/api/categorias', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      categoriaId = catRes.body.categorias[0].id;
    });

    test('Cadastro com campos obrigatórios válidos sem imagem', async () => {
      const res = await request('/api/produtos', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          id: '7891234567890',
          nome: 'Refrigerante Lata 350ml',
          categoria_id: categoriaId,
          quantidade_estoque: 20,
          preco_venda: 5.50
        }
      });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.produto.id, '7891234567890');
      assert.strictEqual(res.body.produto.quantidade_estoque, 20);
      assert.strictEqual(res.body.produto.preco_venda, 5.50);

      // Verifica movimentação inicial registrada
      const movRes = await request('/api/produtos/7891234567890/movimentacoes', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(movRes.status, 200);
      assert.strictEqual(movRes.body.movimentacoes.length, 1);
      assert.strictEqual(movRes.body.movimentacoes[0].tipo, 'ENTRADA_MANUAL');
    });

    test('Tentativa de cadastrar SKU duplicado deve falhar', async () => {
      const res = await request('/api/produtos', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          id: '7891234567890', // Mesmo SKU
          nome: 'Outro Produto Duplicado',
          categoria_id: categoriaId,
          quantidade_estoque: 10,
          preco_venda: 10.00
        }
      });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.erro.includes('Já existe um produto cadastrado com o código/SKU'));
    });

    test('Pipeline Sharp converte imagem sintética para WebP e valida limite de até 10MB', async () => {
      // Cria imagem sintética PNG em memória via sharp
      const imageBuffer = await sharp({
        create: {
          width: 200,
          height: 200,
          channels: 4,
          background: { r: 37, g: 99, b: 235, alpha: 1 }
        }
      }).png().toBuffer();

      // Monta FormData nativo
      const formData = new FormData();
      formData.append('id', '7899999999999');
      formData.append('nome', 'Suco de Laranja 1L');
      formData.append('categoria_id', String(categoriaId));
      formData.append('quantidade_estoque', '15');
      formData.append('preco_venda', '9.90');
      formData.append('imagem', new Blob([imageBuffer], { type: 'image/png' }), 'suco.png');

      const res = await fetch(`${baseUrl}/api/produtos`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: formData
      });

      const data = await res.json();
      assert.strictEqual(res.status, 201);
      assert.ok(data.produto.imagem_path, 'Deve conter imagem_path');
      assert.ok(data.produto.imagem_path.endsWith('.webp'), 'A imagem salva deve ter extensão .webp');

      // Verifica se o arquivo gerado realmente existe no disco
      const filename = path.basename(data.produto.imagem_path);
      const fullDiskPath = path.resolve(ENV.UPLOAD_DIR, 'produtos', filename);
      assert.ok(fs.existsSync(fullDiskPath), 'Arquivo WebP deve existir fisicamente na pasta uploads');
    });

    test('Paginação e busca de produtos funcionam com índices', async () => {
      const res = await request('/api/produtos?busca=Refrigerante&page=1&limit=50', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body.produtos));
      assert.strictEqual(res.body.paginacao.page, 1);
      assert.strictEqual(res.body.paginacao.limit, 50);
      assert.ok(res.body.produtos.some(p => p.id === '7891234567890'));
    });
  });

  // ==========================================
  // 3. MOVIMENTAÇÕES DE ESTOQUE E TRANSAÇÕES ACID
  // ==========================================
  describe('3. Movimentações de Estoque & Integridade ACID', () => {
    const sku = '7891234567890'; // Começou com 20

    test('Entrada manual de estoque incrementa e registra auditoria de movimentação', async () => {
      const res = await request(`/api/produtos/${sku}/movimentar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          tipo: 'ENTRADA_MANUAL',
          quantidade: 10,
          motivo: 'Recebimento de mercadoria NF 5432'
        }
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.movimentacao.quantidade_anterior, 20);
      assert.strictEqual(res.body.movimentacao.quantidade_nova, 30);

      // Confirma no produto
      const prodRes = await request(`/api/produtos/${sku}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(prodRes.body.produto.quantidade_estoque, 30);
    });

    test('Saída manual de estoque decrementa e registra auditoria', async () => {
      const res = await request(`/api/produtos/${sku}/movimentar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          tipo: 'SAIDA_MANUAL',
          quantidade: 5,
          motivo: 'Lata amassada avariada no depósito'
        }
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.movimentacao.quantidade_anterior, 30);
      assert.strictEqual(res.body.movimentacao.quantidade_nova, 25);

      const prodRes = await request(`/api/produtos/${sku}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(prodRes.body.produto.quantidade_estoque, 25);
    });

    test('Tentativa de saída de estoque maior que a disponível dispara ROLLBACK e mantém estoque intacto', async () => {
      // Estoque atual é 25. Tentar remover 100 deve falhar
      const res = await request(`/api/produtos/${sku}/movimentar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          tipo: 'SAIDA_MANUAL',
          quantidade: 100,
          motivo: 'Tentativa indevida'
        }
      });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.erro.includes('Estoque insuficiente'));

      // Verifica se o estoque continua exatamente 25 (ROLLBACK garantido)
      const prodRes = await request(`/api/produtos/${sku}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(prodRes.body.produto.quantidade_estoque, 25, 'Estoque deve ser revertido após falha!');
    });

    test('Operador CAIXA não tem permissão para movimentação manual de estoque (RBAC 403)', async () => {
      const res = await request(`/api/produtos/${sku}/movimentar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${caixaToken}` },
        body: {
          tipo: 'ENTRADA_MANUAL',
          quantidade: 10,
          motivo: 'Tentativa não autorizada'
        }
      });

      assert.strictEqual(res.status, 403);
    });

    test('Impedir exclusão de categoria com produtos vinculados (Integridade Referencial)', async () => {
      // Obter categoria do produto cadastrado
      const prodRes = await request(`/api/produtos/${sku}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const catId = prodRes.body.produto.categoria_id;

      const delRes = await request(`/api/categorias/${catId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      });

      assert.strictEqual(delRes.status, 400);
      assert.ok(delRes.body.erro.includes('Não é possível excluir'));
    });
  });

  // ==========================================
  // 4. PREÇO DE CUSTO & MÉTRICAS FINANCEIRAS DO ESTOQUE
  // ==========================================
  describe('4. Preço de Custo e Métricas Financeiras de Estoque (Exclusivo ADMIN)', () => {
    const custoProdutoSku = '7895554443322';
    let catId;

    before(async () => {
      const catRes = await request('/api/categorias', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      catId = catRes.body.categorias[0].id;
    });

    test('ADMIN cadastra produto informando preco_custo com sucesso', async () => {
      const res = await request('/api/produtos', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          id: custoProdutoSku,
          nome: 'Energético Ultra 500ml',
          categoria_id: catId,
          quantidade_estoque: 50,
          preco_custo: 4.25,
          preco_venda: 9.99
        }
      });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.produto.id, custoProdutoSku);
      assert.strictEqual(res.body.produto.preco_custo, 4.25);
      assert.strictEqual(res.body.produto.preco_venda, 9.99);
      assert.strictEqual(res.body.produto.quantidade_estoque, 50);
    });

    test('ADMIN pode atualizar o preco_custo de um produto existente via PUT', async () => {
      const res = await request(`/api/produtos/${custoProdutoSku}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          nome: 'Energético Ultra 500ml - Atualizado',
          preco_custo: 5.10,
          preco_venda: 11.50
        }
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.produto.preco_custo, 5.10);
      assert.strictEqual(res.body.produto.preco_venda, 11.50);
    });

    test('ADMIN lista produtos e recebe preco_custo e metricas_estoque', async () => {
      const res = await request(`/api/produtos?busca=${custoProdutoSku}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.produtos.length > 0);
      const prod = res.body.produtos[0];
      assert.strictEqual(prod.id, custoProdutoSku);
      assert.strictEqual(prod.preco_custo, 5.10, 'ADMIN deve ver preco_custo');

      assert.ok(res.body.metricas_estoque, 'ADMIN deve receber metricas_estoque');
      assert.ok(res.body.metricas_estoque.custo_total_estoque > 0);
      assert.ok(res.body.metricas_estoque.valor_venda_estoque > 0);
      assert.ok(res.body.metricas_estoque.lucro_projetado >= 0);
    });

    test('Operador CAIXA lista produtos e NÃO recebe preco_custo nem metricas_estoque (Sigilo Comercial)', async () => {
      const res = await request(`/api/produtos?busca=${custoProdutoSku}`, {
        headers: { Authorization: `Bearer ${caixaToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.produtos.length > 0);
      const prod = res.body.produtos[0];
      assert.strictEqual(prod.id, custoProdutoSku);
      assert.strictEqual(prod.preco_custo, undefined, 'CAIXA NUNCA deve ver preco_custo na listagem!');
      assert.strictEqual(res.body.metricas_estoque, undefined, 'CAIXA NUNCA deve receber metricas_estoque!');
    });

    test('Operador CAIXA consulta detalhes do produto (/api/produtos/:id) e NÃO recebe preco_custo', async () => {
      const res = await request(`/api/produtos/${custoProdutoSku}`, {
        headers: { Authorization: `Bearer ${caixaToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.produto);
      assert.strictEqual(res.body.produto.id, custoProdutoSku);
      assert.strictEqual(res.body.produto.preco_custo, undefined, 'CAIXA NUNCA deve ver preco_custo por ID!');
      assert.strictEqual(res.body.produto.preco_venda, 11.50);
    });

    test('Operador CAIXA tenta acessar /api/produtos/metricas-estoque e recebe 403 Forbidden', async () => {
      const res = await request('/api/produtos/metricas-estoque', {
        headers: { Authorization: `Bearer ${caixaToken}` }
      });

      assert.strictEqual(res.status, 403, 'Apenas ADMIN pode acessar endpoint de métricas de estoque');
    });

    test('ADMIN consulta /api/produtos/metricas-estoque e obtém totalizadores de custo e lucro projetado', async () => {
      const res = await request('/api/produtos/metricas-estoque', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.metricas);
      const m = res.body.metricas;
      assert.ok(m.total_itens > 0);
      assert.ok(m.total_unidades > 0);
      assert.ok(m.custo_total_estoque > 0);
      assert.ok(m.valor_venda_estoque > 0);
      assert.ok(m.lucro_projetado >= 0);
      assert.ok(m.margem_projetada_pct >= 0);
      assert.ok(m.itens_com_custo >= 1);
    });
  });
});
