import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getDatabase, closeDatabase, openDatabaseFile } from '../src/config/database.js';
import { seedUsers } from '../src/db/seed.js';
import { ProductService } from '../src/services/productService.js';
import { ClientService } from '../src/services/clientService.js';
import { SaleService } from '../src/services/saleService.js';
import { ReportService } from '../src/services/reportService.js';
import { SystemManagerService } from '../src/services/systemManagerService.js';
import { normalizeSearchText, ensureSqliteNormText } from '../src/utils/search.js';

afterEach(() => {
  closeDatabase();
});

function setupTempDb() {
  const db = getDatabase(':memory:');
  seedUsers(db);
  return {
    db,
    products: new ProductService(db),
    clients: new ClientService(db),
    sales: new SaleService(db),
    reports: new ReportService(db),
    manager: new SystemManagerService(db)
  };
}

test('normalizeSearchText e ensureSqliteNormText normalizam acentos, caixa e espaçamento', () => {
  assert.equal(normalizeSearchText('  MáScArA Facial  '), 'mascara facial');
  assert.equal(normalizeSearchText('Pão Francês Çãõ'), 'pao frances cao');
  assert.equal(normalizeSearchText(null), '');
  assert.equal(normalizeSearchText(undefined), '');
  assert.equal(normalizeSearchText(12345), '12345');

  const db = getDatabase(':memory:');
  ensureSqliteNormText(db);
  ensureSqliteNormText(db); // idempotente
  const row = db.prepare("SELECT NORM_TEXT('Água Mineral Com Gás') AS norm").get();
  assert.equal(row.norm, 'agua mineral com gas');
});

test('openDatabaseFile também registra NORM_TEXT ao inspecionar arquivo SQLite', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdv-norm-file-'));
  const filePath = path.join(dir, 'backup-check.db');
  try {
    const writable = getDatabase(filePath);
    seedUsers(writable);
    closeDatabase();

    const inspected = openDatabaseFile(filePath);
    try {
      const row = inspected.prepare("SELECT NORM_TEXT('Atenção') AS norm").get();
      assert.equal(row.norm, 'atencao');
    } finally {
      inspected.close();
    }
  } finally {
    closeDatabase();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ProductService busca bidirecional sem/com acentos, múltiplos termos e ordem mais recente primeiro', () => {
  const { db, products } = setupTempDb();
  const catId = db.prepare("INSERT INTO categorias (nome) VALUES ('Estética & Padaria')").run().lastInsertRowid;

  products.createProduct({
    id: '23423',
    nome: 'máscara',
    categoria_id: catId,
    quantidade_estoque: 4,
    preco_venda: 34,
    preco_custo: 15,
    usuario_id: 1
  });
  products.createProduct({
    id: 'PAOFRAN01',
    nome: 'Pão Francês Especial',
    categoria_id: catId,
    quantidade_estoque: 20,
    preco_venda: 10,
    preco_custo: 2,
    usuario_id: 1
  });
  products.createProduct({
    id: 'PAOCAS02',
    nome: 'Pao Caseiro Tradicional',
    categoria_id: catId,
    quantidade_estoque: 15,
    preco_venda: 12,
    preco_custo: 3,
    usuario_id: 1
  });

  // Busca parcial e sem acento para item acentuado
  for (const query of ['m', 'mas', 'mascara', 'MÁSCARA', '23423']) {
    const res = products.listProducts({ busca: query, ativo: 1 });
    assert.ok(res.produtos.some(p => p.id === '23423'), `Deveria encontrar mascara com query "${query}"`);
  }

  // Busca sem acento encontra com e sem acento
  const semAcento = products.listProducts({ busca: 'pao', ativo: 1 });
  assert.ok(semAcento.produtos.some(p => p.id === 'PAOFRAN01'));
  assert.ok(semAcento.produtos.some(p => p.id === 'PAOCAS02'));

  // Busca com acento encontra item salvo sem acento e com multi-tokens
  const comAcentoParaSemAcento = products.listProducts({ busca: 'pão caseiro', ativo: 1 });
  assert.ok(comAcentoParaSemAcento.produtos.some(p => p.id === 'PAOCAS02'));

  const multiToken = products.listProducts({ busca: 'pao fran', ativo: 1 });
  assert.deepEqual(multiToken.produtos.map(p => p.id), ['PAOFRAN01']);

  // Mais recente primeiro quando não há filtro de validade
  const all = products.listProducts({ ativo: 1 });
  assert.equal(all.produtos[0].id, 'PAOCAS02');
});

test('ClientService busca por nome/apelido com e sem acento, CPF/telefone e ordem decrescente', () => {
  const { clients } = setupTempDb();
  const c1 = clients.createClient({
    nome: 'João Conceição da Silva',
    apelido: 'Jão',
    cpf: '123.456.789-01',
    telefone: '(11) 98765-4321'
  });
  const c2 = clients.createClient({
    nome: 'Jose Antonio Pereira',
    apelido: 'Ze',
    cpf: '987.654.321-00',
    telefone: '(11) 91234-5678'
  });

  // listClients sem acento -> encontra João e apelido Jão
  assert.ok(clients.listClients({ busca: 'joao conceicao', ativo: 1 }).clientes.some(c => c.id === c1.id));
  assert.ok(clients.listClients({ busca: 'jao', ativo: 1 }).clientes.some(c => c.id === c1.id));

  // listClients com acento -> encontra Jose Antonio salvo sem acento
  assert.ok(clients.listClients({ busca: 'José Antônio', ativo: 1 }).clientes.some(c => c.id === c2.id));

  // searchClients rápido para checkout
  assert.ok(clients.searchClients('conceicao').some(c => c.id === c1.id));
  assert.ok(clients.searchClients('José').some(c => c.id === c2.id));
  assert.ok(clients.searchClients('98765').some(c => c.id === c1.id));
  assert.ok(clients.searchClients('987654').some(c => c.id === c2.id));

  // Mais recente primeiro em listClients
  const ordered = clients.listClients({ ativo: 1 }).clientes;
  assert.equal(ordered[0].id, c2.id);
});

test('ReportService e SystemManagerService aplicam busca sem acentos e janelas inclusivas de período', () => {
  const { db, products, reports, manager } = setupTempDb();
  const catId = db.prepare("INSERT INTO categorias (nome) VALUES ('Laticínios Especiais')").run().lastInsertRowid;
  products.createProduct({
    id: 'IOD01',
    nome: 'Iogurte Açucarado',
    categoria_id: catId,
    quantidade_estoque: 10,
    preco_venda: 8,
    preco_custo: 4,
    usuario_id: 1
  });
  products.moveStock({ produto_id: 'IOD01', tipo: 'ENTRADA_MANUAL', quantidade: 5, motivo: 'Reposição de geladeira', usuario_id: 1 });

  const byProduct = reports.getStockMovementsReport({ periodo: 'todos', busca: 'acucarado' });
  assert.ok(byProduct.movimentacoes.length >= 2);
  const byCategory = reports.getStockMovementsReport({ periodo: 'todos', busca: 'laticinios' });
  assert.ok(byCategory.movimentacoes.length >= 2);
  const byReason = reports.getStockMovementsReport({ periodo: 'todos', busca: 'reposicao' });
  assert.equal(byReason.movimentacoes.length, 1);

  manager.logEvent({
    nivel: 'INFO',
    modulo: 'VENDAS',
    acao: 'VALIDACAO_CREDITO',
    mensagem: 'Operação concluída com número de autorização para João',
    usuarioId: 1
  });
  const logsOperacaoFound = manager.getSystemLogs({ busca: 'operacao concluida', tipo: 'TODOS' });
  assert.ok(logsOperacaoFound.logs.some(l => l.acao === 'VALIDACAO_CREDITO'));
  const logsDetailFound = manager.getSystemLogs({ busca: 'autorizacao', tipo: 'TODOS' });
  assert.ok(logsDetailFound.logs.some(l => l.acao === 'VALIDACAO_CREDITO'));
  const logsUserFound = manager.getSystemLogs({ busca: 'joao', tipo: 'TODOS' });
  assert.ok(logsUserFound.logs.some(l => l.acao === 'VALIDACAO_CREDITO'));

  // Janela semanal (-6 days inclusivo = 7 dias contando hoje) e mensal (-29 days inclusivo = 30 dias contando hoje)
  const formatLocalSqlite = (daysAgo) => {
    const row = db.prepare(`SELECT datetime('now', ?, 'localtime') AS dt`).get(`${daysAgo} days`);
    // Salva em UTC equivalente ao deslocamento local de hoje
    return db.prepare(`SELECT datetime(?, 'utc') AS utc_dt`).get(row.dt).utc_dt;
  };
  const insSale = db.prepare(`INSERT INTO vendas (usuario_id, total_bruto, total_desconto, total_liquido, forma_pagamento, parcelas, status, criado_em) VALUES (1, 10, 0, 10, 'PIX', 1, 'CONCLUIDA', ?)`);
  insSale.run(formatLocalSqlite(0));
  insSale.run(formatLocalSqlite(-6));
  insSale.run(formatLocalSqlite(-7));
  insSale.run(formatLocalSqlite(-29));
  insSale.run(formatLocalSqlite(-30));

  const semanal = reports.getSalesReport({ periodo: 'semanal' });
  assert.equal(semanal.metricas.quantidade_vendas, 2, 'Semanal deve incluir hoje e -6 dias (excluindo -7 dias)');

  const mensal = reports.getSalesReport({ periodo: 'mensal' });
  assert.equal(mensal.metricas.quantidade_vendas, 4, 'Mensal deve incluir até -29 dias (excluindo -30 dias)');
});

test('SaleService exige cliente vinculado em toda venda parcelada ou a prazo quando exigir_cliente_parcelado=true', () => {
  const { db, products, clients, sales } = setupTempDb();
  const catId = db.prepare("INSERT INTO categorias (nome) VALUES ('Geral')").run().lastInsertRowid;
  products.createProduct({ id: 'P1', nome: 'Produto 1', categoria_id: catId, quantidade_estoque: 50, preco_venda: 20, preco_custo: 10, usuario_id: 1 });
  products.createProduct({ id: 'P2', nome: 'Produto 2', categoria_id: catId, quantidade_estoque: 50, preco_venda: 30, preco_custo: 15, usuario_id: 1 });
  const cliente = clients.createClient({ nome: 'Maria Parcelamento' });

  // Bloqueios sem cliente_id
  assert.throws(
    () => sales.createSale({ usuario_id: 1, exigir_cliente_parcelado: true, itens: [{ produto_id: 'P1', quantidade: 1 }], forma_pagamento: 'CARTAO_CREDITO', parcelas: 2 }),
    /cliente vinculado/i
  );
  assert.throws(
    () => sales.createSale({ usuario_id: 1, exigir_cliente_parcelado: true, itens: [{ produto_id: 'P1', quantidade: 1 }], forma_pagamento: 'CARTAO_CREDITO', parcelas: 1, a_prazo: true }),
    /cliente vinculado/i
  );
  assert.throws(
    () => sales.createSale({ usuario_id: 1, exigir_cliente_parcelado: true, itens: [{ produto_id: 'P1', quantidade: 1 }], forma_pagamento: 'PIX', parcelas: 2 }),
    /cliente vinculado/i
  );
  assert.throws(
    () => sales.createSale({ usuario_id: 1, exigir_cliente_parcelado: true, itens: [{ produto_id: 'P1', quantidade: 1 }], forma_pagamento: 'PIX', parcelas: 1, a_prazo: true }),
    /cliente vinculado/i
  );
  assert.throws(
    () => sales.createSale({ usuario_id: 1, exigir_cliente_parcelado: true, itens: [{ produto_id: 'P1', quantidade: 1 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 1 }),
    /cliente vinculado/i
  );
  assert.throws(
    () => sales.createSale({
      usuario_id: 1,
      exigir_cliente_parcelado: true,
      itens: [{ produto_id: 'P1', quantidade: 1 }],
      forma_pagamento: 'MULTIPLO',
      pagamentos: [{ forma_pagamento: 'DINHEIRO', valor: 10 }, { forma_pagamento: 'CARTAO_CREDITO', valor: 10, parcelas: 2 }]
    }),
    /cliente vinculado/i
  );

  // Vendas à vista sem cliente continuam permitidas normalmente
  const cartaoAvista = sales.createSale({ usuario_id: 1, exigir_cliente_parcelado: true, itens: [{ produto_id: 'P1', quantidade: 1 }], forma_pagamento: 'CARTAO_CREDITO', parcelas: 1, a_prazo: false });
  assert.equal(cartaoAvista.parcelas, 1);

  const multiploAvista = sales.createSale({
    usuario_id: 1,
    exigir_cliente_parcelado: true,
    itens: [{ produto_id: 'P1', quantidade: 1 }],
    forma_pagamento: 'MULTIPLO',
    pagamentos: [{ forma_pagamento: 'DINHEIRO', valor: 10 }, { forma_pagamento: 'CARTAO_CREDITO', valor: 10, parcelas: 1 }]
  });
  assert.equal(multiploAvista.total_liquido, 20);

  // Vendas parceladas COM cliente_id funcionam normalmente
  const cartao2x = sales.createSale({
    usuario_id: 1,
    exigir_cliente_parcelado: true,
    cliente_id: cliente.id,
    itens: [{ produto_id: 'P1', quantidade: 1, desconto: 1.5 }, { produto_id: 'P2', quantidade: 1, desconto: 2 }],
    forma_pagamento: 'CARTAO_CREDITO',
    parcelas: 2
  });
  assert.equal(cartao2x.cliente_id, cliente.id);
  assert.equal(cartao2x.total_desconto, 3.5);
  assert.equal(cartao2x.total_liquido, 46.5);
});
