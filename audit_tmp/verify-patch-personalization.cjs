const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),audit=path.join(root,'audit_tmp');
process.noAsar=true;
const temp=fs.mkdtempSync(path.join(audit,'patch-preservacao-'));
const installation=path.join(temp,'instalacao'),app=path.join(installation,'resources','app');
process.env.NODE_ENV='test';process.env.PDV_TEST_ROOT=temp;
process.env.DB_PATH=path.join(installation,'pdv.db');process.env.UPLOAD_DIR=path.join(installation,'uploads');
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function run(exe,args,extra={}){
  const result=spawnSync(exe,args,{cwd:root,env:{...env,...extra},encoding:'utf8',windowsHide:true,timeout:45000});
  if(result.error)throw result.error;
  return result;
}
async function main(){
  const {getDatabase,closeDatabase}=await import(pathToFileURL(path.join(root,'src/config/database.js')).href);
  const {DEFAULT_THEME_CONFIG}=await import(pathToFileURL(path.join(root,'src/services/customizationService.js')).href);
  const electronDist=path.dirname(process.execPath);
  fs.mkdirSync(installation,{recursive:true});
  for(const entry of fs.readdirSync(electronDist,{withFileTypes:true})){
    if(entry.name==='resources'||entry.name==='debug.log')continue;
    fs.cpSync(path.join(electronDist,entry.name),path.join(installation,entry.name),{recursive:entry.isDirectory()});
  }
  fs.copyFileSync(process.execPath,path.join(installation,'DaniCristinaPDV.exe'));
  fs.mkdirSync(app,{recursive:true});
  for(const dependency of ['better-sqlite3','sharp','dotenv','bcryptjs','jsonwebtoken','adm-zip','zod','multer']){
    const directory=path.join(app,'node_modules',dependency);fs.mkdirSync(directory,{recursive:true});
    fs.writeFileSync(path.join(directory,'package.json'),JSON.stringify({type:'commonjs',main:'index.cjs'}));
    fs.writeFileSync(path.join(directory,'index.cjs'),'module.exports=require('+JSON.stringify(require.resolve(dependency))+');');
  }
  let iss=fs.readFileSync(path.join(root,'patch_installer.iss'),'utf8');
  // Mesmos arquivos e PrepareToInstall do patch; metadados isolados e sem registro/desinstalador.
  iss=iss.replace('[Setup]','[Setup]\nSourceDir='+root+'\nUninstallable=no\nPrivilegesRequired=lowest');
  iss=iss.replace(/^AppId=.*$/m,'AppId=PDV_TESTE_PRESERVACAO_ISOLADO');
  iss=iss.replace('UsePreviousAppDir=yes','UsePreviousAppDir=no');
  iss=iss.replace(/^OutputDir=.*$/m,'OutputDir='+temp);
  iss=iss.replace(/^OutputBaseFilename=.*$/m,'OutputBaseFilename=Patch_Preservacao_Isolado');
  const issPath=path.join(temp,'verification.iss');fs.writeFileSync(issPath,iss);
  const compiled=run('C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',['/Qp',issPath]);
  assert.equal(compiled.status,0,compiled.stdout+compiled.stderr);
  const updater=path.join(temp,'Patch_Preservacao_Isolado.exe'),exe=path.join(installation,'DaniCristinaPDV.exe');
  const defaults={...structuredClone(DEFAULT_THEME_CONFIG),storeName:'Marca anterior fictícia',storeSubtitle:'Slogan anterior fictício',storeSegment:'Segmento anterior fictício',receiptFooter:'Rodapé anterior fictício',logoUrl:'phystems_logo_transparent.png',loginBgUrl:'phystems_tech_bg.jpg',colors:{...DEFAULT_THEME_CONFIG.colors,primary:'#345678',primaryHover:'#234567',primaryText:'#123456',sidebarBg:'#102030',appBg:'#f9f8f7'},extractedPalette:['#345678','#102030'],opcaoAntiga:{logoWidth:91,enabled:false}};
  const customized={...structuredClone(defaults),storeName:'Marca configurada fictícia',storeSubtitle:'Slogan configurado fictício',storeSegment:'Segmento configurado fictício',receiptFooter:'Rodapé configurado fictício',colors:{...defaults.colors,primary:'#785634',primaryHover:'#674523',primaryText:'#563412',sidebarBg:'#302010',appBg:'#f7f8f9',extraCustomColor:'#abcdef'},extractedPalette:['#785634','#302010'],campoPersonalizado:{valor:'preservar',flags:[true,false]}};
  const uploaded={...structuredClone(customized),storeSubtitle:'',logoUrl:'/uploads/customizacao/logo-do-usuario.png',loginBgUrl:'/uploads/customizacao/fundo-do-usuario.png'};
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl2kAAAAASUVORK5CYII=','base64');
  const outcomes=[];
  for(const scenario of [{name:'tema_completo_imagens_public',saved:customized},{name:'tema_completo_uploads_e_slogan_vazio',saved:uploaded},{name:'padroes_antigos_sem_tema_salvo',saved:undefined}]){
    for(const target of ['src','public'])fs.cpSync(path.join(root,target),path.join(app,target),{recursive:true});
    for(const name of ['main.js','preload.cjs','package.json'])fs.copyFileSync(path.join(root,name),path.join(app,name));
    const serviceFile=path.join(app,'src/services/customizationService.js');let oldService=fs.readFileSync(serviceFile,'utf8');
    const start=oldService.indexOf('export const DEFAULT_THEME_CONFIG = '),end=oldService.indexOf('\nexport class CustomizationService',start);
    oldService=oldService.slice(0,start)+'export const DEFAULT_THEME_CONFIG = '+JSON.stringify(defaults)+';\n'+oldService.slice(end);
    // Reproduz o getter de versões anteriores, que ainda não materializava os padrões no banco.
    const writeStart=oldService.indexOf('      const serialized = JSON.stringify(effective);'),writeEnd=oldService.indexOf('      return structuredClone(effective);',writeStart);
    oldService=oldService.slice(0,writeStart)+oldService.slice(writeEnd);fs.writeFileSync(serviceFile,oldService);
    const db=getDatabase(process.env.DB_PATH);db.prepare("DELETE FROM configuracoes WHERE chave='customizacao_tema'").run();
    if(scenario.saved)db.prepare("INSERT INTO configuracoes(chave,valor) VALUES('customizacao_tema',?)").run(JSON.stringify(scenario.saved));
    closeDatabase();
    const images=[path.join(app,'public','phystems_logo_transparent.png'),path.join(app,'public','phystems_tech_bg.jpg'),path.join(installation,'uploads','customizacao','logo-do-usuario.png'),path.join(installation,'uploads','customizacao','fundo-do-usuario.png')];
    for(const file of images){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,image);}
    const hashes=Object.fromEntries(images.map(file=>[path.relative(installation,file),hash(file)]));
    const beforePath=path.join(temp,scenario.name+'-before.json'),afterPath=path.join(temp,scenario.name+'-after.json');
    const uiEnv={AUTOMATED_TEST:'1',TEST_SCRIPT:path.join(audit,'patch-personalizacao-ui.mjs')};
    let launched=run(exe,['--disable-gpu','--no-sandbox'],{...uiEnv,PDV_PERSONALIZATION_SNAPSHOT:beforePath});
    assert.equal(launched.status,0,launched.stdout+launched.stderr);
    const before=JSON.parse(fs.readFileSync(beforePath,'utf8'));
    assert.equal(before.logoLoaded,true,'Logo deve carregar antes do patch');
    const setupLog=path.join(audit,'patch-personalizacao-installer-'+scenario.name+'.log');
    const applied=run(updater,['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-','/NOICONS','/DIR='+installation,'/LOG='+setupLog]);
    assert.equal(applied.status,0,applied.stdout+applied.stderr+' '+fs.readFileSync(setupLog,'utf8').slice(-5000));
    launched=run(exe,['--disable-gpu','--no-sandbox'],{...uiEnv,PDV_PERSONALIZATION_SNAPSHOT:afterPath});
    assert.equal(launched.status,0,launched.stdout+launched.stderr);
    const after=JSON.parse(fs.readFileSync(afterPath,'utf8'));
    assert.deepEqual(after,before,'Personalização da interface deve ser idêntica: '+scenario.name);
    for(const file of images)assert.equal(hash(file),hashes[path.relative(installation,file)],file);
    outcomes.push({scenario:scenario.name,unchanged:true,configurationFields:Object.keys(after.config),colorFields:Object.keys(after.config.colors),images:hashes,rendered:after});
  }
  // Configuração corrompida cancela a atualização antes de substituir qualquer código.
  fs.writeFileSync(path.join(app,'public','index.html'),'CODIGO_ANTIGO_PARA_TESTE');
  const invalidDb=getDatabase(process.env.DB_PATH);invalidDb.prepare("UPDATE configuracoes SET valor='{invalid' WHERE chave='customizacao_tema'").run();closeDatabase();
  const invalidLog=path.join(audit,'patch-personalizacao-installer-config-invalida.log');
  const invalid=run(updater,['/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-','/NOICONS','/DIR='+installation,'/LOG='+invalidLog]);
  assert.notEqual(invalid.status,0);assert.equal(fs.readFileSync(path.join(app,'public','index.html'),'utf8'),'CODIGO_ANTIGO_PARA_TESTE');
  fs.writeFileSync(path.join(audit,'patch-personalizacao-evidencias.json'),JSON.stringify({version:'1.2.4',method:'Instalador compilado com o mesmo payload e PrepareToInstall; registro e desinstalador desativados para isolamento. Interface Electron executada antes e depois.',outcomes,invalidConfigurationAbortsBeforeOverwrite:true},null,2));
  console.log('PATCH_PERSONALIZATION_OK '+outcomes.length+' cenários completos e configuração inválida');
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{
  const relative=path.relative(audit,temp);
  if(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative)&&path.basename(temp).startsWith('patch-preservacao-'))fs.rmSync(temp,{recursive:true,force:true});
});
