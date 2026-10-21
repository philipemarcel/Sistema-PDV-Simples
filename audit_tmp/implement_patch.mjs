import fs from 'node:fs';
let source=fs.readFileSync('src/services/patchService.js','utf8');
source="import { containedPath, validateArchive } from '../utils/archive.js';\n"+source;
const start=source.indexOf('  async inspectPatch('),end=source.indexOf('  /**\n   * Retorna o histórico',start);
const replacement=String.raw`  _readValidatedPatch(patchFilePath) {
    if (!fs.existsSync(patchFilePath)) throw new Error('Arquivo de patch não encontrado.');
    const zip = new AdmZip(patchFilePath);
    validateArchive(zip);
    const manifestEntry = zip.getEntry('patch.json');
    if (!manifestEntry) throw new Error('Pacote inválido: patch.json ausente.');
    const manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
    if (!manifest.patchId || typeof manifest.version !== 'string' || !Array.isArray(manifest.files) || !manifest.files.length) throw new Error('Estrutura de manifesto inválida ou patch vazio.');
    if (manifest.sqlMigrations !== undefined && (!Array.isArray(manifest.sqlMigrations) || manifest.sqlMigrations.some(sql=>typeof sql !== 'string' || !sql.trim()))) throw new Error('Migrações inválidas.');
    const declared = new Set(['patch.json']);
    for (const file of manifest.files) {
      const name = String(file.path || '').replace(/\\/g,'/');
      this._safeTarget(name);
      if (declared.has(name.toLowerCase())) throw new Error('Arquivo duplicado no manifesto.');
      const entry = zip.getEntry(name);
      if (!entry || entry.isDirectory) throw new Error('Arquivo ausente no pacote: ' + name);
      const content = entry.getData();
      if (!Number.isSafeInteger(file.size) || file.size !== content.length || typeof file.sha256 !== 'string' || this._calcSha256(content) !== file.sha256.toLowerCase()) throw new Error('Integridade inválida: ' + name);
      declared.add(name.toLowerCase());
      file.path = name;
    }
    for (const entry of zip.getEntries()) if (!entry.isDirectory && !declared.has(entry.entryName.toLowerCase())) throw new Error('Arquivo não declarado no manifesto: ' + entry.entryName);
    return {zip,manifest};
  }

  _safeTarget(name) {
    const normalized = name.replace(/\\/g,'/');
    if (!/^(?:src\/|public\/|vendor\/|main\.js$|preload\.cjs$|preload\.js$|package\.json$)/i.test(normalized) || /\.(?:db|sqlite|pdvbackup|backup)$/i.test(normalized) || normalized.split('/').some(part=>part.startsWith('.'))) throw new Error('Caminho protegido no patch: ' + name);
    const target = containedPath(this.appRoot,normalized);
    let ancestor = target;
    while (ancestor !== this.appRoot) {
      if (fs.existsSync(ancestor) && fs.lstatSync(ancestor).isSymbolicLink()) throw new Error('Destino de patch contém link simbólico.');
      ancestor = path.dirname(ancestor);
    }
    return target;
  }

  async inspectPatch(patchFilePath) {
    const {manifest} = this._readValidatedPatch(patchFilePath);
    const size = fs.statSync(patchFilePath).size;
    return {valido:true,patchId:manifest.patchId,version:manifest.version,description:manifest.description || '',createdAt:manifest.createdAt,arquivosCount:manifest.files.length,sqlMigrationsCount:(manifest.sqlMigrations || []).length,tamanhoBytes:size,tamanhoFormatado:(size/1024).toFixed(1)+' KB',manifesto:manifest};
  }

  async applyPatch(patchFilePath, usuarioId = null) {
    if (this._applying) throw new Error('Uma atualização já está em andamento.');
    const {zip,manifest} = this._readValidatedPatch(patchFilePath);
    this._applying = true;
    const previousFiles = [];
    let backup;
    try {
      backup = await this._createPrePatchBackup(manifest.version);
      const db = this.getDb();
      // File changes and SQL share one failure boundary; SQL rolls back on any error.
      db.transaction(() => {
        for (const sql of manifest.sqlMigrations || []) {
          if (/\b(?:COMMIT|ROLLBACK|VACUUM|ATTACH|DETACH|PRAGMA)\b/i.test(sql)) throw new Error('Migração não transacional proibida.');
          db.exec(sql);
          if (!db.inTransaction) throw new Error('A migração encerrou a transação.');
        }
        for (const file of manifest.files) {
          const target = this._safeTarget(file.path);
          previousFiles.push({target,content:fs.existsSync(target)?fs.readFileSync(target):null});
          fs.mkdirSync(path.dirname(target),{recursive:true});
          fs.writeFileSync(target,zip.getEntry(file.path).getData());
        }
        if (db.pragma('foreign_key_check').length) throw new Error('A atualização gerou vínculos inválidos no banco.');
        db.prepare('INSERT INTO patch_historico(patch_id,versao,descricao,arquivos_modificados,usuario_id,sucesso,backup_criado) VALUES(?,?,?,?,?,1,?)').run(manifest.patchId,manifest.version,manifest.description || '',manifest.files.length,usuarioId,backup.caminho);
        db.prepare("INSERT INTO configuracoes(chave,valor) VALUES('sistema_versao',?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_em=CURRENT_TIMESTAMP").run(manifest.version);
      })();
      return {sucesso:true,versao:manifest.version,patchId:manifest.patchId,descricao:manifest.description,arquivosModificados:manifest.files.length,backupCriado:backup.caminho,requiresRestart:true};
    } catch (error) {
      const recoveryErrors = [];
      for (const file of previousFiles.reverse()) {
        try {
          if (file.content === null) { if (fs.existsSync(file.target)) fs.unlinkSync(file.target); }
          else fs.writeFileSync(file.target,file.content);
        } catch (recoveryError) { recoveryErrors.push(recoveryError.message); }
      }
      const suffix = recoveryErrors.length ? ' Falha na recuperação de arquivos: ' + recoveryErrors.join('; ') : ' Alterações revertidas.';
      throw new Error('Falha ao aplicar patch: ' + error.message + suffix);
    } finally {
      this._applying = false;
    }
  }

  async _createPrePatchBackup(versionTarget) {
    fs.mkdirSync(this.backupsDir,{recursive:true});
    const safeVersion = String(versionTarget).replace(/[^a-zA-Z0-9.-]/g,'_');
    const filename = 'pre-patch-v' + safeVersion + '-' + Date.now() + '.db';
    const destination = path.join(this.backupsDir,filename);
    await this.getDb().backup(destination);
    return {sucesso:true,caminho:destination,nome:filename};
  }

`;
if(start<0||end<0)throw new Error('Patch anchors missing');
source=source.slice(0,start)+replacement+source.slice(end);
source=source.replace("const normalizedRel = relPath.replace(/\\\\/g, '/').replace(/^\\/+/, '');", "const normalizedRel = relPath.replace(/\\\\/g, '/');");
source=source.replace('const fullPath = path.join(this.appRoot, normalizedRel);','const fullPath = this._safeTarget(normalizedRel);');
source=source.replace("entry.name.endsWith('.sqlite')", "entry.name.endsWith('.sqlite') ||\n        entry.name.endsWith('.backup') ||\n        /^(?:.*_ref|ref_.*)\\.(?:png|jpg)$/i.test(entry.name)");
source=source.replace("const targets = ['public', 'src', 'vendor', 'main.js', 'preload.cjs', 'preload.js', 'package.json'];", "const targets = ['public', 'src', 'vendor', 'main.js', 'preload.cjs', 'package.json'];");
fs.writeFileSync('src/services/patchService.js',source);
