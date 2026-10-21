import {test,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {getDatabase,closeDatabase} from '../src/config/database.js';
import {seedUsers} from '../src/db/seed.js';
import {ProductService} from '../src/services/productService.js';
import {SaleService} from '../src/services/saleService.js';
import {ReportService} from '../src/services/reportService.js';
import {allocateCents,toCents} from '../src/utils/money.js';

afterEach(closeDatabase);
function fixture(price=10,cost=4) {
  const db=getDatabase(':memory:');seedUsers(db);
  const category=db.prepare("INSERT INTO categorias(nome) VALUES('__proto__')").run().lastInsertRowid;
  const products=new ProductService(db),sales=new SaleService(db),reports=new ReportService(db);
  for (const id of ['A','B','C'])products.createProduct({id,nome:id,categoria_id:category,quantidade_estoque:1000,preco_venda:price,preco_custo:cost,usuario_id:1});
  const sale=input=>sales.createSale({usuario_id:1,itens:[{produto_id:'A',quantidade:1}],forma_pagamento:'PIX',...input});
  return {db,products,sales,reports,sale,report:()=>reports.getSalesReport({periodo:'todos'})};
}
const sum=(rows,key)=>rows.reduce((total,row)=>total+toCents(row[key]),0);

test('rateio de centavos preserva total, desempate e pesos grandes',()=>{
  assert.deepEqual(allocateCents(1,[1,1,1]),[1,0,0]);
  assert.deepEqual(allocateCents(2,[0,0,0]),[1,1,0]);
  assert.deepEqual(allocateCents(100,[1,3]),[25,75]);
  assert.deepEqual(allocateCents(Number.MAX_SAFE_INTEGER,[Number.MAX_SAFE_INTEGER,0]),[Number.MAX_SAFE_INTEGER,0]);
  assert.throws(()=>allocateCents(1,[]));assert.throws(()=>allocateCents(1,[1.5]));
});

test('produtos, categorias e gráfico conciliam o acréscimo sem perder centavos',()=>{
  const {sale,report}=fixture(0.01,0);
  sale({itens:['A','B','C'].map(produto_id=>({produto_id,quantidade:1})),acrescimo_loja:0.01});
  const result=report(),cv=result.detalhamento_custo_venda;
  assert.equal(sum(cv.produtos,'receita_total'),4);
  assert.equal(sum(cv.produtos,'acrescimo_loja'),1);
  assert.equal(sum(cv.categorias,'receita_total'),4);
  assert.equal(sum(result.graficos.saidas_por_categoria,'faturamento_categoria'),4);
  assert.equal(sum(result.graficos.timeline,'total_valor'),4);
  assert.equal(cv.categorias[0].categoria_nome,'__proto__');
  assert.equal(cv.categorias[0].participacao_pct,100);
  assert.equal(cv.produtos.find(product=>product.produto_id==='A').receita_total,0.02);
});

test('itens totalmente descontados e pagamentos de um centavo não geram rateios negativos',()=>{
  const {sale,report}=fixture(0.01,0);
  sale({itens:['A','B','C'].map(produto_id=>({produto_id,quantidade:1,desconto:0.01})),forma_pagamento:'MULTIPLO',acrescimo_loja:0.01,acrescimo_cartao:0.01,pagamentos:[{forma_pagamento:'DINHEIRO',valor:0.01},{forma_pagamento:'CARTAO_DEBITO',valor:0.01}]});
  const result=report(),methods=result.detalhamento_metodos_pagamento.metodos;
  assert.equal(sum(result.detalhamento_custo_venda.produtos,'receita_total'),1);
  assert.equal(sum(methods,'total_bruto'),3);assert.equal(sum(methods,'total_desconto'),3);
  assert.equal(sum(methods,'total_acrescimo_cartao'),1);assert.equal(sum(methods,'total_acrescimo_loja'),1);
  for (const row of methods) {
    assert.ok(row.total_bruto>=0 && row.liquido_loja>=0);
    assert.equal(toCents(row.total_bruto)-toCents(row.total_desconto)+toCents(row.total_acrescimo_loja)+toCents(row.total_acrescimo_cartao),toCents(row.valor_total));
  }
});

test('meios reais preservam componentes, contam cada venda uma vez e incluem cartões mistos',()=>{
  const {sale,report}=fixture();
  sale({itens:[{produto_id:'A',quantidade:2,desconto:1}],forma_pagamento:'MULTIPLO',acrescimo_loja:3,acrescimo_cartao:2,pagamentos:[{forma_pagamento:'DINHEIRO',valor:4},{forma_pagamento:'CARTAO_CREDITO',valor:5,parcelas:4},{forma_pagamento:'CARTAO_CREDITO',valor:15,parcelas:4}]});
  sale({});
  const result=report(),detail=result.detalhamento_metodos_pagamento,methods=detail.metodos;
  assert.equal(methods.find(m=>m.forma_pagamento==='CARTAO_CREDITO').quantidade,1);
  assert.deepEqual(detail.parcelamento_credito,[{parcelas:4,quantidade:1,valor_total:20}]);
  assert.equal(sum(methods,'total_bruto'),3000);assert.equal(sum(methods,'total_desconto'),100);
  assert.equal(sum(methods,'total_acrescimo_loja'),300);assert.equal(sum(methods,'total_acrescimo_cartao'),200);
  assert.equal(sum(methods,'liquido_loja'),3200);assert.equal(sum(methods,'valor_total'),3400);
  assert.equal(methods.find(m=>m.forma_pagamento==='PIX').percentual,29.4);
  assert.equal(methods.find(m=>m.forma_pagamento==='DINHEIRO').total_acrescimo_cartao,0);
  assert.equal(result.metricas.metodo_predominante.forma_pagamento,'CARTAO_CREDITO');
  for (const row of methods)assert.equal(toCents(row.total_bruto)-toCents(row.total_desconto)+toCents(row.total_acrescimo_loja),toCents(row.liquido_loja));
  assert.equal(sum(result.graficos.timeline,'total_valor'),3200);
  assert.equal(sum(result.graficos.timeline,'total_transacionado'),3400);
});

test('média pondera unidades e usa custo histórico após recadastro',()=>{
  const {sale,products,report}=fixture();
  sale({});products.updateProduct('A',{preco_venda:20,preco_custo:9});
  sale({itens:[{produto_id:'A',quantidade:9}]});products.updateProduct('A',{preco_venda:99,preco_custo:80});
  const result=report(),product=result.detalhamento_custo_venda.produtos[0];
  assert.equal(product.preco_venda_medio,19);assert.equal(product.preco_custo,8.5);
  assert.equal(product.custo_total_cmv,85);assert.equal(product.receita_total,190);assert.equal(product.lucro_bruto_real,105);
  assert.equal(result.detalhamento_total_bruto.produtos_bruto[0].preco_tabela,19);
});

test('timeline mantém dias e anos distintos e usa horas para um único dia',()=>{
  const {sale,db,reports}=fixture();
  for (const date of ['2025-01-01','2026-01-01','2026-01-02']) {
    const row=sale({});db.prepare('UPDATE vendas SET criado_em=? WHERE id=?').run(date+' 15:00:00',row.id);
  }
  const all=reports.getSalesReport({periodo:'todos'}).graficos.timeline;
  assert.deepEqual(all.map(row=>row.tempo_chave),['2025-01-01','2026-01-01','2026-01-02']);
  const custom=reports.getSalesReport({data_inicio:'2026-01-01',data_fim:'2026-01-02'}).graficos.timeline;
  assert.equal(custom.length,2);assert.equal(sum(custom,'total_valor'),2000);
  const day=reports.getSalesReport({data_inicio:'2026-01-01',data_fim:'2026-01-01'}).graficos.timeline;
  assert.match(day[0].tempo_chave,/^2026-01-01 \d{2}:00$/);
});

test('históricos sem pagamentos identificam a falta de detalhamento sem inventar cartão',()=>{
  const {sale,db,report}=fixture();
  const legacy=sale({forma_pagamento:'MULTIPLO',pagamentos:[{forma_pagamento:'DINHEIRO',valor:5},{forma_pagamento:'PIX',valor:5}]});
  db.prepare('DELETE FROM venda_pagamentos WHERE venda_id=?').run(legacy.id);
  const methods=report().detalhamento_metodos_pagamento;
  assert.equal(methods.metodos[0].forma_pagamento,'SEM_DETALHAMENTO');assert.equal(methods.metodos[0].valor_total,10);
  assert.deepEqual(methods.parcelamento_credito,[]);
});

test('conversão SQLite mantém UTC, offsets explícitos e a virada do dia no Brasil',()=>{
  const context=vm.createContext({});vm.runInContext(fs.readFileSync('public/sqlite-date.js','utf8'),context);
  const parse=context.parseSqliteDate;
  assert.equal(parse('2026-10-10 15:00:00').toISOString(),'2026-10-10T15:00:00.000Z');
  assert.equal(parse('2026-10-10T12:00:00-03:00').toISOString(),'2026-10-10T15:00:00.000Z');
  assert.equal(parse('2026-10-10T15:00:00Z').toISOString(),'2026-10-10T15:00:00.000Z');
  assert.equal(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(parse('2026-10-10 01:00:00')),'2026-10-09');
  assert.ok(Number.isNaN(parse(null).getTime()));
});
