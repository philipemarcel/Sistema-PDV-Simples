import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { getDatabase, closeDatabase, openDatabaseFile } from '../src/config/database.js';
import { seedUsers } from '../src/db/seed.js';
import { SaleService } from '../src/services/saleService.js';
import { ProductService } from '../src/services/productService.js';
import { ClientService } from '../src/services/clientService.js';
import { CreditOrderService } from '../src/services/creditOrderService.js';
import { ReportService } from '../src/services/reportService.js';

function isoOffsetDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fixture() {
  const db = getDatabase(':memory:');
  seedUsers(db);
  const cat = db.prepare("INSERT INTO categorias(nome) VALUES('Moda')").run().lastInsertRowid;
  const products = new ProductService(db);
  products.createProduct({ id: 'P1', nome: 'Vestido', categoria_id: cat, quantidade_estoque: 50, preco_venda: 50, preco_custo: 20, usuario_id: 1 });
  products.createProduct({ id: 'P2', nome: 'Blusa', categoria_id: cat, quantidade_estoque: 50, preco_venda: 30, preco_custo: 12, usuario_id: 1 });
  const clients = new ClientService(db);
  const sales = new SaleService(db);
  const maria = clients.createClient({ nome: 'Maria Silva', telefone: '11988887777' });
  const joao = clients.createClient({ nome: 'João Souza', telefone: '11977776666' });
  return { db, clients, sales, maria, joao };
}

afterEach(closeDatabase);

test('agrupa parcelas distintas do mesmo cliente no mesmo vencimento preservando informações individuais', () => {
  const { db, clients, sales, maria, joao } = fixture();
  const due1 = isoOffsetDays(2);
  const due2 = isoOffsetDays(32);

  // Duas vendas distintas para Maria + uma venda para João no mesmo vencimento
  const v1 = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'P1', quantidade: 2 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 2 });
  const v2 = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'P2', quantidade: 2 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 2 });
  const v3 = sales.createSale({ usuario_id: 1, cliente_id: joao.id, itens: [{ produto_id: 'P2', quantidade: 1 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 1 });

  // Ajusta datas para garantir mesmo dia de vencimento
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE venda_id IN (?, ?) AND numero_parcela = 1').run(due1, v1.id, v2.id);
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE venda_id IN (?, ?) AND numero_parcela = 2').run(due2, v1.id, v2.id);
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE venda_id = ?').run(due1, v3.id);

  const grouped = clients.getClientParcelasGrouped(maria.id);
  assert.equal(grouped.length, 2);

  const g1 = grouped[0];
  assert.equal(g1.data_vencimento, due1);
  assert.equal(g1.agrupada, true);
  assert.equal(g1.quantidade_parcelas, 2);
  assert.equal(g1.valor, 80);
  assert.equal(g1.valor_original, 80);
  assert.equal(g1.valor_restante, 80);
  assert.deepEqual(g1.venda_ids.sort((a, b) => a - b), [v1.id, v2.id]);
  assert.equal(g1.parcelas.length, 2);
  assert.equal(g1.parcelas[0].valor, 50);
  assert.equal(g1.parcelas[1].valor, 30);

  // Lembretes de vencimento: Maria aparece como 1 item agrupado (R$ 80), João separado como 1 item (R$ 30)
  const lembretes = clients.getUpcomingDueParcelas({ dias: 7 });
  assert.equal(lembretes.length, 2);
  const lembMaria = lembretes.find(l => l.cliente_id === maria.id);
  const lembJoao = lembretes.find(l => l.cliente_id === joao.id);
  assert.ok(lembMaria && lembJoao);
  assert.equal(lembMaria.agrupada, true);
  assert.equal(lembMaria.quantidade_parcelas, 2);
  assert.equal(lembMaria.valor, 80);
  assert.equal(lembMaria.parcelas.length, 2);
  assert.equal(lembJoao.agrupada, false);
  assert.equal(lembJoao.valor, 30);
});

test('baixa agrupada (payParcelasBatch) quita todas as parcelas do mesmo vencimento atomicamente', () => {
  const { db, clients, sales, maria, joao } = fixture();
  const due1 = isoOffsetDays(1);

  const v1 = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'P1', quantidade: 1 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 1 });
  const v2 = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'P2', quantidade: 1 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 1 });
  const vJoao = sales.createSale({ usuario_id: 1, cliente_id: joao.id, itens: [{ produto_id: 'P2', quantidade: 1 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 1 });
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ?').run(due1);

  const grouped = clients.getClientParcelasGrouped(maria.id);
  assert.equal(grouped[0].parcela_ids.length, 2);

  // Rejeita lote misturando clientes diferentes
  const joaoParcela = db.prepare('SELECT id FROM parcelas_credito WHERE venda_id = ?').get(vJoao.id).id;
  assert.throws(() => clients.payParcelasBatch([...grouped[0].parcela_ids, joaoParcela], 1), /mesmo cliente/);

  const res = clients.payParcelasBatch(grouped[0].parcela_ids, 1, { forma_pagamento: 'PIX' });
  assert.equal(res.quantidade_parcelas, 2);
  assert.equal(res.valor_total, 80);
  assert.equal(res.saldo_devedor_restante, 0);
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 0);
  assert.equal(clients.getClientById(joao.id).saldo_devedor, 30);

  const recebimentos = clients.getClientCrediarioPagamentos(maria.id);
  assert.equal(recebimentos.length, 1);
  assert.equal(recebimentos[0].valor_total, 80);
  assert.equal(recebimentos[0].alocacoes.length, 2);
  assert.ok(recebimentos[0].alocacoes.every(a => a.quitou));
});

test('recebimento avulso parcial abate a primeira parcela e valor maior desconta em cascata nas parcelas seguintes', () => {
  const { db, clients, sales, maria } = fixture();
  const due1 = isoOffsetDays(1);
  const due2 = isoOffsetDays(31);
  const due3 = isoOffsetDays(61);

  // Venda 1: 3x de R$ 50 (R$ 150) | Venda 2: 2x de R$ 30 (R$ 60) -> Total R$ 210
  // due1: 50 + 30 = 80 | due2: 50 + 30 = 80 | due3: 50
  const v1 = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'P1', quantidade: 3 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 3 });
  const v2 = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'P2', quantidade: 2 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 2 });

  const pV1 = db.prepare('SELECT id FROM parcelas_credito WHERE venda_id = ? ORDER BY numero_parcela').all(v1.id).map(r => r.id);
  const pV2 = db.prepare('SELECT id FROM parcelas_credito WHERE venda_id = ? ORDER BY numero_parcela').all(v2.id).map(r => r.id);

  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE id IN (?, ?)').run(due1, pV1[0], pV2[0]);
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE id IN (?, ?)').run(due2, pV1[1], pV2[1]);
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE id = ?').run(due3, pV1[2]);

  assert.equal(clients.getClientById(maria.id).saldo_devedor, 210);

  // 1) Pagamento avulso parcial (R$ 20) -> abate R$ 20 da 1ª parcela (restam R$ 30 nela, grupo due1 fica R$ 60)
  const r1 = clients.receiveAvulsoPayment({ cliente_id: maria.id, valor: 20, usuario_id: 1, forma_pagamento: 'DINHEIRO', observacao: 'Adiantamento 1' });
  assert.equal(r1.parcelas_quitadas, 0);
  assert.equal(r1.parcelas_abatidas, 1);
  assert.equal(r1.saldo_devedor_depois, 190);
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 190);

  const gAfter1 = clients.getClientParcelasGrouped(maria.id);
  assert.equal(gAfter1[0].data_vencimento, due1);
  assert.equal(gAfter1[0].valor_original, 80);
  assert.equal(gAfter1[0].valor_pago, 20);
  assert.equal(gAfter1[0].valor_restante, 60);
  assert.equal(gAfter1[0].parcialmente_paga, true);

  // Lembrete também reflete o saldo restante R$ 60
  const lembAfter1 = clients.getUpcomingDueParcelas({ dias: 7 });
  assert.equal(lembAfter1.length, 1);
  assert.equal(lembAfter1[0].valor, 60);
  assert.equal(lembAfter1[0].valor_pago, 20);

  // 2) Pagamento avulso MAIOR (R$ 85,55) -> quita o restante de due1 (30 + 30 = 60) e desconta R$ 25,55 na 1ª parcela de due2!
  const r2 = clients.receiveAvulsoPayment({ cliente_id: maria.id, valor: 85.55, usuario_id: 1, forma_pagamento: 'PIX', observacao: 'Cascata' });
  assert.equal(r2.parcelas_quitadas, 2);
  assert.equal(r2.parcelas_abatidas, 1);
  assert.equal(r2.saldo_devedor_antes, 190);
  assert.equal(r2.saldo_devedor_depois, 104.45);
  assert.equal(r2.alocacoes.length, 3);
  assert.equal(r2.alocacoes[0].valor_aplicado, 30);
  assert.equal(r2.alocacoes[0].quitou, true);
  assert.equal(r2.alocacoes[1].valor_aplicado, 30);
  assert.equal(r2.alocacoes[1].quitou, true);
  assert.equal(r2.alocacoes[2].valor_aplicado, 25.55);
  assert.equal(r2.alocacoes[2].saldo_depois, 24.45);
  assert.equal(r2.alocacoes[2].quitou, false);

  assert.equal(clients.getClientById(maria.id).saldo_devedor, 104.45);
  assert.equal(clients.listClients().metricas.saldo_devedor_total, 104.45);
  assert.equal(clients.searchClients('Maria')[0].saldo_devedor, 104.45);

  // 3) Rejeita valor maior que saldo devedor restante e valor zero/negativo
  assert.throws(() => clients.receiveAvulsoPayment({ cliente_id: maria.id, valor: 104.46, usuario_id: 1 }), /excede o saldo devedor/);
  assert.throws(() => clients.receiveAvulsoPayment({ cliente_id: maria.id, valor: 0, usuario_id: 1 }), /maior que zero/);

  // 4) Quitação total do saldo restante (R$ 104,45)
  const r3 = clients.receiveAvulsoPayment({ cliente_id: maria.id, valor: 104.45, usuario_id: 1 });
  assert.equal(r3.saldo_devedor_depois, 0);
  assert.equal(r3.parcelas_quitadas, 3);
  assert.equal(r3.parcelas_abatidas, 0);
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 0);

  // 5) Não duplica faturamento nos relatórios financeiros
  const report = new ReportService(db).getSalesReport({ periodo: 'todos' });
  assert.equal(report.metricas.total_liquido_real, 210);

  // 6) Histórico de recebimentos registra todas as 3 operações
  const hist = clients.getClientCrediarioPagamentos(maria.id);
  assert.equal(hist.length, 3);
  assert.equal(hist[0].valor_total, 104.45);
  assert.equal(hist[1].valor_total, 85.55);
  assert.equal(hist[2].valor_total, 20);
});

test('edição de pedido (CreditOrderService) preserva valores abatidos parcialmente via avulso e bloqueia rascunho concorrente', () => {
  const { db, clients, sales, maria } = fixture();
  const editor = new CreditOrderService(db);

  // Venda de R$ 100 em 2x de R$ 50
  const sale = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'P1', quantidade: 2 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 2 });
  const draftBeforeAvulso = editor.prepareOrder(sale.id);

  // Recebe R$ 20 avulso (abate parcialmente a 1ª parcela)
  clients.receiveAvulsoPayment({ cliente_id: maria.id, valor: 20, usuario_id: 1 });

  // Rascunho aberto antes do recebimento avulso deve ser recusado por concorrência
  assert.throws(() => editor.updateOrder({
    venda_id: sale.id,
    usuario_id: 1,
    versao: draftBeforeAvulso.versao,
    motivo: 'Tentativa concorrente',
    itens: [{ produto_id: 'P1', quantidade: 2 }],
    pagamentos: [{ forma_pagamento: 'CREDITO_LOJA', valor: 100, parcelas: 2 }],
    primeiro_vencimento: '2099-01-31'
  }), /foram alterados/);

  // Novo preparo reconhece R$ 20 já recebidos e R$ 80 de saldo em aberto
  const prepared = editor.prepareOrder(sale.id);
  assert.equal(prepared.recebido, 20);
  assert.equal(prepared.saldo_aberto, 80);
  assert.equal(prepared.pagamentos_saldo[0].valor, 80);

  // Edição mantendo os itens e reescalonando o saldo de R$ 80 em 2x de R$ 40
  const updated = editor.updateOrder({
    venda_id: sale.id,
    usuario_id: 1,
    versao: prepared.versao,
    motivo: 'Renegociação após avulso',
    itens: [{ produto_id: 'P1', quantidade: 2 }],
    pagamentos: [{ forma_pagamento: 'CREDITO_LOJA', valor: 80, parcelas: 2 }],
    primeiro_vencimento: '2099-01-31'
  });
  assert.equal(updated.recebido, 20);
  assert.equal(updated.saldo_aberto, 80);
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 80);

  // Uma segunda edição posterior continua funcionando sem erro de integridade histórica
  const updated2 = editor.updateOrder({
    venda_id: sale.id,
    usuario_id: 1,
    versao: updated.versao,
    motivo: 'Quitação do saldo em PIX',
    itens: [{ produto_id: 'P1', quantidade: 2 }],
    pagamentos: [{ forma_pagamento: 'PIX', valor: 80 }],
    confirmar_recebimento: true
  });
  assert.equal(updated2.recebido, 100);
  assert.equal(updated2.saldo_aberto, 0);
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 0);
  assert.deepEqual(db.pragma('foreign_key_check'), []);
});

test('migração de banco legado sem coluna valor_pago preenche parcelas já pagas com integridade', () => {
  const legacyPath = path.join(process.env.PDV_TEST_ROOT, `legacy-crediario-${Date.now()}.db`);
  const legacy = new Database(legacyPath);
  legacy.exec(`
    CREATE TABLE usuarios (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, username TEXT NOT NULL UNIQUE, senha_hash TEXT NOT NULL, cargo TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE categorias (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL UNIQUE);
    CREATE TABLE produtos (id TEXT PRIMARY KEY, nome TEXT NOT NULL, categoria_id INTEGER NOT NULL, quantidade_estoque INTEGER NOT NULL DEFAULT 0, preco_venda REAL NOT NULL, ativo INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE clientes (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, apelido TEXT, cpf TEXT, telefone TEXT, endereco TEXT, ativo INTEGER NOT NULL DEFAULT 1, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP, atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE vendas (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario_id INTEGER, total_bruto REAL NOT NULL, total_desconto REAL NOT NULL DEFAULT 0, total_liquido REAL NOT NULL, forma_pagamento TEXT NOT NULL, parcelas INTEGER NOT NULL DEFAULT 1, cliente_id INTEGER, status TEXT NOT NULL DEFAULT 'CONCLUIDA', criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE itens_venda (id INTEGER PRIMARY KEY AUTOINCREMENT, venda_id INTEGER NOT NULL, produto_id TEXT NOT NULL, quantidade INTEGER NOT NULL, preco_unitario REAL NOT NULL, desconto_aplicado REAL NOT NULL DEFAULT 0, subtotal REAL NOT NULL);
    CREATE TABLE parcelas_credito (id INTEGER PRIMARY KEY AUTOINCREMENT, venda_id INTEGER NOT NULL, cliente_id INTEGER NOT NULL, numero_parcela INTEGER NOT NULL, total_parcelas INTEGER NOT NULL, valor REAL NOT NULL, data_vencimento DATE NOT NULL, status TEXT NOT NULL DEFAULT 'PENDENTE', data_pagamento DATETIME, usuario_baixa_id INTEGER, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO usuarios (nome, username, senha_hash, cargo) VALUES ('Admin', 'admin', 'hash', 'ADMIN');
    INSERT INTO categorias (nome) VALUES ('Geral');
    INSERT INTO produtos (id, nome, categoria_id, quantidade_estoque, preco_venda) VALUES ('A', 'Item', 1, 10, 50);
    INSERT INTO clientes (nome) VALUES ('Cliente Antigo');
    INSERT INTO vendas (usuario_id, total_bruto, total_liquido, forma_pagamento, parcelas, cliente_id) VALUES (1, 100, 100, 'CREDITO_LOJA', 2, 1);
    INSERT INTO itens_venda (venda_id, produto_id, quantidade, preco_unitario, subtotal) VALUES (1, 'A', 2, 50, 100);
    INSERT INTO parcelas_credito (venda_id, cliente_id, numero_parcela, total_parcelas, valor, data_vencimento, status) VALUES (1, 1, 1, 2, 50, '2099-01-10', 'PAGA');
    INSERT INTO parcelas_credito (venda_id, cliente_id, numero_parcela, total_parcelas, valor, data_vencimento, status) VALUES (1, 1, 2, 2, 50, '2099-02-10', 'PENDENTE');
  `);
  legacy.close();

  const migrated = openDatabaseFile(legacyPath);
  try {
    const rows = migrated.prepare('SELECT status, valor, valor_pago FROM parcelas_credito ORDER BY id').all();
    assert.equal(rows[0].status, 'PAGA');
    assert.equal(rows[0].valor_pago, 50);
    assert.equal(rows[1].status, 'PENDENTE');
    assert.equal(rows[1].valor_pago, 0);
    assert.equal(new ClientService(migrated).getClientById(1).saldo_devedor, 50);
  } finally {
    migrated.close();
  }
});
