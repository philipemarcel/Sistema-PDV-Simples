import fs from 'node:fs';
import assert from 'node:assert/strict';
import {getDatabase} from '../src/config/database.js';
import {seedUsers} from '../src/db/seed.js';

export async function runTests(win) {
  seedUsers(getDatabase());win.setMinimumSize(0,0);win.setSize(1366,980);
  await win.webContents.executeJavaScript(`(async()=>{
    const result=await window.api.login({username:'admin',senha:'admin123'});
    if(!result.sucesso)throw Error(result.erro);
    authToken=result.dados.token;currentUser=result.dados.usuario;renderApp();await loadDashboardMetrics();
  })()`);
  await new Promise(resolve=>setTimeout(resolve,300));
  await win.webContents.executeJavaScript(`(()=>{const style=document.createElement('style');style.textContent='*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}';document.head.append(style);})()`);
  const samples=[];
  for (const width of [1366,1024,800]) {
    win.setSize(width,980);
    await new Promise(resolve=>setTimeout(resolve,150));
    await win.webContents.executeJavaScript(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    const result=await win.webContents.executeJavaScript(`(()=>{
      document.getElementById('dashRadarEstoqueDesc').innerHTML='<strong>89 peças</strong> com estoque crítico (≤ 2 un). Atenção na reposição!';
      const grid=document.getElementById('dashRadarGrid');grid.scrollIntoView({block:'center'});
      const rect=node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right};};
      return {viewport:innerWidth,grid:rect(grid),cards:[...grid.children].filter(node=>getComputedStyle(node).display!=='none').map(card=>{
        const copy=card.querySelector('.dash-radar-copy'),button=card.querySelector('button');
        return {card:rect(card),copy:rect(copy),button:rect(button),overflow:card.scrollWidth>card.clientWidth+1,buttonOverflow:button.scrollWidth>button.clientWidth+1};
      })};
    })()`);
    assert.equal(result.cards.length,3);
    for (const {card,copy,button,overflow,buttonOverflow} of result.cards) {
      assert.equal(overflow,false,JSON.stringify(result));assert.equal(buttonOverflow,false);
      assert.ok(copy.width>=150,JSON.stringify(result));
      assert.ok(button.y>=copy.bottom+10,JSON.stringify(result));
      assert.ok(button.right<=card.right+1 && button.bottom<=card.bottom+1);
    }
    samples.push(result);
    if (width===1366) {
      const r=result.grid;
      await new Promise(resolve=>setTimeout(resolve,300));
      fs.writeFileSync('audit_tmp/cards-dashboard-completo.png',(await win.webContents.capturePage()).toPNG());
      const shot=await win.webContents.capturePage({x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width),height:Math.ceil(r.height)});
      fs.writeFileSync('audit_tmp/cards-corrigidos.png',shot.toPNG());
    }
  }
  // Verifica o componente em uma área menor, sem depender do tamanho da janela.
  win.setSize(1366,980);
  const narrow=await win.webContents.executeJavaScript(`(()=>{const grid=document.getElementById('dashRadarGrid');grid.style.width='280px';return [...grid.children].map(card=>({width:card.getBoundingClientRect().width,copy:card.querySelector('.dash-radar-copy').getBoundingClientRect().width,overflow:card.scrollWidth>card.clientWidth+1}));})()`);
  assert.ok(narrow.every(card=>card.width<=280 && card.copy>=150 && !card.overflow),JSON.stringify(narrow));
  fs.writeFileSync('audit_tmp/cards-layout-review.json',JSON.stringify({samples,narrow},null,2));
  console.log('CARDS_LAYOUT_OK');
}
