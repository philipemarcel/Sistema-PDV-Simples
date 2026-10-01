const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

// We can import ES modules dynamically or test using ESM
async function runTest() {
  const { getDatabase, closeDatabase } = await import('../src/config/database.js');
  const { SaleService } = await import('../src/services/saleService.js');
  const { ReportService } = await import('../src/services/reportService.js');
  const { ProductService } = await import('../src/services/productService.js');
  const { CategoryService } = await import('../src/services/categoryService.js');
  const { seedUsers } = await import('../src/db/seed.js');

  const testDbPath = path.join(__dirname, 'test_acrescimo.db');
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

  const db = getDatabase(testDbPath);
  seedUsers(db);

  const catService = new CategoryService(db);
  const cat = catService.createCategory({ nome: 'Roupas', descricao: 'Vestuário' });

  const prodService = new ProductService(db);
  const p1 = prodService.createProduct({
    id: 'VESTIDO-01',
    nome: 'Vestido Floral',
    categoria_id: cat.id,
    quantidade_estoque: 100,
    preco_custo: 50.00,
    preco_venda: 100.00,
    usuario_id: 1
  });

  const saleService = new SaleService(db);
  const reportService = new ReportService(db);

  console.log('[TEST 1] Venda no Cartão de Crédito com taxa repassada de R$ 10,00...');
  const vCartao = saleService.createSale({
    usuario_id: 1,
    itens: [{ produto_id: 'VESTIDO-01', quantidade: 1, desconto: 0 }],
    forma_pagamento: 'CARTAO_CREDITO',
    parcelas: 3,
    acrescimo: 10.00,
    acrescimo_cartao: 10.00,
    acrescimo_loja: 0
  });

  assert.strictEqual(vCartao.total_bruto, 100);
  assert.strictEqual(vCartao.total_desconto, 0);
  assert.strictEqual(vCartao.total_acrescimo, 10);
  assert.strictEqual(vCartao.acrescimo_cartao, 10);
  assert.strictEqual(vCartao.acrescimo_loja, 0);
  assert.strictEqual(vCartao.liquido_loja, 100, 'Líquido da loja deve ser 100 (taxa cartão não entra no líquido!)');
  assert.strictEqual(vCartao.total_liquido, 110, 'Total pago pelo cliente deve ser 110');
  console.log('✔ Teste 1 passou!');

  console.log('[TEST 2] Venda no Crediário com acréscimo próprio da loja de R$ 15,00...');
  // Cria cliente primeiro
  db.prepare(`INSERT INTO clientes (nome, cpf) VALUES ('Maria Cliente', '12345678901')`).run();
  const clienteRow = db.prepare(`SELECT id FROM clientes WHERE cpf = '12345678901'`).get();

  const vCrediario = saleService.createSale({
    usuario_id: 1,
    cliente_id: clienteRow.id,
    itens: [{ produto_id: 'VESTIDO-01', quantidade: 1, desconto: 0 }],
    forma_pagamento: 'CREDITO_LOJA',
    parcelas: 3,
    acrescimo: 15.00,
    acrescimo_cartao: 0,
    acrescimo_loja: 15.00
  });

  assert.strictEqual(vCrediario.total_bruto, 100);
  assert.strictEqual(vCrediario.total_desconto, 0);
  assert.strictEqual(vCrediario.total_acrescimo, 15);
  assert.strictEqual(vCrediario.acrescimo_cartao, 0);
  assert.strictEqual(vCrediario.acrescimo_loja, 15);
  assert.strictEqual(vCrediario.liquido_loja, 115, 'Líquido da loja deve ser 115 (acréscimo crediário ENTRA no líquido da loja!)');
  assert.strictEqual(vCrediario.total_liquido, 115);
  console.log('✔ Teste 2 passou!');

  console.log('[TEST 3] Verificação das Métricas Contábeis nos Relatórios...');
  const report = reportService.getSalesReport({ periodo: 'hoje' });

  // Total bruto = 100 + 100 = 200
  // Total desconto = 0
  // Acrescimo loja = 15
  // Acrescimo cartao = 10
  // Faturamento Líquido Real = (200 - 0) + 15 = 215.00 (Excluído cartão!)
  // Total transacionado / arrecadado = 215 + 10 = 225.00
  assert.strictEqual(report.metricas.total_bruto, 200);
  assert.strictEqual(report.metricas.total_desconto, 0);
  assert.strictEqual(report.metricas.total_acrescimo, 25);
  assert.strictEqual(report.metricas.total_acrescimo_loja, 15);
  assert.strictEqual(report.metricas.total_acrescimo_cartao, 10);
  assert.strictEqual(report.metricas.total_liquido_real, 215, 'Faturamento líquido real deve ser 215.00 (excluindo os 10 de cartão!)');
  assert.strictEqual(report.metricas.total_transacionado, 225, 'Total transacionado deve ser 225.00');

  // CMV e Lucro
  // CMV = 2 vestidos x 50 = 100.00
  // Lucro total da loja = 215 - 100 = 115.00
  assert.strictEqual(report.detalhamento_custo_venda.receita_total, 215);
  assert.strictEqual(report.detalhamento_custo_venda.custo_total_cmv, 100);
  assert.strictEqual(report.detalhamento_custo_venda.lucro_total, 115, 'Lucro da loja deve ser 115 (não inflado por taxas de cartão)');
  assert.strictEqual(report.detalhamento_total_bruto.total_liquido, 215);

  console.log('✔ Teste 3 passou!');

  console.log('[TEST 4] Verificação de getSaleById...');
  const saleCartaoDb = saleService.getSaleById(vCartao.id);
  assert.strictEqual(saleCartaoDb.acrescimo_cartao, 10);
  assert.strictEqual(saleCartaoDb.acrescimo_loja, 0);
  assert.strictEqual(saleCartaoDb.liquido_loja, 100);

  const saleCredDb = saleService.getSaleById(vCrediario.id);
  assert.strictEqual(saleCredDb.acrescimo_cartao, 0);
  assert.strictEqual(saleCredDb.acrescimo_loja, 15);
  assert.strictEqual(saleCredDb.liquido_loja, 115);
  console.log('✔ Teste 4 passou!');

  closeDatabase(db);
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  console.log('\nTODOS OS TESTES DE SEPARAÇÃO CONTÁBIL PASSARAM COM 100% DE SUCESSO!');
}

runTest().catch(err => {
  console.error('FALHA NO TESTE:', err);
  process.exit(1);
});
