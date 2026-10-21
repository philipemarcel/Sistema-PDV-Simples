import {test,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {getDatabase,closeDatabase} from '../src/config/database.js';
import {seedUsers} from '../src/db/seed.js';
import {SaleService} from '../src/services/saleService.js';
import {CreditOrderService,installmentDate} from '../src/services/creditOrderService.js';
import {ClientService} from '../src/services/clientService.js';
import {ReportService} from '../src/services/reportService.js';
function fixture() {
  const db=getDatabase(':memory:');seedUsers(db);
  const category=db.prepare("INSERT INTO categorias(nome) VALUES('Edição')").run().lastInsertRowid;
  db.prepare('INSERT INTO produtos(id,nome,categoria_id,quantidade_estoque,preco_venda,preco_custo) VALUES(?,?,?,?,?,?)').run('P','Produto',category,20,10,4);
  const client=new ClientService(db).createClient({nome:'Cliente'});
  const sales=new SaleService(db),editor=new CreditOrderService(db);
  const sale=sales.createSale({usuario_id:1,cliente_id:client.id,itens:[{produto_id:'P',quantidade:4}],forma_pagamento:'MULTIPLO',pagamentos:[{forma_pagamento:'DINHEIRO',valor:10},{forma_pagamento:'CREDITO_LOJA',valor:30,parcelas:3}]});
  const order=editor.prepareOrder(sale.id);
  const input={venda_id:sale.id,usuario_id:1,versao:order.versao,motivo:'Troca de produto',itens:[{produto_id:'P',quantidade:4}],pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:30,parcelas:3}],primeiro_vencimento:'2099-01-31'};
  return {db,client,sales,editor,sale,order,input};
}
afterEach(closeDatabase);
test('edição aplica só a diferença de estoque e mantém preço/custo históricos',()=>{
  const {db,editor,input}=fixture();db.prepare('UPDATE produtos SET preco_venda=99,preco_custo=80').run();
  const order=editor.updateOrder({...input,itens:[{produto_id:'P',quantidade:5}],pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:40,parcelas:3}]});
  assert.equal(order.total_liquido,50);assert.equal(order.recebido,10);assert.equal(order.saldo_aberto,40);
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,15);
  assert.equal(db.prepare('SELECT preco_custo_unitario c FROM itens_venda').get().c,4);
  assert.equal(db.prepare('SELECT quantidade q FROM movimentacoes_estoque ORDER BY id DESC').get().q,1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM venda_edicoes').get().n,1);
  assert.equal(db.prepare('SELECT SUM(valor) total FROM venda_pagamentos').get().total,50);
  const report=new ReportService(db).getSalesReport();
  assert.equal(report.metricas.total_transacionado,50);
  assert.equal(report.vendas[0].pagamentos.reduce((total,p)=>total+p.valor,0),50);
});
test('parcelas pagas são preservadas e somente o saldo aberto é substituído',()=>{
  const {db,editor,sale,input}=fixture();const parcel=db.prepare('SELECT * FROM parcelas_credito ORDER BY id').get();
  new ClientService(db).payParcela(parcel.id,1);const paid=db.prepare('SELECT * FROM parcelas_credito WHERE id=?').get(parcel.id);
  const order=editor.prepareOrder(sale.id);
  const updated=editor.updateOrder({...input,versao:order.versao,pagamentos:[{forma_pagamento:'PIX',valor:5},{forma_pagamento:'CREDITO_LOJA',valor:15,parcelas:2}],confirmar_recebimento:true});
  assert.deepEqual(db.prepare('SELECT * FROM parcelas_credito WHERE id=?').get(parcel.id),paid);
  assert.equal(updated.recebido,25);assert.equal(updated.saldo_aberto,15);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM parcelas_credito WHERE status='CANCELADA' AND substituida_edicao_id IS NOT NULL").get().n,2);
  assert.equal(db.prepare('SELECT SUM(valor) total FROM venda_pagamentos').get().total,40);
  assert.equal(new ClientService(db).getClientById(updated.cliente_id).saldo_devedor,15);
  const next=editor.updateOrder({...input,versao:updated.versao,pagamentos:[{forma_pagamento:'DINHEIRO',valor:15}],confirmar_recebimento:true});
  assert.equal(next.recebido,40);assert.equal(next.saldo_aberto,0);
});
test('alteração concorrente e nova baixa recusam rascunhos antigos',()=>{
  const {db,editor,input}=fixture();new ClientService(db).payParcela(db.prepare('SELECT id FROM parcelas_credito').get().id,1);
  assert.throws(()=>editor.updateOrder(input),/foram alterados/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM venda_edicoes').get().n,0);
});
test('estoque insuficiente e pagamentos incorretos deixam tudo intacto',()=>{
  const {db,editor,input,order}=fixture();
  assert.throws(()=>editor.updateOrder({...input,itens:[{produto_id:'P',quantidade:30}],pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:290}]}),/Estoque insuficiente/);
  assert.throws(()=>editor.updateOrder({...input,pagamentos:[{forma_pagamento:'PIX',valor:20}]}),/exatamente/);
  assert.equal(editor.prepareOrder(input.venda_id).versao,order.versao);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM venda_edicoes').get().n,0);
});
test('redução abaixo do recebido, falta de confirmação e operador caixa são recusados',()=>{
  const {db,editor,input}=fixture();
  assert.throws(()=>editor.updateOrder({...input,itens:[{produto_id:'P',quantidade:1}],pagamentos:[{forma_pagamento:'PIX',valor:1}]}),/exatamente/);
  assert.throws(()=>editor.updateOrder({...input,pagamentos:[{forma_pagamento:'PIX',valor:30}]}),/Confirme/);
  const caixa=db.prepare("SELECT id FROM usuarios WHERE cargo='CAIXA'").get().id;
  assert.throws(()=>editor.updateOrder({...input,usuario_id:caixa}),/administrador/);
  new ClientService(db).payParcela(db.prepare('SELECT id FROM parcelas_credito').get().id,1);
  const fresh=editor.prepareOrder(input.venda_id);
  assert.throws(()=>editor.updateOrder({...input,versao:fresh.versao,itens:[{produto_id:'P',quantidade:1}],pagamentos:[]}),/abaixo/);
});
test('centavos e vencimentos no fim do mês não são perdidos',()=>{
  const {db,editor,input}=fixture();editor.updateOrder({...input,pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:30,parcelas:7}]});
  const rows=db.prepare("SELECT valor,data_vencimento FROM parcelas_credito WHERE status='PENDENTE' ORDER BY id").all();
  assert.deepEqual(rows.slice(0,4).map(p=>p.valor),[4.29,4.29,4.29,4.29]);
  assert.equal(rows[1].data_vencimento,'2099-02-28');assert.equal(rows[2].data_vencimento,'2099-03-31');
  assert.equal(rows.reduce((n,p)=>n+Math.round(p.valor*100),0),3000);
  assert.equal(installmentDate('2096-01-31',1),'2096-02-29');
});
test('reenvio idêntico não duplica recebimentos, estoque nem auditoria',()=>{
  const {db,editor,input}=fixture();const request={...input,pagamentos:[{forma_pagamento:'PIX',valor:30}],confirmar_recebimento:true};
  editor.updateOrder(request);editor.updateOrder(request);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM venda_edicoes').get().n,1);
  assert.equal(db.prepare('SELECT SUM(valor) total FROM venda_pagamentos').get().total,40);
});
test('compras antigas sem vínculos continuam editáveis sem inventar recebimentos',()=>{
  const {db,editor,input}=fixture();db.prepare('UPDATE venda_pagamentos SET a_prazo=NULL').run();db.prepare('UPDATE parcelas_credito SET venda_pagamento_id=NULL').run();
  const order=editor.prepareOrder(input.venda_id);assert.equal(order.recebido,10);
  const updated=editor.updateOrder({...input,versao:order.versao,pagamentos:[{forma_pagamento:'PIX',valor:30,parcelas:1,a_prazo:true}]});
  assert.equal(updated.saldo_aberto,30);assert.equal(updated.pagamentos_saldo[0].a_prazo,true);
});
test('falha de gravação após validação desfaz estoque, pagamentos e cancelamentos',()=>{
  const {db,editor,input,order}=fixture();db.exec("CREATE TRIGGER fail_edit BEFORE UPDATE ON venda_edicoes BEGIN SELECT RAISE(ABORT,'Falha simulada'); END");
  assert.throws(()=>editor.updateOrder({...input,itens:[{produto_id:'P',quantidade:5}],pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:40}]}),/Falha simulada/);
  assert.equal(editor.prepareOrder(input.venda_id).versao,order.versao);
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,16);
});
test('remoção devolve somente a diferença e o estorno posterior não duplica estoque',()=>{
  const {db,editor,input,sales}=fixture();
  editor.updateOrder({...input,itens:[{produto_id:'P',quantidade:3}],pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:20}]});
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,17);
  sales.refundSale({venda_id:input.venda_id,motivo:'Cancelamento',admin_id:1});
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,20);
});
test('produto novo usa preço atual e datas inválidas são recusadas sem escrita',()=>{
  const {db,editor,input,order}=fixture();const cat=db.prepare('SELECT id FROM categorias').get().id;
  db.prepare('INSERT INTO produtos(id,nome,categoria_id,quantidade_estoque,preco_venda,preco_custo) VALUES(?,?,?,?,?,?)').run('N','Novo',cat,3,15,7);
  assert.throws(()=>editor.updateOrder({...input,primeiro_vencimento:'2099-02-31'}),/vencimento válido/);
  assert.equal(editor.prepareOrder(input.venda_id).versao,order.versao);
  const updated=editor.updateOrder({...input,itens:[{produto_id:'P',quantidade:4},{produto_id:'N',quantidade:2}],pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:60,parcelas:2}]});
  assert.equal(updated.total_liquido,70);assert.equal(db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id='N'").get().q,1);
  assert.equal(updated.itens.find(i=>i.produto_id==='N').preco_unitario,15);
});
