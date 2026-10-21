const {app,BrowserWindow}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,width:1040,height:1040,webPreferences:{sandbox:true}});
  win.webContents.on('console-message',(_event,level,message)=>{if(level>=2)console.log('console',message);});
  await win.loadFile(path.join(__dirname,'pdv-preview-rendered.html'));
  await new Promise(r=>setTimeout(r,900));
  const frame=win.webContents.mainFrame.frames[0];
  if(!frame)throw Error('Missing preview frame');
  const evaluate=code=>frame.executeJavaScript(code);
  const shot=async name=>{await new Promise(r=>setTimeout(r,650));fs.writeFileSync(path.join(__dirname,name+'.png'),(await win.webContents.capturePage()).toPNG());};
  console.log(await evaluate(`JSON.stringify({apps:document.querySelectorAll('.pdv-app').length,width:innerWidth,bodyWidth:document.body.scrollWidth,icons:document.querySelectorAll('[data-lucide]').length,heights:[...document.querySelectorAll('.pdv-app')].map(a=>a.offsetHeight)})`));
  await shot('preview-balcao');
  await evaluate(`document.querySelector('[data-design="balcao"] [data-page="pos"]').click();document.querySelector('[aria-label="Aumentar Camisa de algodão"]').click();`);
  const total=await evaluate(`document.querySelector('[data-design="balcao"] [data-total]').textContent`);
  if(!total.includes('279,60'))throw Error('Cart total failed: '+total);
  await shot('preview-caixa');
  await evaluate(`document.querySelector('[data-design="balcao"] [data-page="theme"]').click();document.querySelector('[data-palette="#934b3e"]').click();const name=document.querySelector('[data-name]');name.value='Casa Aurora';name.dispatchEvent(new Event('input',{bubbles:true}));`);
  console.log(await evaluate(`JSON.stringify([...document.querySelectorAll('.pdv-app')].map(a=>({name:a.querySelector('[data-store]').textContent,accent:a.style.getPropertyValue('--pdv-accent')})))`));
  await shot('preview-personalizacao');
  await evaluate(`document.querySelector('[data-reset]').click();document.querySelector('[data-design="balcao"] [data-page="overview"]').click();`);
  console.log('carousel',await evaluate(`JSON.stringify([...document.querySelectorAll('button')].filter(b=>!b.closest('.pdv-app')).map(b=>({html:b.outerHTML,text:b.textContent})))`));
  await evaluate(`const next=[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Próxima');if(next)next.click();`);
  await new Promise(r=>setTimeout(r,250));
  await shot('preview-caderno');
  console.log('caderno',await evaluate(`document.querySelector('[data-design="caderno"]').offsetHeight`));
  await evaluate(`document.documentElement.style.colorScheme='light';`);
  await shot('preview-caderno-light');
  console.log('light',await evaluate(`getComputedStyle(document.querySelector('.pdv-app')).backgroundColor`));
  for(const width of [736,360,320]){
    win.setSize(width+56,2200);await new Promise(r=>setTimeout(r,700));
    console.log(await evaluate(`JSON.stringify({width:innerWidth,scroll:document.body.scrollWidth,height:document.querySelector('[data-design="caderno"]').offsetHeight,overflow:[...document.querySelectorAll('[data-design="caderno"] *')].filter(n=>n.getBoundingClientRect().width>innerWidth).map(n=>({class:n.className,width:n.getBoundingClientRect().width})).slice(0,15)})`));
    if(width===360)await shot('preview-mobile');
  }
  app.quit();
}).catch(error=>{console.error(error);app.exit(1);});
