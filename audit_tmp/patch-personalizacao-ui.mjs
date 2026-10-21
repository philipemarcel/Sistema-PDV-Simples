import fs from 'node:fs';
export async function runTests(win){
  await win.webContents.executeJavaScript('loadAndApplyCustomTheme()');
  const snapshot=await win.webContents.executeJavaScript(`(async()=>{
    const cfg=await window.api.getCustomizationConfig();
    const logo=document.getElementById('loginBrandLogoImg');
    for(let i=0;i<50&&!logo.complete;i++)await new Promise(resolve=>setTimeout(resolve,20));
    const root=document.documentElement;
    const variables=['--primary-rose','--primary-rose-hover','--primary-rose-light','--primary-rose-text','--rose-gradient','--sidebar-bg','--sidebar-hover','--sidebar-active','--app-bg','--text-main','--card-bg'];
    return {config:cfg.dados,title:document.title,name:document.getElementById('sidebarBrandName').textContent,slogan:document.getElementById('sidebarBrandSub').textContent,segment:document.getElementById('loginBrandSubtitle').textContent,logo:logo.getAttribute('src'),logoLoaded:logo.naturalWidth>0,background:document.getElementById('loginRightPane').style.backgroundImage,colors:Object.fromEntries(variables.map(key=>[key,getComputedStyle(root).getPropertyValue(key).trim()]))};
  })()`);
  fs.writeFileSync(process.env.PDV_PERSONALIZATION_SNAPSHOT,JSON.stringify(snapshot,null,2));
  console.log('PERSONALIZATION_UI_OK');
}
