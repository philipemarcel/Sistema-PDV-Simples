import fs from 'node:fs';
import {getDatabase,closeDatabase} from '../src/config/database.js';
import {ProductService} from '../src/services/productService.js';
import {CategoryService} from '../src/services/categoryService.js';
import {ClientService} from '../src/services/clientService.js';
import {SaleService} from '../src/services/saleService.js';
import {CreditOrderService} from '../src/services/creditOrderService.js';
const db=getDatabase(),products=new ProductService(db),sales=new SaleService(db),editor=new CreditOrderService(db),results=[];
const cat=db.prepare("INSERT INTO categorias(nome) VALUES('Integridade')").run().lastInsertRowid;
products.createProduct({id:'AUDIT',nome:'Produto de auditoria',categoria_id:cat,quantidade_estoque:30,preco_custo:4,preco_venda:10,usuario_id:1});
const client=new ClientService(db).createClient({nome:'Cliente de auditoria'});
function probe(id,expected,fn) {try{const observed=fn();results.push({id,expected,...observed});}catch(error){results.push({id,expected,error:error.message});}}
probe('quantidade_fracionaria','Recusar 1.75 unidades sem alterar estoque',()=>{
  const before=products.getProductById('AUDIT').quantidade_estoque;
  const movement=products.moveStock({produto_id:'AUDIT',tipo:'ENTRADA_MANUAL',quantidade:1.75,motivo:'Sondagem',usuario_id:1});
  return {issue:true,input:1.75,recorded:movement.quantidade,stockDelta:products.getProductById('AUDIT').quantidade_estoque-before};
});
probe('preco_nao_finito','Recusar preço infinito no cadastro',()=>{
  const product=products.createProduct({id:'INFINITE',nome:'Preço inválido',categoria_id:cat,preco_venda:Infinity,quantidade_estoque:1,usuario_id:1});
  const accepted=!Number.isFinite(product.preco_venda);
  db.prepare("DELETE FROM movimentacoes_estoque WHERE produto_id='INFINITE'").run();db.prepare("DELETE FROM produtos WHERE id='INFINITE'").run();
  return {issue:accepted,stored:String(product.preco_venda)};
});
probe('taxa_cartao_sem_cartao','Recusar taxa de cartão quando o pagamento é exclusivamente PIX',()=>{
  const sale=sales.createSale({usuario_id:1,itens:[{produto_id:'AUDIT',quantidade:1}],forma_pagamento:'PIX',acrescimo_cartao:2});
  return {issue:true,method:sale.forma_pagamento,total:sale.total_liquido,cardFee:sale.acrescimo_cartao,storeRevenue:sale.liquido_loja};
});
probe('desconto_apos_reducao_e_retorno','Restaurar o total de R$29,00 ao voltar de 3 para 1 e depois 3 unidades',()=>{
  const sale=sales.createSale({usuario_id:1,cliente_id:client.id,itens:[{produto_id:'AUDIT',quantidade:3,desconto:1}],forma_pagamento:'CREDITO_LOJA'});
  let order=editor.prepareOrder(sale.id);
  const change=(quantity,total)=>editor.updateOrder({venda_id:sale.id,usuario_id:1,versao:order.versao,motivo:'Auditoria proporcional',itens:[{produto_id:'AUDIT',quantidade:quantity}],pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:total,parcelas:1}],primeiro_vencimento:'2099-01-01'});
  order=change(1,9.67);order=change(3,29.01);
  return {issue:order.total_liquido!==sale.total_liquido,before:sale.total_liquido,after:order.total_liquido,discount:order.total_desconto};
});
const firstDatabaseIntegrity={schema:db.pragma('integrity_check'),foreignKeys:db.pragma('foreign_key_check')};
probe('cache_categorias_apos_troca_banco','Não devolver categorias do banco anterior',()=>{
  CategoryService.clearCache();const first=new CategoryService(db).listCategories().map(row=>row.nome);
  const other=getDatabase(':memory:');other.prepare("INSERT INTO categorias(nome) VALUES('Outro banco')").run();
  const second=new CategoryService(other).listCategories().map(row=>row.nome);
  return {issue:second.includes('Integridade'),first,second};
});
const active=getDatabase();
const output={firstDatabaseIntegrity,secondDatabaseIntegrity:{schema:active.pragma('integrity_check'),foreignKeys:active.pragma('foreign_key_check')},results};
fs.writeFileSync('audit_tmp/integridade-2026-10-20-sondagens.json',JSON.stringify(output,null,2));
console.log(JSON.stringify(output,null,2));closeDatabase();
