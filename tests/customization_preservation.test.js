import {test,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {getDatabase,closeDatabase} from '../src/config/database.js';
import {CustomizationService,DEFAULT_THEME_CONFIG} from '../src/services/customizationService.js';
import {PatchService} from '../src/services/patchService.js';

const require=createRequire(import.meta.url);
afterEach(closeDatabase);
test('tema padrão fica salvo e mudanças futuras dos padrões não trocam o nome existente',()=>{
  const db=getDatabase(':memory:'),service=new CustomizationService(db);
  const effective=service.getThemeConfig();
  assert.deepEqual(JSON.parse(db.prepare("SELECT valor FROM configuracoes WHERE chave='customizacao_tema'").get().valor),effective);
  const name=DEFAULT_THEME_CONFIG.storeName;
  try {
    DEFAULT_THEME_CONFIG.storeName='Outro padrão de versão';
    assert.equal(service.getThemeConfig().storeName,name);
  } finally {DEFAULT_THEME_CONFIG.storeName=name;}
  effective.colors.primary='#ff0000';
  assert.notEqual(service.getThemeConfig().colors.primary,'#ff0000');
});

test('configuração parcial é congelada sem trocar campos existentes e subtítulo vazio',()=>{
  const db=getDatabase(':memory:'),service=new CustomizationService(db);
  const saved={storeName:'Loja configurada',storeSubtitle:'',logoUrl:'/uploads/logo-cliente.webp',colors:{primary:'#123456'},campoLegado:'preservar'};
  db.prepare("INSERT INTO configuracoes(chave,valor) VALUES('customizacao_tema',?)").run(JSON.stringify(saved));
  const effective=service.getThemeConfig();
  assert.equal(effective.storeName,saved.storeName);assert.equal(effective.storeSubtitle,'');
  assert.equal(effective.logoUrl,saved.logoUrl);assert.equal(effective.colors.primary,saved.colors.primary);
  assert.equal(effective.campoLegado,'preservar');assert.ok(effective.colors.sidebarBg);
});

test('patch mantém a identidade mesmo se uma migração tentar redefini-la',async()=>{
  const db=getDatabase(':memory:'),service=new CustomizationService(db);
  const before=service.saveThemeConfig({storeName:'Identidade existente',storeSubtitle:'',colors:{primary:'#123456'}});
  const root=path.join(path.dirname(process.env.DB_PATH),'theme-patch');fs.mkdirSync(path.join(root,'src'),{recursive:true});
  fs.writeFileSync(path.join(root,'src','feature.js'),'new');
  const patch=new PatchService(db,root);
  const built=await patch.createPatchPackage({version:'1.2.1',files:['src/feature.js'],sqlMigrations:["DELETE FROM configuracoes WHERE chave='customizacao_tema'"],outputDir:root});
  await patch.applyPatch(built.outputPath);
  assert.deepEqual(service.getThemeConfig(),before);
});

function legacyInstall(name,saved) {
  const root=path.join(path.dirname(process.env.DB_PATH),name),app=path.join(root,'resources','app');
  fs.mkdirSync(path.join(app,'src','services'),{recursive:true});
  fs.mkdirSync(path.join(app,'node_modules','better-sqlite3'),{recursive:true});
  fs.writeFileSync(path.join(app,'package.json'),JSON.stringify({type:'module'}));
  fs.writeFileSync(path.join(app,'node_modules','better-sqlite3','index.js'),'module.exports=require('+JSON.stringify(require.resolve('better-sqlite3'))+');');
  const defaults={...structuredClone(DEFAULT_THEME_CONFIG),storeName:'Identidade da versão antiga',storeSubtitle:'Subtítulo antigo',storeSegment:'Segmento antigo',receiptFooter:'Rodapé de teste antigo',logoUrl:'logo-original.png',loginBgUrl:'fundo-original.jpg',colors:{...DEFAULT_THEME_CONFIG.colors,primary:'#abcdef',sidebarBg:'#123456'}};
  fs.writeFileSync(path.join(app,'src','services','customizationService.js'),'export const DEFAULT_THEME_CONFIG='+JSON.stringify(defaults)+';');
  const db=getDatabase(path.join(root,'pdv.db'));
  if(saved!==undefined)db.prepare("INSERT INTO configuracoes(chave,valor) VALUES('customizacao_tema',?)").run(saved);
  closeDatabase();
  return {root,defaults,execute:()=>spawnSync(process.execPath,[path.resolve('scripts/preserve_customization.cjs'),root],{encoding:'utf8',windowsHide:true,env:{...process.env,ELECTRON_RUN_AS_NODE:'1',DB_PATH:path.join(root,'pdv.db')},timeout:15000})};
}

test('pré-instalação preserva o padrão da versão antiga antes de atualizar código',()=>{
  const {root,defaults,execute}=legacyInstall('legacy-default');
  const result=execute();assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/PERSONALIZACAO_PRESERVADA/);
  const db=getDatabase(path.join(root,'pdv.db'));
  assert.deepEqual(new CustomizationService(db).getThemeConfig().storeName,defaults.storeName);
  assert.equal(new CustomizationService(db).getThemeConfig().storeSubtitle,defaults.storeSubtitle);
  assert.deepEqual(new CustomizationService(db).getThemeConfig(),defaults);
  assert.ok(fs.readdirSync(path.join(root,'backups')).some(name=>name.startsWith('pre-patch-personalizacao-')));
});

test('pré-instalação mantém nome salvo diferente do padrão e rejeita configuração corrompida',()=>{
  const saved={storeName:'Nome já existente',storeSubtitle:'',colors:{primary:'#000001'}};
  const install=legacyInstall('legacy-custom',JSON.stringify(saved));
  assert.equal(install.execute().status,0);
  let db=getDatabase(path.join(install.root,'pdv.db'));
  const preserved=new CustomizationService(db).getThemeConfig();
  assert.equal(preserved.storeName,saved.storeName);assert.equal(preserved.storeSubtitle,'');assert.equal(preserved.colors.primary,saved.colors.primary);
  closeDatabase();
  const invalid=legacyInstall('legacy-invalid','{invalid');
  assert.notEqual(invalid.execute().status,0);
  db=getDatabase(path.join(invalid.root,'pdv.db'));
  assert.equal(db.prepare("SELECT valor FROM configuracoes WHERE chave='customizacao_tema'").get().valor,'{invalid');
  assert.throws(()=>new CustomizationService(db).getThemeConfig(),/Não foi possível/);
});

test('patch preserva toda a personalização e os bytes de imagens e fontes, atualizando somente código e assets ausentes',async()=>{
  const db=getDatabase(':memory:'),base=path.join(path.dirname(process.env.DB_PATH),'all-customization');
  const target=path.join(base,'installed'),staging=path.join(base,'new-code');
  fs.mkdirSync(path.join(target,'public'),{recursive:true});fs.mkdirSync(path.join(staging,'public'),{recursive:true});
  const theme={...structuredClone(DEFAULT_THEME_CONFIG),storeName:'Marca fictícia de teste',storeSubtitle:'Slogan de teste',storeSegment:'Segmento de teste',receiptFooter:'Rodapé de teste',logoUrl:'logo.png',loginBgUrl:'fundo.jpg',extractedPalette:['#123456','#abcdef'],opcaoLegada:{tamanhoLogo:77,visivel:false},colors:{...DEFAULT_THEME_CONFIG.colors,primary:'#123456',cardBg:'#fffffe',appBg:'#fefefe',corLegada:'#000001'}};
  db.prepare("INSERT INTO configuracoes(chave,valor) VALUES('customizacao_tema',?)").run(JSON.stringify(theme));
  const files=['logo.png','fundo.jpg','marca.svg','fonte.woff2','favicon.ico'];
  const hashes={};const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  for(const name of files){fs.writeFileSync(path.join(target,'public',name),'personalizado '+name);fs.writeFileSync(path.join(staging,'public',name),'PADRAO NOVO '+name);hashes[name]=hash(path.join(target,'public',name));}
  fs.writeFileSync(path.join(staging,'public','novo.png'),'asset adicional');
  fs.writeFileSync(path.join(staging,'public','feature.js'),'codigo atualizado');
  fs.writeFileSync(path.join(target,'public','feature.js'),'codigo antigo');
  const builder=new PatchService(db,staging),applier=new PatchService(db,target);
  const pkg=await builder.createPatchPackage({version:'1.2.4',outputDir:base,sqlMigrations:["UPDATE configuracoes SET valor='{}' WHERE chave='customizacao_tema'"]});
  const applied=await applier.applyPatch(pkg.outputPath);
  assert.deepEqual(new CustomizationService(db).getThemeConfig(),theme);
  for(const name of files)assert.equal(hash(path.join(target,'public',name)),hashes[name],name);
  assert.equal(fs.readFileSync(path.join(target,'public','feature.js'),'utf8'),'codigo atualizado');
  assert.equal(fs.readFileSync(path.join(target,'public','novo.png'),'utf8'),'asset adicional');
  assert.equal(applied.arquivosPreservados,5);assert.equal(applied.arquivosModificados,2);
});
