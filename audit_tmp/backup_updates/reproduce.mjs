import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';
import AdmZip from 'adm-zip';

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DB_PATH = path.join(root, 'live.db');
process.env.UPLOAD_DIR = path.join(root, 'uploads');
const { PatchService } = await import('../../src/services/patchService.js');
const { BackupService } = await import('../../src/services/backupService.js');
const results = { runtime: process.version, abi: process.versions.modules };
const db = new Database(process.env.DB_PATH);
db.pragma('journal_mode=WAL');
db.pragma('wal_autocheckpoint=0');
db.exec('CREATE TABLE example (n INTEGER); CREATE TABLE configuracoes (chave TEXT UNIQUE, valor TEXT, atualizado_em TEXT)');
db.pragma('wal_checkpoint(TRUNCATE)');
db.exec('INSERT INTO example VALUES (123)');
const app = path.join(root, 'app');
fs.mkdirSync(path.join(app, 'src'), { recursive: true });
const code = path.join(app, 'src', 'demo.js');
fs.writeFileSync(code, 'old');
const svc = new PatchService(db, app);
const backup = await svc._createPrePatchBackup('audit');
const snap = new Database(backup.caminho, { readonly: true });
results.walBackup = { liveRows: db.prepare('SELECT COUNT(*) n FROM example').get().n, backupRows: snap.prepare('SELECT COUNT(*) n FROM example').get().n, backupExists: fs.existsSync(backup.caminho) };
snap.close();

function makePatch(id, files, payloads, migrations=[]) {
  const zip = new AdmZip();
  zip.addFile('patch.json', Buffer.from(JSON.stringify({patchId:id,version:'99.0.0',description:'audit',files,sqlMigrations:migrations,requiresRestart:true})));
  for (const [name, data] of Object.entries(payloads)) zip.addFile(name, Buffer.from(data));
  const target = path.join(root, id+'.phypatch');
  zip.writeZip(target);
  return target;
}
const mismatch = makePatch('hash-mismatch',[{path:'src/demo.js',sha256:'0'.repeat(64),size:1}],{'src/demo.js':'altered payload'});
results.hashInspection = (await svc.inspectPatch(mismatch)).valido;
results.hashApply = await svc.applyPatch(mismatch);
results.hashPayloadOnDisk = fs.readFileSync(code,'utf8');
const missing = makePatch('missing-entry',[{path:'src/not-there.js',sha256:'0'.repeat(64),size:1}],{});
results.missingInspection = (await svc.inspectPatch(missing)).valido;
results.missingApply = await svc.applyPatch(missing);
const broken = makePatch('broken-migration',[{path:'src/demo.js',sha256:'0'.repeat(64),size:1}],{'src/demo.js':'new before SQL failure'},['INVALID SQL']);
try { await svc.applyPatch(broken); } catch(e) { results.partialFailure = {error:e.message,codeAfter:fs.readFileSync(code,'utf8')}; }

const autoDir = path.join(root, 'auto');
fs.mkdirSync(autoDir,{recursive:true});
fs.writeFileSync(path.join(autoDir,'personal_documents.zip'),'unrelated');
fs.writeFileSync(path.join(autoDir,'Backup_Auto_3h.pdvbackup'),'backup');
fs.utimesSync(path.join(autoDir,'personal_documents.zip'),new Date(2000,0,1),new Date(2000,0,1));
const bsvc = new BackupService(db);
bsvc.getAutoBackupDir=()=>autoDir;
bsvc.pruneOldAutoBackups(1);
results.retentionDeletedUnrelatedZip = !fs.existsSync(path.join(autoDir,'personal_documents.zip'));
db.close();
fs.writeFileSync(path.join(root,'results.json'),JSON.stringify(results,null,2));
