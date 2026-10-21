import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import Database from 'better-sqlite3';
import { getDatabase } from '../src/config/database.js';
import { BackupService } from '../src/services/backupService.js';
import { PatchService } from '../src/services/patchService.js';
test('restauração incompatível preserva banco e imagens atuais',async()=>{
  const db=getDatabase();
  db.prepare("INSERT INTO categorias(nome) VALUES('Preservar')").run();
  const root=path.dirname(process.env.DB_PATH);
  fs.mkdirSync(process.env.UPLOAD_DIR,{recursive:true});
  fs.writeFileSync(path.join(process.env.UPLOAD_DIR,'original.txt'),'original');
  const incompatiblePath=path.join(root,'invalid.db');
  const incompatible=new Database(incompatiblePath);
  incompatible.exec('CREATE TABLE usuarios(id INTEGER PRIMARY KEY)');incompatible.close();
  const zip=new AdmZip();zip.addLocalFile(incompatiblePath,'','pdv.db');
  const archive=path.join(root,'invalid.pdvbackup');zip.writeZip(archive);
  await assert.rejects(()=>new BackupService().restoreBackup(archive),/incompatível/);
  assert.equal(getDatabase().prepare("SELECT COUNT(*) n FROM categorias WHERE nome='Preservar'").get().n,1);
  assert.equal(fs.readFileSync(path.join(process.env.UPLOAD_DIR,'original.txt'),'utf8'),'original');
});
test('rotação preserva ZIPs e arquivos não pertencentes à rotina',()=>{
  const service=new BackupService();
  const root=path.join(path.dirname(process.env.DB_PATH),'retention');service.setAutoBackupDir(root);
  for(const name of ['particular.zip','private.pdvbackup','Backup_Auto_3h_2026-10-03_01-00-00.pdvbackup'])fs.writeFileSync(path.join(root,name),'particular');
  for(const name of ['Backup_Auto_3h_2026-10-01_01-00-00.pdvbackup','Backup_Auto_3h_2026-10-02_01-00-00.pdvbackup']) {
    const zip=new AdmZip();zip.addFile('pdv.db',Buffer.from('test'));zip.addFile('backup_manifest.json',Buffer.from(JSON.stringify({app:'Dani Cristina Store • PDV & Gestão'})));zip.writeZip(path.join(root,name));
  }
  service.pruneOldAutoBackups(1);
  assert.ok(fs.existsSync(path.join(root,'particular.zip')));
  assert.ok(fs.existsSync(path.join(root,'private.pdvbackup')));
  assert.ok(fs.existsSync(path.join(root,'Backup_Auto_3h_2026-10-03_01-00-00.pdvbackup')));
  assert.equal(service.listAutoBackups().length,1);
});
test('falha após substituir banco e imagens recupera estado anterior',async()=>{
  const service=new BackupService(),db=getDatabase(),root=path.dirname(process.env.DB_PATH);
  fs.mkdirSync(process.env.UPLOAD_DIR,{recursive:true});
  const existing=path.join(process.env.UPLOAD_DIR,'image.webp'),added=path.join(process.env.UPLOAD_DIR,'new.webp');
  fs.writeFileSync(existing,'arquivado');fs.writeFileSync(added,'novo');
  const backup=path.join(root,'valid.pdvbackup');await service.generateBackup(backup);
  fs.unlinkSync(added);fs.writeFileSync(existing,'atual');
  db.prepare("INSERT INTO categorias(nome) VALUES('Estado atual')").run();
  const copy=service._copyDirRecursive;let failed=false;
  service._copyDirRecursive=function(src,dest){
    copy.call(this,src,dest);
    if(!failed && src.endsWith(path.join('incoming','uploads'))){failed=true;throw new Error('Falha de cópia injetada');}
  };
  await assert.rejects(()=>service.restoreBackup(backup),/Falha de cópia injetada/);
  assert.equal(getDatabase().prepare("SELECT COUNT(*) n FROM categorias WHERE nome='Estado atual'").get().n,1);
  assert.equal(fs.readFileSync(existing,'utf8'),'atual');assert.equal(fs.existsSync(added),false);
});
test('patch verifica hash e arquivos ausentes; backup inclui WAL',async()=>{
  const db=getDatabase();db.pragma('wal_autocheckpoint=0');
  db.prepare("INSERT INTO categorias(nome) VALUES('WAL snapshot')").run();
  const app=path.join(path.dirname(process.env.DB_PATH),'app');fs.mkdirSync(path.join(app,'src'),{recursive:true});
  fs.writeFileSync(path.join(app,'src','feature.js'),'new');
  const service=new PatchService(db,app);
  const built=await service.createPatchPackage({version:'1.2.0',files:['src/feature.js'],outputDir:path.dirname(process.env.DB_PATH)});
  const zip=new AdmZip(built.outputPath),manifest=JSON.parse(zip.readAsText('patch.json'));
  manifest.files[0].sha256='0'.repeat(64);zip.updateFile('patch.json',Buffer.from(JSON.stringify(manifest)));
  const tampered=path.join(app,'tampered.phypatch');zip.writeZip(tampered);
  await assert.rejects(()=>service.inspectPatch(tampered),/Integridade/);
  zip.deleteFile('src/feature.js');zip.writeZip(tampered);
  await assert.rejects(()=>service.inspectPatch(tampered),/ausente/);
  const backup=await service._createPrePatchBackup('1.2.0');
  const copy=new Database(backup.caminho,{readonly:true});
  assert.equal(copy.prepare("SELECT COUNT(*) n FROM categorias WHERE nome='WAL snapshot'").get().n,1);copy.close();
});
test('falha SQL no patch preserva código e dados',async()=>{
  const db=getDatabase();
  const app=path.join(path.dirname(process.env.DB_PATH),'rollback-app');fs.mkdirSync(path.join(app,'src'),{recursive:true});
  const target=path.join(app,'src','feature.js');fs.writeFileSync(target,'new');
  const service=new PatchService(db,app);
  const built=await service.createPatchPackage({version:'1.2.0',files:['src/feature.js'],sqlMigrations:["INSERT INTO categorias(nome) VALUES('Rollback SQL')",'INVALID SQL'],outputDir:app});
  fs.writeFileSync(target,'old');
  await assert.rejects(()=>service.applyPatch(built.outputPath,1),/Falha ao aplicar/);
  assert.equal(fs.readFileSync(target,'utf8'),'old');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM categorias WHERE nome='Rollback SQL'").get().n,0);
});
test('falha após escrita de código recupera arquivos e transação',async()=>{
  const db=getDatabase(),app=path.join(path.dirname(process.env.DB_PATH),'late-failure');
  fs.mkdirSync(path.join(app,'src'),{recursive:true});
  const file=path.join(app,'src','feature.js');fs.writeFileSync(file,'novo');
  const service=new PatchService(db,app);
  const built=await service.createPatchPackage({version:'1.3.0',files:['src/feature.js'],sqlMigrations:["INSERT INTO categorias(nome) VALUES('Não persistir')"],outputDir:app});
  fs.writeFileSync(file,'original');
  db.exec("CREATE TRIGGER fail_patch BEFORE INSERT ON patch_historico BEGIN SELECT RAISE(ABORT,'Falha injetada'); END;");
  try { await assert.rejects(()=>service.applyPatch(built.outputPath,1),/Falha injetada/); }
  finally {db.exec('DROP TRIGGER fail_patch');}
  assert.equal(fs.readFileSync(file,'utf8'),'original');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM categorias WHERE nome='Não persistir'").get().n,0);
  const archive=fs.readdirSync(service.backupsDir).find(name=>name.includes('v1.3.0')&&name.endsWith('.code.zip'));
  assert.equal(new AdmZip(path.join(service.backupsDir,archive)).readAsText('src/feature.js'),'original');
});
