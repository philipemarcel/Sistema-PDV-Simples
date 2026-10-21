import assert from 'node:assert/strict';
import fs from 'node:fs';
import {getDatabase} from '../src/config/database.js';
import {ProductService} from '../src/services/productService.js';
import {seedUsers} from '../src/db/seed.js';
export async function runTests(win) {
  const db=getDatabase(),events=[];
  seedUsers(db);
  win.webContents.on('console-message',(_event,level,message)=>{if(level>=3)events.push(message);});
  const cat=db.prepare("INSERT INTO categorias(nome) VALUES('Auditoria UI')").run().lastInsertRowid;
  new ProductService(db).createProduct({id:'AUDIT-UI',nome:'Produto de auditoria',categoria_id:cat,quantidade_estoque:10,preco_venda:10,preco_custo:4,usuario_id:1});
  await win.webContents.executeJavaScript(`(async()=>{const res=await window.api.login({username:'admin',senha:'admin123'});if(!res.sucesso)throw Error(res.erro);authToken=res.dados.token;currentUser=res.dados.usuario;localStorage.setItem('pdv_token',authToken);renderApp();})()`);
  const navigation=[];
  for(const tab of ['dashboard','caixa','clientes','estoque','promocoes','relatorios','usuarios','backup']){
    await win.webContents.executeJavaScript(`switchTab('${tab}')`);await new Promise(resolve=>setTimeout(resolve,250));
    navigation.push(await win.webContents.executeJavaScript(`({tab:'${tab}',visible:!document.getElementById('tab'+ '${tab}'.charAt(0).toUpperCase()+'${tab}'.slice(1)+'Section').classList.contains('hidden')})`));
  }
  const handlers=await win.webContents.executeJavaScript(String.raw`(()=>{
    const missing=[];let inspected=0;const keywords=new Set(['if','for','switch']);
    for(const node of document.querySelectorAll('[onclick],[onchange],[onsubmit],[oninput]'))for(const attr of ['onclick','onchange','onsubmit','oninput']){
      const text=node.getAttribute(attr);if(!text)continue;const match=text.match(/^\s*(?:return\s+)?([A-Za-z_$][\w$]*)\s*\(/);if(!match||keywords.has(match[1]))continue;inspected++;
      if(eval('typeof '+match[1])!=='function')missing.push({element:node.id||node.tagName,handler:match[1]});
    }
    const ids=new Map();document.querySelectorAll('[id]').forEach(node=>ids.set(node.id,(ids.get(node.id)||0)+1));
    return {inspected,missing,duplicateIds:[...ids].filter(([,count])=>count>1).map(([id,count])=>({id,count}))};
  })()`);
  const name="Produto <img src='data:,' onerror='window.__integridadeXss=1'>";
  db.prepare("UPDATE produtos SET nome=? WHERE id='AUDIT-UI'").run(name);
  await win.webContents.executeJavaScript(`(async()=>{switchTab('estoque');window.__integridadeXss=0;const result=await window.api.getProdutos({},authToken);renderProductsTable(result.produtos);})()`);
  await new Promise(resolve=>setTimeout(resolve,150));
  const xss=await win.webContents.executeJavaScript(`({executed:window.__integridadeXss===1,inserted:!!document.querySelector('#productsTableBody img[onerror]')})`);
  db.prepare("UPDATE produtos SET nome='Produto de auditoria' WHERE id='AUDIT-UI'").run();
  const access=await win.webContents.executeJavaScript(`(async()=>{
    const login=await window.api.login({username:'caixa1',senha:'caixa123'});if(!login.sucesso)throw Error(login.erro);const token=login.dados.token;
    const products=await window.api.getProdutos({},token),movements=await window.api.getRelatorioEstoqueMovimentacoes({periodo:'todos'},token),detail=await window.api.getDetalheMovimentacaoEstoque(${db.prepare('SELECT id FROM movimentacoes_estoque ORDER BY id LIMIT 1').get().id},token),csv=await window.api.exportarCsvMovimentacoesEstoque({periodo:'todos'},token);
    return {role:login.dados.usuario.cargo,productCostHidden:products.produtos[0].preco_custo===undefined,movementReportAllowed:movements.sucesso,movementCost:movements.dados?.movimentacoes?.[0]?.preco_custo,detailAllowed:detail.sucesso,detailCost:detail.dados?.movimentacao?.preco_custo,csvAllowed:csv.sucesso,csvHasCost:typeof csv.csv==='string'&&/Custo/i.test(csv.csv)};
  })()`);
  const output={navigation,handlers,xss,access,consoleErrors:events.filter(message=>!message.includes('ERR_INVALID_URL'))};
  assert.ok(navigation.every(item=>item.visible));
  assert.deepEqual(handlers.missing,[]);assert.deepEqual(handlers.duplicateIds,[]);
  assert.deepEqual(xss,{executed:false,inserted:false});
  assert.equal(access.productCostHidden,true);
  assert.equal(access.movementReportAllowed,false);assert.equal(access.detailAllowed,false);assert.equal(access.csvAllowed,false);assert.equal(access.csvHasCost,false);
  assert.deepEqual(output.consoleErrors,[]);
  fs.writeFileSync('audit_tmp/correcoes-integridade-interface.json',JSON.stringify(output,null,2));console.log(JSON.stringify(output,null,2));
}
