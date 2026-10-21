import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {getDatabase,closeDatabase} from '../src/config/database.js';
import {ProductService} from '../src/services/productService.js';
import {SaleService} from '../src/services/saleService.js';
const db=getDatabase(),products=new ProductService(db),sales=new SaleService(db);
after(closeDatabase);
import {ReportService} from '../src/services/reportService.js';
import {PromotionService} from '../src/services/promotionService.js';
const reports=new ReportService(db),promos=new PromotionService(db);
const category=db.prepare("INSERT INTO categorias(nome) VALUES('Teste')").run().lastInsertRowid;
products.createProduct({id:'P',nome:'Produto',categoria_id:category,quantidade_estoque:160,preco_venda:10,preco_custo:4,usuario_id:1});
test('CSV completo e custo histórico congelado',()=>{
  for(let i=0;i<125;i++) sales.createSale({usuario_id:1,itens:[{produto_id:'P',quantidade:1}],forma_pagamento:'PIX'});
  db.prepare('UPDATE produtos SET preco_custo=9').run();
  assert.equal(reports.getSalesReport({periodo:'todos',limit:500}).vendas.length,100);
  assert.equal(reports.exportSalesReportCsv({periodo:'todos'}).trim().split('\n').length,126);
  const report=reports.getSalesReport({periodo:'todos'});
  assert.equal(report.metricas.itens_custo_historico_estimado,0);
  assert.equal(report.detalhamento_custo_venda.custo_total_cmv,500);
});
test('promoção inválida preserva registro',()=>{
  const input={nome:'Promo',tipo_alvo:'PRODUTO',alvo_id:'P',tipo_desconto:'PORCENTAGEM',valor_desconto:10};
  const promo=promos.createPromotion(input);
  assert.throws(()=>promos.updatePromotion({...input,id:promo.id,valor_desconto:101}),/100/);
  assert.equal(promos.getPromotionById(promo.id).valor_desconto,10);
});
test('período personalizado usa data local e rejeita intervalo invertido',()=>{
  assert.match(reports._buildDateCondition('todos','2026-10-01','2026-10-02','v.criado_em').clause,/localtime/);
  assert.throws(()=>reports.getSalesReport({data_inicio:'2026-10-02',data_fim:'2026-10-01'}),/inválido/);
});
