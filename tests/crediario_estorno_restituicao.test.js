import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { getDatabase, closeDatabase, openDatabaseFile } from '../src/config/database.js';
import { seedUsers } from '../src/db/seed.js';
import { ProductService } from '../src/services/productService.js';
import { SaleService } from '../src/services/saleService.js';
import { ClientService } from '../src/services/clientService.js';
import { CreditOrderService } from '../src/services/creditOrderService.js';
import { ReportService } from '../src/services/reportService.js';

function fixture() {
  const db = getDatabase(':memory:');
  seedUsers(db);
  const cat = db.prepare("INSERT INTO categorias(nome) VALUES('Estorno Crediário')").run().lastInsertRowid;
  const products = new ProductService(db);
  products.createProduct({ id: 'P50', nome: 'Vestido Midi', categoria_id: cat, quantidade_estoque: 20, preco_venda: 50, preco_custo: 20, usuario_id: 1 });
  products.createProduct({ id: 'P20', nome: 'Cinto Couro', categoria_id: cat, quantidade_estoque: 20, preco_venda: 20, preco_custo: 8, usuario_id: 1 });
  const clients = new ClientService(db);
  const sales = new SaleService(db);
  const reports = new ReportService(db);
  const maria = clients.createClient({ nome: 'Maria Estorno', telefone: '11988887777' });
  return { db, products, clients, sales, reports, maria };
}

afterEach(closeDatabase);

test('estorno de crediário sem parcelas pagas cancela 100% da dívida com R$ 0 a restituir e sincroniza com histórico de vendas', () => {
  const { db, clients, sales, reports, maria } = fixture();
  const sale = sales.createSale({
    usuario_id: 1,
    cliente_id: maria.id,
    itens: [{ produto_id: 'P50', quantidade: 2 }],
    forma_pagamento: 'CREDITO_LOJA',
    parcelas: 2
  });

  assert.equal(clients.getClientById(maria.id).saldo_devedor, 100);
  assert.equal(db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id = 'P50'").get().q, 18);

  const preview = sales.previewRefund(sale.id);
  assert.equal(preview.ja_estornada, false);
  assert.equal(preview.valor_comercial, 100);
  assert.equal(preview.valor_divida_cancelada, 100);
  assert.equal(preview.valor_a_restituir, 0);
  assert.equal(preview.status_restituicao_previsto, 'NAO_APLICAVEL');
  assert.equal(preview.qtd_parcelas_abertas, 2);

  const refund = sales.refundSale({
    venda_id: sale.id,
    motivo: 'Desistência antes da 1ª parcela',
    admin_id: 1,
    origem: 'CREDIARIO_CLIENTE',
    idempotency_key: 'refund-sem-baixa-1'
  });

  assert.equal(refund.status, 'ESTORNADA');
  assert.equal(refund.valor_estornado, 100);
  assert.equal(refund.valor_divida_cancelada, 100);
  assert.equal(refund.valor_a_restituir, 0);
  assert.equal(refund.valor_restituido, 0);
  assert.equal(refund.saldo_a_restituir, 0);
  assert.equal(refund.status_restituicao, 'NAO_APLICAVEL');
  assert.equal(refund.parcelas_canceladas, 2);
  assert.equal(refund.origem, 'CREDIARIO_CLIENTE');

  // Estoque e dívida do cliente zerados
  assert.equal(db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id = 'P50'").get().q, 20);
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 0);
  assert.equal(clients.getClientById(maria.id).total_a_restituir, 0);
  assert.equal(clients.getClientParcelas(maria.id).length, 0);

  // Sincronizado no histórico de compras do cliente E no histórico de vendas (relatórios)
  const histCliente = clients.getClientHistory(maria.id).vendas[0];
  assert.equal(histCliente.id, sale.id);
  assert.equal(histCliente.status, 'ESTORNADA');
  assert.equal(histCliente.valor_divida_cancelada, 100);
  assert.equal(histCliente.valor_a_restituir, 0);
  assert.equal(histCliente.status_restituicao, 'NAO_APLICAVEL');

  const relatorio = reports.getSalesReport({ periodo: 'todos' });
  assert.equal(relatorio.metricas.quantidade_estornos, 1);
  assert.equal(relatorio.metricas.total_estornado, 100);
  assert.equal(relatorio.metricas.total_divida_cancelada, 100);
  assert.equal(relatorio.metricas.total_a_restituir, 0);
  assert.equal(relatorio.metricas.total_restituido, 0);
  assert.equal(relatorio.metricas.quantidade_restituicoes_pendentes, 0);
  assert.equal(relatorio.vendas[0].status, 'ESTORNADA');
  assert.equal(relatorio.vendas[0].status_restituicao, 'NAO_APLICAVEL');

  // Não permite confirmar restituição quando não há valor pago
  assert.throws(
    () => sales.confirmRefundRestitution({ venda_id: sale.id, forma_restituicao: 'DINHEIRO', admin_id: 1 }),
    /não possui valor pago a restituir/i
  );
  assert.deepEqual(db.pragma('foreign_key_check'), []);
});

test('estorno de crediário parcialmente pago (R$ 100 com R$ 30 recebidos) cancela R$ 70 de dívida e controla restituição de R$ 30 em etapas', () => {
  const { db, clients, sales, reports, maria } = fixture();
  const sale = sales.createSale({
    usuario_id: 1,
    cliente_id: maria.id,
    itens: [{ produto_id: 'P50', quantidade: 2 }],
    forma_pagamento: 'CREDITO_LOJA',
    parcelas: 2
  });

  // Recebe R$ 30 avulso em PIX
  clients.receiveAvulsoPayment({
    cliente_id: maria.id,
    valor: 30,
    usuario_id: 1,
    forma_pagamento: 'PIX',
    observacao: 'Abatimento parcial'
  });

  assert.equal(clients.getClientById(maria.id).saldo_devedor, 70);

  // Prévia apura R$ 70 de dívida cancelada e R$ 30 a restituir com sugestão PIX
  const preview = sales.previewRefund(sale.id);
  assert.equal(preview.valor_comercial, 100);
  assert.equal(preview.valor_divida_cancelada, 70);
  assert.equal(preview.valor_a_restituir, 30);
  assert.equal(preview.forma_restituicao_sugerida, 'PIX');
  assert.equal(preview.composicao.recebido_crediario_total, 30);

  // Estorna deixando restituição pendente (saída de caixa ainda R$ 0)
  const refund = sales.refundSale({
    venda_id: sale.id,
    motivo: 'Devolução do produto',
    admin_id: 1,
    origem: 'CREDIARIO_CLIENTE',
    idempotency_key: 'refund-parcial-1'
  });

  assert.equal(refund.valor_divida_cancelada, 70);
  assert.equal(refund.valor_a_restituir, 30);
  assert.equal(refund.valor_restituido, 0);
  assert.equal(refund.saldo_a_restituir, 30);
  assert.equal(refund.status_restituicao, 'PENDENTE');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM devolucao_restituicoes').get().n, 0);

  // Cliente tem saldo devedor 0 e R$ 30 a restituir
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 0);
  assert.equal(clients.getClientById(maria.id).total_a_restituir, 30);

  // Histórico de recebimentos indica que a venda vinculada foi estornada
  const recebimentos = clients.getClientCrediarioPagamentos(maria.id);
  assert.equal(recebimentos[0].alocacoes[0].venda_status, 'ESTORNADA');

  // Relatório mostra R$ 30 pendente de restituição e R$ 0 restituído
  const repAntes = reports.getSalesReport({ periodo: 'todos' });
  assert.equal(repAntes.metricas.total_divida_cancelada, 70);
  assert.equal(repAntes.metricas.total_a_restituir, 30);
  assert.equal(repAntes.metricas.total_restituido, 0);
  assert.equal(repAntes.metricas.total_pendente_restituicao, 30);
  assert.equal(repAntes.metricas.quantidade_restituicoes_pendentes, 1);

  // Confirma restituição parcial de R$ 10 em Dinheiro
  const rest1 = sales.confirmRefundRestitution({
    venda_id: sale.id,
    valor: 10,
    forma_restituicao: 'DINHEIRO',
    observacao: 'Parte em espécie',
    admin_id: 1,
    idempotency_key: 'rest-parcial-1'
  });
  assert.equal(rest1.valor_confirmado, 10);
  assert.equal(rest1.valor_restituido, 10);
  assert.equal(rest1.saldo_a_restituir, 20);
  assert.equal(rest1.status_restituicao, 'PARCIAL');
  assert.equal(clients.getClientById(maria.id).total_a_restituir, 20);

  // Rejeita tentativa acima do saldo pendente (R$ 20,01 > R$ 20,00)
  assert.throws(
    () => sales.confirmRefundRestitution({ venda_id: sale.id, valor: 20.01, forma_restituicao: 'PIX', admin_id: 1 }),
    /excede o saldo pendente/i
  );

  // Confirma o restante (R$ 20 via PIX) com proteção de idempotência
  const rest2 = sales.confirmRefundRestitution({
    venda_id: sale.id,
    valor: 20,
    forma_restituicao: 'PIX',
    referencia: 'E2E-PIX-999',
    admin_id: 1,
    idempotency_key: 'rest-final-1'
  });
  assert.equal(rest2.status_restituicao, 'CONCLUIDA');
  assert.equal(rest2.valor_restituido, 30);
  assert.equal(rest2.saldo_a_restituir, 0);

  // Reenvio idempotente retorna o mesmo registro sem duplicar
  const rest2Retry = sales.confirmRefundRestitution({
    venda_id: sale.id,
    valor: 20,
    forma_restituicao: 'PIX',
    referencia: 'E2E-PIX-999',
    admin_id: 1,
    idempotency_key: 'rest-final-1'
  });
  assert.equal(rest2Retry.idempotente, true);
  assert.equal(rest2Retry.restituicao_id, rest2.restituicao_id);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM devolucao_restituicoes').get().n, 2);

  // Cliente e relatório refletem restituição concluída
  assert.equal(clients.getClientById(maria.id).total_a_restituir, 0);
  const saleDetail = sales.getSaleById(sale.id);
  assert.equal(saleDetail.devolucao.status_restituicao, 'CONCLUIDA');
  assert.equal(saleDetail.restituicoes.length, 2);

  const repDepois = reports.getSalesReport({ periodo: 'todos' });
  assert.equal(repDepois.metricas.total_restituido, 30);
  assert.equal(repDepois.metricas.total_pendente_restituicao, 0);
  assert.equal(repDepois.metricas.quantidade_restituicoes_pendentes, 0);

  // Não permite confirmar novamente após concluída
  assert.throws(
    () => sales.confirmRefundRestitution({ venda_id: sale.id, valor: 1, forma_restituicao: 'PIX', admin_id: 1 }),
    /já foi totalmente confirmada/i
  );
  assert.deepEqual(db.pragma('foreign_key_check'), []);
});

test('estorno de crediário totalmente quitado preserva status PAGA das parcelas e permite confirmação imediata de restituição', () => {
  const { db, clients, sales, maria } = fixture();
  const sale = sales.createSale({
    usuario_id: 1,
    cliente_id: maria.id,
    itens: [{ produto_id: 'P50', quantidade: 2 }],
    forma_pagamento: 'CREDITO_LOJA',
    parcelas: 2
  });

  const ids = db.prepare('SELECT id FROM parcelas_credito WHERE venda_id = ?').all(sale.id).map(r => r.id);
  clients.payParcelasBatch(ids, 1, { forma_pagamento: 'PIX' });
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 0);

  const refund = sales.refundSale({
    venda_id: sale.id,
    motivo: 'Defeito após quitação',
    admin_id: 1,
    origem: 'CREDIARIO_CLIENTE',
    idempotency_key: 'refund-quitada-1',
    restituicao: {
      confirmar_agora: true,
      forma_restituicao: 'PIX',
      referencia: 'PIX-DEV-100'
    }
  });

  assert.equal(refund.valor_divida_cancelada, 0);
  assert.equal(refund.valor_a_restituir, 100);
  assert.equal(refund.valor_restituido, 100);
  assert.equal(refund.status_restituicao, 'CONCLUIDA');
  assert.ok(refund.restituicao_registrada);
  assert.equal(refund.restituicao_registrada.referencia, 'PIX-DEV-100');

  // Parcelas que já haviam sido pagas mantêm o histórico PAGA (venda está ESTORNADA)
  const statusParcelas = db.prepare('SELECT status FROM parcelas_credito WHERE venda_id = ?').all(sale.id).map(r => r.status);
  assert.deepEqual(statusParcelas, ['PAGA', 'PAGA']);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM devolucao_restituicoes').get().n, 1);
  assert.deepEqual(db.pragma('foreign_key_check'), []);
});

test('recebimento avulso compartilhado entre duas vendas atribui ao estorno apenas o valor alocado à venda estornada', () => {
  const { db, clients, sales, maria } = fixture();
  const v1 = sales.createSale({
    usuario_id: 1,
    cliente_id: maria.id,
    itens: [{ produto_id: 'P50', quantidade: 1 }],
    forma_pagamento: 'CREDITO_LOJA',
    parcelas: 1
  });
  const v2 = sales.createSale({
    usuario_id: 1,
    cliente_id: maria.id,
    itens: [{ produto_id: 'P50', quantidade: 2 }],
    forma_pagamento: 'CREDITO_LOJA',
    parcelas: 2
  });

  // Força vencimento de v1 antes de v2 para garantir ordem determinística
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE venda_id = ?').run('2099-01-10', v1.id);
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE venda_id = ? AND numero_parcela = 1').run('2099-01-20', v2.id);
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE venda_id = ? AND numero_parcela = 2').run('2099-02-20', v2.id);

  // Recebimento único de R$ 80: quita Venda #1 (R$ 50) e abate R$ 30 da 1ª parcela da Venda #2
  clients.receiveAvulsoPayment({ cliente_id: maria.id, valor: 80, usuario_id: 1, forma_pagamento: 'DINHEIRO' });
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 70);

  const previewV2 = sales.previewRefund(v2.id);
  assert.equal(previewV2.valor_comercial, 100);
  assert.equal(previewV2.valor_divida_cancelada, 70);
  assert.equal(previewV2.valor_a_restituir, 30);
  assert.equal(previewV2.composicao.alocacoes_crediario.length, 1);
  assert.equal(previewV2.composicao.alocacoes_crediario[0].valor_aplicado, 30);
  assert.equal(previewV2.composicao.alocacoes_crediario[0].compartilhado, true);

  const refundV2 = sales.refundSale({ venda_id: v2.id, motivo: 'Estorno só da v2', admin_id: 1, origem: 'CREDIARIO_CLIENTE' });
  assert.equal(refundV2.valor_divida_cancelada, 70);
  assert.equal(refundV2.valor_a_restituir, 30);
  assert.equal(db.prepare('SELECT status FROM vendas WHERE id = ?').get(v1.id).status, 'CONCLUIDA');
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 0);
  assert.equal(clients.getClientById(maria.id).total_a_restituir, 30);
});

test('estorno após edição de pedido com abatimento parcial + pagamento à vista não duplica valores recebidos nem estoque', () => {
  const { db, clients, sales, maria } = fixture();
  const editor = new CreditOrderService(db);

  // Venda original: 2x P50 = R$ 100 no crediário (2x R$ 50)
  const sale = sales.createSale({
    usuario_id: 1,
    cliente_id: maria.id,
    itens: [{ produto_id: 'P50', quantidade: 2 }],
    forma_pagamento: 'CREDITO_LOJA',
    parcelas: 2
  });

  // Recebe R$ 30 avulso (abate parcialmente a 1ª parcela)
  clients.receiveAvulsoPayment({ cliente_id: maria.id, valor: 30, usuario_id: 1, forma_pagamento: 'PIX' });

  // Edita o pedido: adiciona 1x P20 (total vai para R$ 120), cliente paga R$ 20 em Dinheiro na hora e deixa R$ 70 em 2x no crediário
  const prepared = editor.prepareOrder(sale.id);
  editor.updateOrder({
    venda_id: sale.id,
    usuario_id: 1,
    versao: prepared.versao,
    motivo: 'Adição de cinto com entrada',
    itens: [
      { produto_id: 'P50', quantidade: 2 },
      { produto_id: 'P20', quantidade: 1 }
    ],
    pagamentos: [
      { forma_pagamento: 'DINHEIRO', valor: 20, parcelas: 1 },
      { forma_pagamento: 'CREDITO_LOJA', valor: 70, parcelas: 2 }
    ],
    primeiro_vencimento: '2099-03-10',
    confirmar_recebimento: true
  });

  assert.equal(db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id = 'P50'").get().q, 18);
  assert.equal(db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id = 'P20'").get().q, 19);
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 70);

  // Prévia e estorno: R$ 120 comercial = R$ 70 dívida cancelada + R$ 50 a restituir (R$ 20 dinheiro + R$ 30 crediário — sem contar os R$ 30 duas vezes!)
  const preview = sales.previewRefund(sale.id);
  assert.equal(preview.valor_comercial, 120);
  assert.equal(preview.valor_divida_cancelada, 70);
  assert.equal(preview.valor_a_restituir, 50);
  assert.equal(preview.composicao.recebido_avista, 20);
  assert.equal(preview.composicao.recebido_crediario_total, 30);
  assert.equal(preview.composicao.recebido_crediario_alocado, 30);
  assert.equal(preview.composicao.recebido_crediario_legado, 0);

  const refund = sales.refundSale({ venda_id: sale.id, motivo: 'Cancelamento total após edição', admin_id: 1, origem: 'CREDIARIO_CLIENTE' });
  assert.equal(refund.valor_divida_cancelada, 70);
  assert.equal(refund.valor_a_restituir, 50);
  assert.equal(db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id = 'P50'").get().q, 20);
  assert.equal(db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id = 'P20'").get().q, 20);
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 0);
  assert.equal(clients.getClientById(maria.id).total_a_restituir, 50);
  assert.deepEqual(db.pragma('foreign_key_check'), []);
});

test('idempotência do estorno evita duplicação e falha intermediária faz rollback integral', () => {
  const { db, sales, maria } = fixture();
  const s1 = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'P50', quantidade: 1 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 1 });
  const s2 = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'P50', quantidade: 1 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 1 });

  // 1) Reenvio com mesma idempotency_key retorna o mesmo resultado sem duplicar estoque
  const first = sales.refundSale({ venda_id: s1.id, motivo: 'Cancelamento 1', admin_id: 1, idempotency_key: 'idemp-estorno-1' });
  const stockAfterFirst = db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id = 'P50'").get().q;
  const retry = sales.refundSale({ venda_id: s1.id, motivo: 'Cancelamento 1', admin_id: 1, idempotency_key: 'idemp-estorno-1' });
  assert.equal(retry.idempotente, true);
  assert.equal(retry.devolucao_id, first.devolucao_id);
  assert.equal(db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id = 'P50'").get().q, stockAfterFirst);

  // Rejeita mesma chave em outra venda
  assert.throws(
    () => sales.refundSale({ venda_id: s2.id, motivo: 'Outra venda', admin_id: 1, idempotency_key: 'idemp-estorno-1' }),
    /outra venda/i
  );

  // 2) Falha intermediária na movimentação de estoque desfaz 100% (venda, parcelas, devolucoes, estoque)
  db.exec("CREATE TRIGGER fail_mov_estorno BEFORE INSERT ON movimentacoes_estoque WHEN NEW.tipo = 'ESTORNO' BEGIN SELECT RAISE(ABORT, 'Falha simulada estoque'); END");
  assert.throws(
    () => sales.refundSale({ venda_id: s2.id, motivo: 'Vai falhar', admin_id: 1, idempotency_key: 'idemp-estorno-2' }),
    /Falha simulada estoque/
  );
  assert.equal(db.prepare('SELECT status FROM vendas WHERE id = ?').get(s2.id).status, 'CONCLUIDA');
  assert.equal(db.prepare('SELECT status FROM parcelas_credito WHERE venda_id = ?').get(s2.id).status, 'PENDENTE');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM devolucoes WHERE venda_id = ?').get(s2.id).n, 0);
  assert.equal(db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id = 'P50'").get().q, stockAfterFirst);
});

test('migração de banco legado preserva valor_estornado antigo e marca status_restituicao como DESCONHECIDA sem inventar saída de caixa', () => {
  const legacyPath = path.join(process.env.PDV_TEST_ROOT, `legacy-devolucoes-${Date.now()}.db`);
  const legacy = new Database(legacyPath);
  legacy.exec(`
    CREATE TABLE usuarios (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, username TEXT NOT NULL UNIQUE, senha_hash TEXT NOT NULL, cargo TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE categorias (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL UNIQUE);
    CREATE TABLE produtos (id TEXT PRIMARY KEY, nome TEXT NOT NULL, categoria_id INTEGER NOT NULL, quantidade_estoque INTEGER NOT NULL DEFAULT 0, preco_venda REAL NOT NULL, ativo INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE clientes (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, apelido TEXT, cpf TEXT, telefone TEXT, endereco TEXT, ativo INTEGER NOT NULL DEFAULT 1, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP, atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE vendas (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario_id INTEGER, total_bruto REAL NOT NULL, total_desconto REAL NOT NULL DEFAULT 0, total_liquido REAL NOT NULL, forma_pagamento TEXT NOT NULL, parcelas INTEGER NOT NULL DEFAULT 1, cliente_id INTEGER, status TEXT NOT NULL DEFAULT 'CONCLUIDA', criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE itens_venda (id INTEGER PRIMARY KEY AUTOINCREMENT, venda_id INTEGER NOT NULL, produto_id TEXT NOT NULL, quantidade INTEGER NOT NULL, preco_unitario REAL NOT NULL, desconto_aplicado REAL NOT NULL DEFAULT 0, subtotal REAL NOT NULL);
    CREATE TABLE devolucoes (id INTEGER PRIMARY KEY AUTOINCREMENT, venda_id INTEGER NOT NULL UNIQUE, usuario_admin_id INTEGER, motivo TEXT NOT NULL, valor_estornado REAL NOT NULL, criado_em DATETIME DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO usuarios (nome, username, senha_hash, cargo) VALUES ('Admin', 'admin', 'hash', 'ADMIN');
    INSERT INTO categorias (nome) VALUES ('Geral');
    INSERT INTO produtos (id, nome, categoria_id, quantidade_estoque, preco_venda) VALUES ('A', 'Item', 1, 10, 100);
    INSERT INTO clientes (nome) VALUES ('Cliente Legado');
    INSERT INTO vendas (usuario_id, total_bruto, total_liquido, forma_pagamento, parcelas, cliente_id, status) VALUES (1, 100, 100, 'CREDITO_LOJA', 2, 1, 'ESTORNADA');
    INSERT INTO itens_venda (venda_id, produto_id, quantidade, preco_unitario, subtotal) VALUES (1, 'A', 1, 100, 100);
    INSERT INTO devolucoes (venda_id, usuario_admin_id, motivo, valor_estornado) VALUES (1, 1, 'Estorno antigo', 100);
  `);
  legacy.close();

  const migrated = openDatabaseFile(legacyPath);
  try {
    const dev = migrated.prepare('SELECT valor_estornado, valor_restituido, status_restituicao FROM devolucoes WHERE venda_id = 1').get();
    assert.equal(dev.valor_estornado, 100);
    assert.equal(dev.valor_restituido, 0);
    assert.equal(dev.status_restituicao, 'DESCONHECIDA');

    const svc = new SaleService(migrated);
    assert.throws(
      () => svc.confirmRefundRestitution({ venda_id: 1, forma_restituicao: 'DINHEIRO', admin_id: 1 }),
      /Estorno legado sem apuração financeira/i
    );
  } finally {
    migrated.close();
  }
});

test('reabertura do banco SQLite preserva 100% dos campos financeiros de devolucoes e devolucao_restituicoes', () => {
  const dbPath = path.join(process.env.PDV_TEST_ROOT, `persist-estorno-${Date.now()}.db`);
  const db1 = getDatabase(dbPath);
  seedUsers(db1);
  const cat = db1.prepare("INSERT INTO categorias(nome) VALUES('Persistencia')").run().lastInsertRowid;
  new ProductService(db1).createProduct({ id: 'PP', nome: 'Item Persistencia', categoria_id: cat, quantidade_estoque: 10, preco_venda: 100, preco_custo: 40, usuario_id: 1 });
  const clients1 = new ClientService(db1);
  const sales1 = new SaleService(db1);
  const cliente = clients1.createClient({ nome: 'Carlos Persistente' });
  const sale = sales1.createSale({ usuario_id: 1, cliente_id: cliente.id, itens: [{ produto_id: 'PP', quantidade: 1 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 2 });
  clients1.receiveAvulsoPayment({ cliente_id: cliente.id, valor: 40, usuario_id: 1, forma_pagamento: 'PIX' });
  sales1.refundSale({
    venda_id: sale.id,
    motivo: 'Teste persistência',
    admin_id: 1,
    origem: 'CREDIARIO_CLIENTE',
    idempotency_key: 'persist-key-1',
    restituicao: { confirmar_agora: true, forma_restituicao: 'PIX', valor: 15, referencia: 'PIX-15' }
  });
  closeDatabase();

  // Reabre banco em nova conexão (disparando applyMigrations + schema + applyBusinessMigrations)
  const db2 = getDatabase(dbPath);
  const dev = db2.prepare('SELECT * FROM devolucoes WHERE venda_id = ?').get(sale.id);
  assert.equal(dev.valor_estornado, 100);
  assert.equal(dev.valor_divida_cancelada, 60);
  assert.equal(dev.valor_a_restituir, 40);
  assert.equal(dev.valor_restituido, 15);
  assert.equal(dev.status_restituicao, 'PARCIAL');
  assert.equal(dev.origem, 'CREDIARIO_CLIENTE');
  assert.equal(dev.idempotency_key, 'persist-key-1');
  assert.ok(dev.composicao_json && dev.composicao_json.includes('recebido_crediario_total'));
  assert.equal(db2.prepare('SELECT COUNT(*) n FROM devolucao_restituicoes WHERE venda_id = ?').get(sale.id).n, 1);
  assert.equal(new ClientService(db2).getClientById(cliente.id).total_a_restituir, 25);
  assert.deepEqual(db2.pragma('foreign_key_check'), []);
});

