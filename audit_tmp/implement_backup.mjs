import fs from 'node:fs';
const file='src/services/backupService.js';
let source=fs.readFileSync(file,'utf8');
source=source.replace("import { getDatabase, closeDatabase }", "import { getDatabase, closeDatabase, openDatabaseFile }");
source="import { extractArchive } from '../utils/archive.js';\nimport { getAppVersion } from '../config/version.js';\n"+source;
source=source.replace('const db = getDatabase();','const db = this.getDb();');
source=source.replace("version: '1.0.0'",'version: getAppVersion()');
const start=source.indexOf('  async restoreBackup('),end=source.indexOf('  /**',start);
const restore=String.raw`  async restoreBackup(backupFilePath) {
    if (!backupFilePath || !fs.existsSync(backupFilePath)) throw new Error('Arquivo de backup não encontrado ou inválido.');
    if (this._restoring) throw new Error('Uma restauração já está em andamento.');
    this._restoring = true;
    const temp = fs.mkdtempSync(path.join(os.tmpdir(),'pdv-restore-'));
    const activeDb = this.getDbPath(), activeUploads = this.getUploadsDir();
    const recoveryDb = path.join(temp,'previous.db');
    const recoveryUploads = path.join(temp,'previous-uploads');
    const uploadsExisted = fs.existsSync(activeUploads);
    let replaced = false;
    let prepared = null;
    try {
      const incoming = path.join(temp,'incoming');
      extractArchive(new AdmZip(backupFilePath),incoming);
      const candidate = path.join(incoming,'pdv.db');
      if (!fs.existsSync(candidate)) throw new Error('Backup inválido: pdv.db ausente.');
      prepared = openDatabaseFile(candidate);
      prepared.close(); prepared = null;
      const manifestPath = path.join(incoming,'backup_manifest.json');
      const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath,'utf8')) : null;
      await this.getDb().backup(recoveryDb);
      this._copyDirRecursive(activeUploads,recoveryUploads);
      // Keep a persistent, complete recovery archive before replacing anything.
      const recoveryDir = path.join(path.dirname(activeDb),'backups','restauracoes');
      fs.mkdirSync(recoveryDir,{recursive:true});
      const recoveryPath = path.join(recoveryDir,'Antes_Restauracao_' + Date.now() + '.pdvbackup');
      const recoveryZip = new AdmZip();
      recoveryZip.addLocalFile(recoveryDb,'','pdv.db');
      if (uploadsExisted) recoveryZip.addLocalFolder(recoveryUploads,'uploads');
      recoveryZip.addFile('backup_manifest.json',Buffer.from(JSON.stringify({app:'Dani Cristina Store • PDV & Gestão',version:getAppVersion(),createdAt:new Date().toISOString(),purpose:'pre-restore'})));
      recoveryZip.writeZip(recoveryPath);
      if (this._db) { this._db.close(); this._db = null; }
      closeDatabase();
      for (const suffix of ['-wal','-shm']) if (fs.existsSync(activeDb+suffix)) fs.unlinkSync(activeDb+suffix);
      replaced = true;
      fs.copyFileSync(candidate,activeDb);
      const incomingUploads = path.join(incoming,'uploads');
      if (uploadsExisted) {
        // Move only this explicitly configured upload directory into our staging area.
        fs.cpSync(activeUploads,path.join(temp,'upload-swap'),{recursive:true});
      }
      if (fs.existsSync(incomingUploads)) {
        // Files not present in an older backup remain available for historical references.
        this._copyDirRecursive(incomingUploads,activeUploads);
      }
      getDatabase();
      CategoryService.clearCache();
      return {sucesso:true,mensagem:'Backup restaurado com sucesso!',manifesto:manifest,backupAnterior:recoveryPath};
    } catch (error) {
      if (replaced) {
        closeDatabase();
        for (const suffix of ['-wal','-shm']) if (fs.existsSync(activeDb+suffix)) fs.unlinkSync(activeDb+suffix);
        fs.copyFileSync(recoveryDb,activeDb);
        this._copyDirRecursive(recoveryUploads,activeUploads);
        getDatabase();
        CategoryService.clearCache();
      }
      throw new Error('Falha ao restaurar backup: ' + error.message);
    } finally {
      if (prepared?.open) prepared.close();
      this._restoring = false;
      fs.rmSync(temp,{recursive:true,force:true});
    }
  }

  getRoutineConfig() {
    const defaults = {intervalo_horas:3,horario_diario:'22:00',backup_ao_fechar:1,max_arquivos_retencao:30};
    const row = this.getDb().prepare("SELECT valor FROM configuracoes WHERE chave = 'config_backup_rotina'").get();
    try { return {...defaults,...JSON.parse(row?.valor || '{}')}; } catch { return defaults; }
  }

`;
source=source.slice(0,start)+restore+source.slice(end);
source=source.replace("let prefix = 'Backup_Auto_3h';", "let prefix = 'Backup_Auto_' + (/^\\d+H$/i.test(tipo) ? tipo.toLowerCase() : this.getRoutineConfig().intervalo_horas + 'h');");
source=source.replace('this.pruneOldAutoBackups(30);','this.pruneOldAutoBackups(this.getRoutineConfig().max_arquivos_retencao);');
source=source.replace("if (!file.endsWith('.pdvbackup') && !file.endsWith('.zip')) continue;", "if (!/^Backup_(?:Auto_(?:\\d+h|Manual)|Fechamento|Diario)_\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}\\.pdvbackup$/.test(file)) continue;");
source=source.replace('  pruneOldAutoBackups(maxKeep = 30) {','  pruneOldAutoBackups(maxKeep = 30) {\n    maxKeep = Math.max(1, Math.floor(Number(maxKeep) || 30));');
source=source.replace('intervaloHoras: 3,\n      aoFechar: true,', 'intervaloHoras: this.getRoutineConfig().intervalo_horas,\n      aoFechar: Boolean(this.getRoutineConfig().backup_ao_fechar),\n      horarioDiario: this.getRoutineConfig().horario_diario,\n      retencaoMaxima: this.getRoutineConfig().max_arquivos_retencao,');
source=source.replace("if (tipo === 'FECHAMENTO') {", "if (tipo === 'DIARIO') {\n      prefix = 'Backup_Diario';\n    } else if (tipo === 'FECHAMENTO') {");
fs.writeFileSync(file,source);
