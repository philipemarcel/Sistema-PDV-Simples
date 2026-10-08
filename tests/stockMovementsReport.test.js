import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { getDatabase } from '../src/config/database.js';
import { ReportService } from '../src/services/reportService.js';
import { ProductService } from '../src/services/productService.js';
import { SaleService } from '../src/services/saleService.js';

describe('Relatório de Movimentações de Estoque (Entradas & Saídas)', () => {
  let db;
  let reportService;
  let productService;
  let saleService;
  let testProductId;
  let testSaleId;
  let testAdminUser;

  before(async () => {
    db = getDatabase();
    reportService = new ReportService(db);
    productService = new ProductService(db);
    saleService = new SaleService(db);

    testAdminUser = db.prepare("SELECT * FROM usuarios WHERE cargo = 'ADMIN' LIMIT 1").get();
    if (!testAdminUser) {
      testAdminUser = { id: 1, nome: 'Administrador Teste', cargo: 'ADMIN' };
    }

    let testCat = db.prepare('SELECT id FROM categorias LIMIT 1').get();
    if (!testCat) {
      const insCat = db.prepare('INSERT INTO categorias (nome) VALUES (?)').run('Categoria Teste Mov');
      testCat = { id: insCat.lastInsertRowid };
    }

    // Cria um produto de teste para validar movimentações
    const timestamp = Date.now();
    const testProd = productService.createProduct({
      id: `TEST_MOV_${timestamp}`,
      nome: `Produto Teste Movimentação ${timestamp}`,
      categoria_id: testCat.id,
      preco_custo: 10.0,
      preco_venda: 25.0,
      quantidade_estoque: 20, // Entrada manual inicial
      usuario_id: testAdminUser.id
    });
    testProductId = testProd.id;

    // Realiza uma saída manual (baixa de perda)
    productService.moveStock({
      produto_id: testProductId,
      tipo: 'SAIDA_MANUAL',
      quantidade: 3,
      motivo: 'Avaria no transporte / teste',
      usuario_id: testAdminUser.id
    });

    // Realiza uma entrada manual (reposição)
    productService.moveStock({
      produto_id: testProductId,
      tipo: 'ENTRADA_MANUAL',
      quantidade: 5,
      motivo: 'Reposição de lote fornecedor',
      usuario_id: testAdminUser.id
    });

    // Realiza uma saída por venda no PDV
    const saleResult = saleService.createSale({
      usuario_id: testAdminUser.id,
      itens: [
        {
          produto_id: testProductId,
          quantidade: 4,
          preco_unitario: 25.0,
          desconto_aplicado: 0
        }
      ],
      forma_pagamento: 'PIX',
      desconto_geral: 0,
      cliente_id: null
    });
    testSaleId = saleResult.venda_id;
  });

  after(() => {
    // Limpeza opcional do produto de teste
    try {
      if (testProductId) {
        db.prepare('DELETE FROM itens_venda WHERE produto_id = ?').run(testProductId);
        db.prepare('DELETE FROM movimentacoes_estoque WHERE produto_id = ?').run(testProductId);
        if (testSaleId) {
          db.prepare('DELETE FROM venda_pagamentos WHERE venda_id = ?').run(testSaleId);
          db.prepare('DELETE FROM vendas WHERE id = ?').run(testSaleId);
        }
        db.prepare('DELETE FROM produtos WHERE id = ?').run(testProductId);
      }
    } catch (e) {
      // Ignora erro de limpeza
    }
  });

  it('1. Deve listar todas as movimentações de estoque com KPIs consolidados', () => {
    const report = reportService.getStockMovementsReport({ periodo: 'todos' });

    assert.ok(report, 'Relatório retornado');
    assert.ok(report.kpis, 'Possui KPIs');
    assert.ok(report.kpis.total_movimentacoes > 0, 'Possui movimentações');
    assert.ok(report.kpis.total_itens_entrada >= 25, 'Total de entradas computado');
    assert.ok(report.kpis.total_itens_saida >= 7, 'Total de saídas computado (3 manual + 4 venda)');
    assert.ok(Array.isArray(report.movimentacoes), 'Lista de movimentações é um array');
    assert.ok(report.movimentacoes.length > 0, 'Itens retornados');
  });

  it('2. Deve filtrar corretamente apenas ENTRADAS de estoque', () => {
    const report = reportService.getStockMovementsReport({ periodo: 'todos', tipo: 'ENTRADA' });

    assert.ok(report.movimentacoes.length > 0, 'Retornou entradas');
    for (const m of report.movimentacoes) {
      assert.strictEqual(m.fluxo, 'ENTRADA', 'Fluxo deve ser ENTRADA');
      assert.ok(['ENTRADA_MANUAL', 'ESTORNO'].includes(m.tipo), 'Tipo deve ser ENTRADA_MANUAL ou ESTORNO');
    }
  });

  it('3. Deve filtrar corretamente apenas SAÍDAS de estoque', () => {
    const report = reportService.getStockMovementsReport({ periodo: 'todos', tipo: 'SAIDA' });

    assert.ok(report.movimentacoes.length > 0, 'Retornou saídas');
    for (const m of report.movimentacoes) {
      assert.strictEqual(m.fluxo, 'SAIDA', 'Fluxo deve ser SAIDA');
      assert.ok(['SAIDA_MANUAL', 'VENDA'].includes(m.tipo), 'Tipo deve ser SAIDA_MANUAL ou VENDA');
    }
  });

  it('4. Deve filtrar especificamente por SAÍDA POR VENDA (PDV)', () => {
    const report = reportService.getStockMovementsReport({ periodo: 'todos', subtipo: 'VENDA' });

    assert.ok(report.movimentacoes.length > 0, 'Retornou saídas por venda');
    for (const m of report.movimentacoes) {
      assert.strictEqual(m.tipo, 'VENDA', 'Tipo deve ser estritamente VENDA');
      assert.strictEqual(m.origem_label, 'Venda no PDV');
    }
  });

  it('5. Deve filtrar especificamente por SAÍDA MANUAL (Ajuste / Baixa)', () => {
    const report = reportService.getStockMovementsReport({ periodo: 'todos', subtipo: 'SAIDA_MANUAL' });

    assert.ok(report.movimentacoes.length > 0, 'Retornou saídas manuais');
    for (const m of report.movimentacoes) {
      assert.strictEqual(m.tipo, 'SAIDA_MANUAL', 'Tipo deve ser SAIDA_MANUAL');
      assert.strictEqual(m.origem_label, 'Saída Manual / Baixa');
    }
  });

  it('6. Deve filtrar por busca textual (nome do produto ou código)', () => {
    const report = reportService.getStockMovementsReport({
      periodo: 'todos',
      busca: testProductId
    });

    assert.ok(report.movimentacoes.length >= 3, 'Encontrou movimentações do produto específico');
    for (const m of report.movimentacoes) {
      assert.strictEqual(m.produto_id, testProductId, 'ID do produto deve corresponder à busca');
    }
  });

  it('7. Deve carregar detalhes completos de uma movimentação com dados de Venda vinculada', () => {
    // Busca uma movimentação de venda criada
    const report = reportService.getStockMovementsReport({
      periodo: 'todos',
      subtipo: 'VENDA',
      busca: testProductId
    });

    assert.ok(report.movimentacoes.length > 0, 'Encontrou movimentação de venda');
    const targetMov = report.movimentacoes[0];

    const details = reportService.getStockMovementDetails(targetMov.id);
    assert.ok(details.movimentacao, 'Movimentação retornada');
    assert.strictEqual(details.movimentacao.id, targetMov.id);
    assert.strictEqual(details.movimentacao.produto_id, testProductId);
    assert.strictEqual(details.movimentacao.venda_id, testSaleId);

    assert.ok(details.venda, 'Venda associada carregada');
    assert.strictEqual(details.venda.id, testSaleId);
    assert.strictEqual(details.venda.forma_pagamento, 'PIX');
    assert.ok(Array.isArray(details.venda.itens), 'Itens da venda carregados');
    assert.strictEqual(details.venda.itens[0].produto_id, testProductId);
  });

  it('8. Deve exportar extrato de movimentações em CSV formatado com BOM UTF-8', () => {
    const csv = reportService.exportStockMovementsCsv({ periodo: 'todos', busca: testProductId });

    assert.ok(typeof csv === 'string', 'Retorna string CSV');
    assert.ok(csv.startsWith('\uFEFF'), 'Inicia com caractere BOM para compatibilidade com Excel');
    assert.ok(csv.includes('ID;Data_Hora;Fluxo;Tipo_Operacao;Produto_ID;'), 'Contém cabeçalho formatado');
    assert.ok(csv.includes(testProductId), 'Contém os registros do produto');
  });
});
