const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path');
app.setPath('userData',path.join(__dirname,'electron-refinement-qa'));
app.commandLine.appendSwitch('force-device-scale-factor','1');
app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,width:1080,height:1100,webPreferences:{sandbox:true}});
  const errors=[];win.webContents.on('console-message',(_e,level,message)=>{if(level>=3)errors.push(message);});
  await win.loadFile(path.join(__dirname,'refinement-rendered.html'));await new Promise(r=>setTimeout(r,750));
  const frame=win.webContents.mainFrame.frames[0],ev=code=>frame.executeJavaScript(code);
  await ev(`document.documentElement.style.colorScheme='light';`);
  const capture=async name=>{await new Promise(r=>setTimeout(r,450));fs.writeFileSync(path.join(__dirname,'refinement-'+name+'.png'),(await win.webContents.capturePage()).toPNG());};
  for(const variant of ['Ajuste fino','Tech contido','Boutique leve']){
    if(variant!=='Ajuste fino')await ev(`(()=>{const b=[...document.querySelectorAll('.viz-carousel button')].find(b=>!b.closest('.ph-app')&&b.textContent==='${variant}');b.click();})()`);
    await capture(variant==='Ajuste fino'?'fine':variant==='Tech contido'?'tech':'boutique');
    console.log('variant',variant,await ev(`JSON.stringify([...document.querySelectorAll('.ph-app')].filter(a=>a.offsetWidth).map(a=>({width:a.offsetWidth,height:a.offsetHeight,scroll:a.scrollWidth,chart:a.querySelector('[data-chart] svg')?.getAttribute('viewBox')})))`));
  }
  await ev(`document.querySelector('[data-design="boutique"] [data-page="pos"]').click();document.querySelector('[data-design="boutique"] [aria-label="Aumentar Camisa de algodão"]').click();`);
  const total=await ev(`document.querySelector('[data-design="boutique"] [data-total]').textContent`);if(!total.includes('279,60'))throw Error('Invalid cart '+total);
  await capture('pos');
  await ev(`(()=>{document.querySelector('[data-design="boutique"] [data-page="theme"]').click();document.querySelector('[data-design="boutique"] [data-preset="#8c4f69"]').click();const input=document.querySelector('[data-design="boutique"] [data-name]');input.value='Casa Aurora';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  console.log('theme',await ev(`JSON.stringify([...document.querySelectorAll('.ph-app')].map(a=>({name:a.querySelector('[data-store]').textContent,color:a.style.getPropertyValue('--ph-primary')})))`));
  await capture('theme');
  for(const width of [736,320]){win.setSize(width+50,1100);await new Promise(r=>setTimeout(r,500));console.log('responsive',await ev(`JSON.stringify({viewport:innerWidth,body:document.body.scrollWidth,app:document.querySelector('[data-design="boutique"]').scrollWidth})`));}
  console.log('renderer errors',JSON.stringify(errors));win.destroy();app.exit(0);
}).catch(e=>{console.error(e);app.exit(1);});
