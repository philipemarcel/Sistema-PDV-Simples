import fs from 'node:fs';
import { getDatabase, closeDatabase } from '../../src/config/database.js';
import { SaleService } from '../../src/services/saleService.js';
import { ReportService } from '../../src/services/reportService.js';
import { ClientService } from '../../src/services/clientService.js';
const results = {};
function setup() {
  const db = getDatabase(':memory:');
  db.prepare("INSERT INTO usuarios(id,nome,username,senha_hash,cargo) VALUES(1,'Admin','a','x','ADMIN')").run();
  db.prepare("INSERT INTO categorias(id,nome) VALUES(1,'Categoria')").run();
  db.prepare("INSERT INTO clientes(id,nome) VALUES(1,'Cliente')").run();
  const p = db.prepare('INSERT INTO produtos(id,nome,categoria_id,quantidade_estoque,preco_venda,preco_custo) VALUES(?,?,1,?,?,?)');
  p.run('P1','Produto 1',5,10,4); p.run('P2','Produto 2',10,10,4);
  return {db, sales:new SaleService(db), report:new ReportService(db), clients:new ClientService(db)};
}
{
  const {db,sales} = setup();
  const sale = sales.createSale({usuario_id:1,itens:[{produto_id:'P1',quantidade:4},{produto_id:'P1',quantidade:4}],forma_pagamento:'PIX'});
  const afterSale = db.prepare("SELECT quantidade_estoque FROM produtos WHERE id='P1'").get();
  const moves = db.prepare("SELECT quantidade,quantidade_anterior,quantidade_nova FROM movimentacoes_estoque").all();
  sales.refundSale({venda_id:sale.id,motivo:'test',admin_id:1});
  results.duplicateStock = {initialStock:5,totalSold:8,afterSale,moves,afterRefund:db.prepare("SELECT quantidade_estoque FROM produtos WHERE id='P1'").get()};
  closeDatabase();
}
{
  const {sales} = setup();
  const sale = sales.createSale({usuario_id:1,itens:[{produto_id:'P1',quantidade:1}],forma_pagamento:'PIX'});
  try { sales.refundSale(String(sale.id),'password','motivo',1); } catch(e) {results.refundIPC = e.message;}
  closeDatabase();
}
{
  const {db,sales,clients} = setup();
  const sale = sales.createSale({usuario_id:1,cliente_id:1,itens:[{produto_id:'P1',quantidade:1}],forma_pagamento:'CREDITO_LOJA',parcelas:1,pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:10,parcelas:1}]});
  results.creditOneInstallment = {sale,parcelas:db.prepare('SELECT * FROM parcelas_credito').all(),client:clients.getClientById(1)};
  closeDatabase();
}
{
  const {db,sales,clients} = setup();
  const sale = sales.createSale({usuario_id:1,cliente_id:1,itens:[{produto_id:'P1',quantidade:1}],forma_pagamento:'CREDITO_LOJA',parcelas:3,pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:10,parcelas:3}]});
  const before = {client:clients.getClientById(1),parcelas:db.prepare('SELECT valor,status FROM parcelas_credito').all()};
  sales.refundSale({venda_id:sale.id,motivo:'test',admin_id:1});
  results.creditRefund = {total:10,before,after:{client:clients.getClientById(1),parcelas:clients.getClientParcelas(1)}};
  closeDatabase();
}
{
  const {db,sales,report} = setup();
  const sale = sales.createSale({usuario_id:1,itens:[{produto_id:'P1',quantidade:1,desconto:20},{produto_id:'P2',quantidade:1}],forma_pagamento:'PIX'});
  results.overDiscount = {sale,sumItemSubtotals:sale.itens.reduce((s,i)=>s+i.subtotal,0),reportMetrics:report.getSalesReport({periodo:'todos'}).metricas};
  closeDatabase();
}
{
  const {db,sales,report} = setup();
  const sale = sales.createSale({usuario_id:1,itens:[{produto_id:'P1',quantidade:1}],forma_pagamento:'PIX'});
  const before = report.getSalesReport({periodo:'todos'}).detalhamento_custo_venda;
  db.prepare("UPDATE produtos SET preco_custo=8 WHERE id='P1'").run();
  const after = report.getSalesReport({periodo:'todos'}).detalhamento_custo_venda;
  results.costHistory = {sale:sale.id,before:{cmv:before.custo_total_cmv,profit:before.lucro_total},after:{cmv:after.custo_total_cmv,profit:after.lucro_total}};
  closeDatabase();
}
{
  const {db,sales,report} = setup();
  const s = db.prepare("INSERT INTO vendas(usuario_id,total_bruto,total_liquido,forma_pagamento) VALUES(1,10,10,'PIX')");
  const m = db.prepare("INSERT INTO movimentacoes_estoque(produto_id,tipo,quantidade,quantidade_anterior,quantidade_nova) VALUES('P1','ENTRADA_MANUAL',1,0,1)");
  for(let i=0;i<101;i++){s.run();m.run();}
  results.csvLimit = {salesInReport:report.getSalesReport({periodo:'todos'}).paginacao.total,saleCsvRows:report.exportSalesReportCsv({periodo:'todos'}).trim().split('\n').length-1,movementsInReport:report.getStockMovementsReport({periodo:'todos'}).paginacao.total,movementCsvRows:report.exportStockMovementsCsv({periodo:'todos'}).trim().split('\n').length-1};
  closeDatabase();
}
{
  const {db,sales,report} = setup();
  const sale = sales.createSale({usuario_id:1,itens:[{produto_id:'P1',quantidade:1}],forma_pagamento:'PIX'});
  db.prepare("UPDATE vendas SET criado_em='2026-10-13 01:00:00' WHERE id=?").run(sale.id);
  const utcTime=db.prepare("SELECT criado_em,datetime(criado_em,'localtime') as localTime FROM vendas").get();
  results.customDate = {utcTime,rowsOnCorrectLocalDay:report.getSalesReport({data_inicio:'2026-10-12',data_fim:'2026-10-12'}).paginacao.total,rowsOnUtcDay:report.getSalesReport({data_inicio:'2026-10-13',data_fim:'2026-10-13'}).paginacao.total};
  closeDatabase();
}
{
  const {db,sales} = setup();
  const sale = sales.createSale({usuario_id:1,itens:[{produto_id:'P1',quantidade:1}],forma_pagamento:'MULTIPLO',pagamentos:[{forma_pagamento:'PIX',valor:1}]});
  results.paymentMismatch = {total:sale.total_liquido,sumPayments:db.prepare('SELECT SUM(valor) as total FROM venda_pagamentos WHERE venda_id=?').get(sale.id).total};
  closeDatabase();
}
{
  const {db,sales} = setup();
  db.prepare("UPDATE produtos SET preco_venda=1.10 WHERE id='P1'").run();
  try { sales.createSale({usuario_id:1,itens:[{produto_id:'P1',quantidade:3}],forma_pagamento:'DINHEIRO',valor_pago:3.30}); } catch(e) {results.cashFloatingPoint = {error:e.message,expectedTotal:3.30,jsTotal:1.10*3,stockAfter:db.prepare("SELECT quantidade_estoque FROM produtos WHERE id='P1'").get()};}
  closeDatabase();
}
{
  const {clients} = setup();
  try { clients.createClient({nome:'Cliente Novo',cpf:'123'}); } catch(e) {results.cpfCreateValidation = e.message;}
  results.cpfEdit = clients.updateClient(1,{cpf:'123'});
  closeDatabase();
}
fs.writeFileSync(new URL('./evidence.json',import.meta.url),JSON.stringify(results,null,2));
console.log(JSON.stringify(results,null,2));
