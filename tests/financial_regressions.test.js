import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getDatabase, closeDatabase } from '../src/config/database.js';
import { seedUsers } from '../src/db/seed.js';
import { SaleService } from '../src/services/saleService.js';
import { ProductService } from '../src/services/productService.js';
import { ClientService } from '../src/services/clientService.js';
function fixture(price=10,stock=5) {
  const db=getDatabase(':memory:'); seedUsers(db);
  const cat=db.prepare("INSERT INTO categorias(nome) VALUES('Teste')").run().lastInsertRowid;
  new ProductService(db).createProduct({id:'P',nome:'Produto',categoria_id:cat,quantidade_estoque:stock,preco_venda:price,preco_custo:4,usuario_id:1});
  const client=new ClientService(db).createClient({nome:'Cliente'});
  return {db,client,sales:new SaleService(db),clients:new ClientService(db)};
}
afterEach(closeDatabase);
test('pagamento misto não parcela dinheiro junto com cartão',()=>{
  const {sales,db}=fixture();
  sales.createSale({usuario_id:1,itens:[{produto_id:'P',quantidade:1}],forma_pagamento:'MULTIPLO',parcelas:3,pagamentos:[{forma_pagamento:'DINHEIRO',valor:4},{forma_pagamento:'CARTAO_CREDITO',valor:6,parcelas:3}]});
  assert.deepEqual(db.prepare('SELECT parcelas FROM venda_pagamentos ORDER BY id').all().map(p=>p.parcelas),[1,3]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM parcelas_credito').get().n,0);
});
test('produto gratuito pode ser concluído sem pagamento fictício',()=>{
  const {sales,db}=fixture(0);
  const sale=sales.createSale({usuario_id:1,itens:[{produto_id:'P',quantidade:1}],forma_pagamento:'PIX',pagamentos:[{forma_pagamento:'PIX',valor:0}]});
  assert.equal(sale.total_liquido,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM venda_pagamentos').get().n,0);
});
test('SKU repetido respeita saldo acumulado e faz rollback',()=>{
  const {db,sales}=fixture();
  assert.throws(()=>sales.createSale({usuario_id:1,itens:[{produto_id:'P',quantidade:4},{produto_id:'P',quantidade:4}],forma_pagamento:'PIX'}),/Estoque insuficiente/);
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,5);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM vendas').get().n,0);
  const result=sales.createSale({usuario_id:1,itens:[{produto_id:'P',quantidade:1},{produto_id:'P',quantidade:2}],forma_pagamento:'PIX'});
  assert.equal(result.itens.length,1);
  assert.equal(result.itens[0].quantidade,3);
  sales.refundSale({venda_id:result.id,motivo:'Teste',admin_id:1});
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,5);
});
test('crediário 1x gera dívida e exige cliente',()=>{
  const {sales,clients,client,db}=fixture();
  const input={usuario_id:1,itens:[{produto_id:'P',quantidade:1}],forma_pagamento:'CREDITO_LOJA'};
  assert.throws(()=>sales.createSale(input),/cliente/);
  const sale=sales.createSale({...input,cliente_id:client.id});
  assert.equal(clients.getClientById(client.id).saldo_devedor,10);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM parcelas_credito').get().n,1);
  sales.refundSale({venda_id:sale.id,motivo:'Teste',admin_id:1});
  assert.equal(clients.getClientById(client.id).saldo_devedor,0);
  assert.equal(clients.getUpcomingDueParcelas().length,0);
  assert.throws(()=>clients.payParcela(1,1),/cancelada|estornada/);
});
test('parcelas distribuem centavos e cartão não cria dívida da loja',()=>{
  const {sales,client,db}=fixture();
  sales.createSale({usuario_id:1,cliente_id:client.id,itens:[{produto_id:'P',quantidade:1}],forma_pagamento:'CREDITO_LOJA',parcelas:3});
  assert.deepEqual(db.prepare('SELECT valor FROM parcelas_credito ORDER BY id').all().map(p=>p.valor),[3.34,3.33,3.33]);
  sales.createSale({usuario_id:1,itens:[{produto_id:'P',quantidade:1}],forma_pagamento:'CARTAO_CREDITO',parcelas:3});
  assert.equal(db.prepare('SELECT COUNT(*) n FROM parcelas_credito').get().n,3);
});
test('pagamento exato em dinheiro não falha por ponto flutuante',()=>{
  const {sales}=fixture(1.1);
  assert.equal(sales.createSale({usuario_id:1,itens:[{produto_id:'P',quantidade:3}],forma_pagamento:'DINHEIRO',valor_pago:3.3}).troco,0);
});
test('pagamentos e descontos incompatíveis não baixam estoque',()=>{
  const {sales,db}=fixture();
  const input={usuario_id:1,itens:[{produto_id:'P',quantidade:1}]};
  assert.throws(()=>sales.createSale({...input,forma_pagamento:'MULTIPLO',pagamentos:[{forma_pagamento:'PIX',valor:1}]}),/soma/);
  assert.throws(()=>sales.createSale({...input,itens:[{produto_id:'P',quantidade:1,desconto:20}],forma_pagamento:'PIX'}),/desconto/);
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,5);
});
test('reenvio da mesma operação retorna a venda sem nova baixa',()=>{
  const {sales,db}=fixture();
  const input={usuario_id:1,idempotency_key:'checkout-1',itens:[{produto_id:'P',quantidade:1}],forma_pagamento:'PIX'};
  const first=sales.createSale(input);
  assert.deepEqual(sales.createSale(input),first);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM vendas').get().n,1);
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,4);
  assert.throws(()=>sales.createSale({...input,itens:[{produto_id:'P',quantidade:2}]}),/diferente/);
});
