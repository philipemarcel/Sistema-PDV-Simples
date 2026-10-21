import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {getDatabase,closeDatabase} from '../src/config/database.js';
import {ProductService} from '../src/services/productService.js';
import {SaleService} from '../src/services/saleService.js';
const db=getDatabase(),products=new ProductService(db),sales=new SaleService(db);
after(closeDatabase);
const category=db.prepare("INSERT INTO categorias(nome) VALUES('Teste')").run().lastInsertRowid;
products.createProduct({id:'P',nome:'Produto',categoria_id:category,quantidade_estoque:160,preco_venda:10,preco_custo:4,usuario_id:1});
test('venda e estorno mantêm integridade e rejeitam segundo estorno',()=>{
  const sale=sales.createSale({usuario_id:1,itens:[{produto_id:'P',quantidade:2}],forma_pagamento:'PIX'});
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,158);
  sales.refundSale({venda_id:sale.id,motivo:'Teste',admin_id:1});
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,160);
  assert.throws(()=>sales.refundSale({venda_id:sale.id,motivo:'Teste',admin_id:1}),/estornada|concluída/i);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM devolucoes').get().n,1);
  assert.deepEqual(db.pragma('foreign_key_check'),[]);
});
