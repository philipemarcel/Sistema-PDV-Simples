import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { getDatabase } from '../src/config/database.js';
import { ProductService } from '../src/services/productService.js';

describe('Visão Geral do Estoque e Panorama por Categorias', () => {
  let db;
  let productService;
  let cat1Id;
  let cat2Id;
  let prod1Id;
  let prod2Id;
  let prod3Id;

  before(() => {
    db = getDatabase();
    productService = new ProductService(db);

    const time = Date.now();
    // 1. Cria duas categorias para teste
    const ins1 = db.prepare('INSERT INTO categorias (nome, ativo) VALUES (?, 1)').run(`Cat Alpha ${time}`);
    cat1Id = ins1.lastInsertRowid;
    const ins2 = db.prepare('INSERT INTO categorias (nome, ativo) VALUES (?, 1)').run(`Cat Beta ${time}`);
    cat2Id = ins2.lastInsertRowid;

    // 2. Cria produtos sob estas categorias com quantidades variadas
    prod1Id = `TEST_VG_1_${time}`;
    productService.createProduct({
      id: prod1Id,
      nome: `Produto Alpha 1 ${time}`,
      categoria_id: cat1Id,
      quantidade_estoque: 15,
      preco_custo: 10,
      preco_venda: 20,
      usuario_id: 1
    });

    prod2Id = `TEST_VG_2_${time}`;
    productService.createProduct({
      id: prod2Id,
      nome: `Produto Alpha 2 ${time}`,
      categoria_id: cat1Id,
      quantidade_estoque: 3, // Estoque baixo
      preco_custo: 5,
      preco_venda: 12,
      usuario_id: 1
    });

    prod3Id = `TEST_VG_3_${time}`;
    productService.createProduct({
      id: prod3Id,
      nome: `Produto Beta 1 ${time}`,
      categoria_id: cat2Id,
      quantidade_estoque: 0, // Esgotado
      preco_custo: 8,
      preco_venda: 16,
      usuario_id: 1
    });
  });

  after(() => {
    // Limpeza de testes
    if (prod1Id) db.prepare('DELETE FROM movimentacoes_estoque WHERE produto_id = ?').run(prod1Id);
    if (prod2Id) db.prepare('DELETE FROM movimentacoes_estoque WHERE produto_id = ?').run(prod2Id);
    if (prod3Id) db.prepare('DELETE FROM movimentacoes_estoque WHERE produto_id = ?').run(prod3Id);
    if (prod1Id) db.prepare('DELETE FROM produtos WHERE id = ?').run(prod1Id);
    if (prod2Id) db.prepare('DELETE FROM produtos WHERE id = ?').run(prod2Id);
    if (prod3Id) db.prepare('DELETE FROM produtos WHERE id = ?').run(prod3Id);
    if (cat1Id) db.prepare('DELETE FROM categorias WHERE id = ?').run(cat1Id);
    if (cat2Id) db.prepare('DELETE FROM categorias WHERE id = ?').run(cat2Id);
  });

  it('deve retornar a estrutura completa de totais, categorias e produtos', () => {
    const overview = productService.getStockOverview();

    assert.ok(overview, 'O resultado do overview não deve ser nulo');
    assert.ok(overview.totais, 'Deve conter o objeto de totais');
    assert.ok(Array.isArray(overview.categorias), 'Deve conter a lista de categorias');
    assert.ok(Array.isArray(overview.produtos), 'Deve conter a lista de produtos');

    assert.ok(typeof overview.totais.total_unidades === 'number');
    assert.ok(typeof overview.totais.total_produtos === 'number');
  });

  it('deve calcular corretamente a quantidade de unidades físicas por categoria', () => {
    const overview = productService.getStockOverview();
    const catAlpha = overview.categorias.find(c => Number(c.categoria_id) === Number(cat1Id));

    assert.ok(catAlpha, 'Categoria Alpha deve estar presente no panorama');
    assert.strictEqual(catAlpha.total_produtos, 2, 'Cat Alpha deve ter 2 produtos cadastrados');
    assert.strictEqual(catAlpha.total_unidades, 18, 'Cat Alpha deve somar 18 unidades físicas (15 + 3)');

    const catBeta = overview.categorias.find(c => Number(c.categoria_id) === Number(cat2Id));
    assert.ok(catBeta, 'Categoria Beta deve estar presente no panorama');
    assert.strictEqual(catBeta.total_produtos, 1, 'Cat Beta deve ter 1 produto');
    assert.strictEqual(catBeta.total_unidades, 0, 'Cat Beta tem 0 unidades em estoque');
  });

  it('deve contabilizar alertas de estoque esgotado e estoque baixo nos totais', () => {
    const overview = productService.getStockOverview();

    assert.ok(overview.totais.total_esgotados >= 1, 'Deve contar ao menos 1 produto esgotado');
    assert.ok(overview.totais.total_estoque_baixo >= 1, 'Deve contar ao menos 1 produto em estoque baixo');
  });

  it('deve manter o alias getStockMetrics() compatível com getInventoryMetrics()', () => {
    assert.strictEqual(typeof productService.getStockMetrics, 'function');
    const metrics = productService.getStockMetrics();
    assert.ok(metrics);
    assert.ok(metrics.total_itens >= 0);
  });
});
