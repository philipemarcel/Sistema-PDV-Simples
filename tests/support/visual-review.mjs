import fs from 'node:fs';
import path from 'node:path';
import {getDatabase} from '../../src/config/database.js';
import {seedUsers} from '../../src/db/seed.js';
import {ProductService} from '../../src/services/productService.js';
import {ClientService} from '../../src/services/clientService.js';
import {SaleService} from '../../src/services/saleService.js';
export async function runTests(win) {
  const db=getDatabase();seedUsers(db);
  const category=db.prepare("INSERT INTO categorias(nome) VALUES('Vestuário')").run().lastInsertRowid;
  const names=['Camisa de algodão','Calça reta','Vestido de linho','Bolsa tiracolo','Cinto de couro','Blusa canelada'];
  const products=new ProductService(db),clients=new ClientService(db),sales=new SaleService(db);
  names.forEach((nome,i)=>products.createProduct({id:'LOJA-'+(100+i),nome,categoria_id:category,quantidade_estoque:i===4?2:25,preco_venda:49.9+i*30,preco_custo:20+i*10,usuario_id:1}));
  clients.createClient({nome:'Marina Oliveira',telefone:'11999999999'});
  for(let i=0;i<8;i++)sales.createSale({usuario_id:1,itens:[{produto_id:'LOJA-'+(100+i%4),quantidade:1}],forma_pagamento:i%2?'PIX':'CARTAO_DEBITO'});
  fs.mkdirSync(process.env.VISUAL_OUTPUT,{recursive:true});win.setSize(1440,940);
  const capture=async name=>{
    await win.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const screenshot=await win.webContents.capturePage();
    fs.writeFileSync(path.join(process.env.VISUAL_OUTPUT,process.env.VISUAL_PHASE+'-'+name+'.png'),screenshot.toPNG());
  };
  await win.webContents.executeJavaScript('loadAndApplyCustomTheme()');await capture('login');
  await win.webContents.executeJavaScript(`(async()=>{
    const login=await window.api.login({username:'admin',senha:'admin123'});
    authToken=login.dados.token;currentUser=login.dados.usuario;localStorage.setItem('pdv_token',authToken);renderApp();
    await loadDashboardMetrics();
  })()`);
  await capture('dashboard');
  if(process.env.VISUAL_PHASE==='before')return;
  for(const tab of ['caixa','estoque','clientes','relatorios']){
    await win.webContents.executeJavaScript(`switchTab('${tab}')`);
    await new Promise(resolve=>setTimeout(resolve,250));await capture(tab);
  }
  await win.webContents.executeJavaScript(`applyThemeToUI({...window.currentCustomization,colors:deriveThemeFromPrimary('#8a3e35')});switchTab('dashboard');`);
  await new Promise(resolve=>setTimeout(resolve,200));await capture('terracotta');
  win.setSize(1024,720);await new Promise(resolve=>setTimeout(resolve,200));await capture('compact');
  console.log('VISUAL_REVIEW_OK');
}
