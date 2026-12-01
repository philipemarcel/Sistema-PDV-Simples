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
  assert.throws(()=>promos.updatePromotion({...input,id:promo.id,data_inicio:'2026-12-10T10:00',data_fim:'2026-12-01T10:00'}),/posterior/);
  assert.equal(promos.getPromotionById(promo.id).valor_desconto,10);
  promos.deletePromotion(promo.id);
});
test('promoção por categoria aplica desconto apenas nos produtos da categoria e suporta edição',()=>{
  const catPromo=db.prepare("INSERT INTO categorias(nome) VALUES('PromoCat')").run().lastInsertRowid;
  const catOutra=db.prepare("INSERT INTO categorias(nome) VALUES('OutraCat')").run().lastInsertRowid;
  products.createProduct({id:'PCAT1',nome:'Item Categoria Promo',categoria_id:catPromo,quantidade_estoque:20,preco_venda:50,preco_custo:20,usuario_id:1});
  products.createProduct({id:'POUTRA1',nome:'Item Outra Categoria',categoria_id:catOutra,quantidade_estoque:20,preco_venda:50,preco_custo:20,usuario_id:1});

  const today=new Date();
  const y=today.getFullYear(),m=String(today.getMonth()+1).padStart(2,'0'),d=String(today.getDate()).padStart(2,'0');
  const todayStr=`${y}-${m}-${d}`;

  const created=promos.createPromotion({
    nome:'Reinauguração',
    tipo_alvo:'CATEGORIA',
    alvo_id:String(catPromo),
    tipo_desconto:'PORCENTAGEM',
    valor_desconto:20,
    data_inicio:todayStr,
    data_fim:todayStr
  });
  assert.equal(created.tipo_alvo,'CATEGORIA');
  assert.equal(created.alvo_nome,'PromoCat');

  assert.equal(promos.calculateBestDiscount('PCAT1',catPromo,50).desconto,10);
  assert.equal(promos.calculateBestDiscount('POUTRA1',catOutra,50).desconto,0);

  // Atualiza para 15% e verifica aplicação automática na venda (SaleService)
  const updated=promos.updatePromotion({
    id:created.id,
    nome:'Reinauguração Atualizada',
    tipo_alvo:'CATEGORIA',
    alvo_id:` ${catPromo} `,
    tipo_desconto:'PORCENTAGEM',
    valor_desconto:15,
    data_inicio:null,
    data_fim:null,
    ativo:1
  });
  assert.equal(updated.nome,'Reinauguração Atualizada');
  assert.equal(updated.valor_desconto,15);
  assert.equal(promos.calculateBestDiscount('PCAT1',catPromo,50).desconto,7.5);

  const salePromo=sales.createSale({usuario_id:1,itens:[{produto_id:'PCAT1',quantidade:2}],forma_pagamento:'PIX'});
  assert.equal(salePromo.total_bruto,100);
  assert.equal(salePromo.total_desconto,15);
  assert.equal(salePromo.total_liquido,85);

  const saleOutra=sales.createSale({usuario_id:1,itens:[{produto_id:'POUTRA1',quantidade:1}],forma_pagamento:'PIX'});
  assert.equal(saleOutra.total_desconto,0);
  assert.equal(saleOutra.total_liquido,50);

  // Múltiplas categorias separadas por vírgula também são suportadas
  promos.updatePromotion({
    id:created.id,
    nome:'Combo Categorias',
    tipo_alvo:'CATEGORIA',
    alvo_id:`${catPromo},${catOutra}`,
    tipo_desconto:'VALOR_FIXO',
    valor_desconto:5,
    ativo:1
  });
  assert.equal(promos.calculateBestDiscount('POUTRA1',catOutra,50).desconto,5);

  promos.deletePromotion(created.id);
});
test('período personalizado usa data local e rejeita intervalo invertido',()=>{
  assert.match(reports._buildDateCondition('todos','2026-10-01','2026-10-02','v.criado_em').clause,/localtime/);
  assert.throws(()=>reports.getSalesReport({data_inicio:'2026-10-02',data_fim:'2026-10-01'}),/inválido/);
});
