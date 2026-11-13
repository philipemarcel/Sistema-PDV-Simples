import { containedPath, validateArchive } from '../utils/archive.js';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import { fileURLToPath } from 'url';
import { getDatabase } from '../config/database.js';
import { ENV } from '../config/env.js';
import { CustomizationService } from './customizationService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Serviço de Gerenciamento, Criação e Aplicação de Patches Incrementais
 * Garante atualizações ultra-leves sem perda de dados do banco SQLite ou personalização.
 */
export class PatchService {
  constructor(db = null, customAppRoot = null) {
    this._db = db;
    this.getDb = () => this._db || getDatabase();

    // Determina a raiz dos arquivos de código da aplicação
    if (customAppRoot) {
      this.appRoot = path.resolve(customAppRoot);
    } else if (process.versions?.electron) {
      try {
        const electron = global.require ? global.require('electron') : null;
        if (electron?.app?.isPackaged) {
          this.appRoot = path.join(path.dirname(process.execPath), 'resources', 'app');
        } else {
          this.appRoot = path.resolve(__dirname, '../../');
        }
      } catch (e) {
        this.appRoot = path.resolve(__dirname, '../../');
      }
    } else {
      this.appRoot = path.resolve(__dirname, '../../');
    }

    this.baseDataDir = path.resolve(process.env.DB_PATH ? path.dirname(process.env.DB_PATH) : this.appRoot);
    this.dbPath = path.resolve(process.env.DB_PATH || path.join(this.baseDataDir, 'pdv.db'));
    this.uploadsDir = path.resolve(process.env.UPLOAD_DIR || path.join(this.baseDataDir, 'uploads'));
    this.backupsDir = path.resolve(this.baseDataDir, 'backups');

    if (db !== false) {
      this._ensureTables();
    }
  }

  /**
   * Garante a tabela de histórico de patches no SQLite
   */
  _ensureTables() {
    try {
      const db = this.getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS patch_historico (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          patch_id TEXT NOT NULL,
          versao TEXT NOT NULL,
          descricao TEXT,
          arquivos_modificados INTEGER DEFAULT 0,
          aplicado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
          usuario_id INTEGER,
          sucesso INTEGER DEFAULT 1,
          backup_criado TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_patch_historico_versao ON patch_historico(versao);
      `);
    } catch (err) {
      console.error('[PATCH SERVICE] Erro ao inicializar tabela patch_historico:', err.message);
    }
  }

  /**
   * Calcula o hash SHA-256 de um buffer ou arquivo
   */
  _calcSha256(content) {
    const hash = crypto.createHash('sha256');
    hash.update(content);
    return hash.digest('hex');
  }

  /**
   * Gera um pacote de patch (.phypatch / zip) contendo apenas os arquivos de código modificados
   * @param {object} options
   * @param {string} options.version Nova versão (ex: '1.1.0')
   * @param {string} options.description Descrição das melhorias do patch
   * @param {string[]} [options.files] Lista de caminhos relativos de arquivos para empacotar
   * @param {string[]} [options.sqlMigrations] Lista de comandos SQL a executar na aplicação
   * @param {string} [options.outputDir] Pasta onde o arquivo do patch será gravado
   * @param {string} [options.outputName] Nome do arquivo final (ex: 'patch-v1.1.0.phypatch')
   */
  async createPatchPackage(options = {}) {
    const version = options.version || '1.1.0';
    const description = options.description || 'Atualização incremental de código e correções do PDV';
    const sqlMigrations = Array.isArray(options.sqlMigrations) ? options.sqlMigrations : [];
    const patchId = `PATCH-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    const outputDir = path.resolve(options.outputDir || path.join(this.appRoot, 'dist', 'patches'));
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const outputName = options.outputName || `patch-v${version.replace(/[^0-9.]/g, '') || '1.1.0'}.phypatch`;
    const outputPath = path.join(outputDir, outputName);

    // Lista de arquivos a incluir
    let filesToInclude = options.files;
    if (!filesToInclude || filesToInclude.length === 0) {
      filesToInclude = this._collectDefaultPatchFiles();
    }

    const zip = new AdmZip();
    const manifestFiles = [];

    // Empacota os arquivos filtrados e calcula hashes
    for (const relPath of filesToInclude) {
      const normalizedRel = relPath.split(String.fromCharCode(92)).join('/');
      const fullPath = this._safeTarget(normalizedRel);

      if (!fs.existsSync(fullPath)) {
        console.warn(`[PATCH_BUILD] Arquivo ignorado (não encontrado): ${fullPath}`);
        continue;
      }

      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;

      // Segurança: NUNCA inclui bancos de dados SQLite ou pastas de dados do usuário no patch
      if (normalizedRel.endsWith('.db') || normalizedRel.endsWith('.sqlite') || normalizedRel.startsWith('uploads/')) {
        console.warn(`[PATCH_BUILD] Arquivo de dados/uploads bloqueado por segurança: ${normalizedRel}`);
        continue;
      }

      let buffer = fs.readFileSync(fullPath);
      if (normalizedRel === 'package.json') {
        try {
          const pkgObj = JSON.parse(buffer.toString('utf8'));
          pkgObj.version = version;
          buffer = Buffer.from(JSON.stringify(pkgObj, null, 2) + '\n', 'utf8');
        } catch (e) { }
      }
      const sha256 = this._calcSha256(buffer);

      manifestFiles.push({
        path: normalizedRel,
        sha256,
        size: buffer.length
      });

      // Adiciona ao zip mantendo a estrutura de diretórios
      zip.addFile(normalizedRel, buffer);
    }

    // Cria o Manifesto Oficial do Patch
    const manifest = {
      patchId,
      version,
      targetApp: 'PDV Simples Phystems',
      description,
      createdAt: new Date().toISOString(),
      filesCount: manifestFiles.length,
      files: manifestFiles,
      sqlMigrations,
      requiresRestart: true
    };

    zip.addFile('patch.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8'));

    // Grava o arquivo .phypatch
    zip.writeZip(outputPath);
    const finalStat = fs.statSync(outputPath);

    return {
      sucesso: true,
      patchId,
      version,
      outputPath,
      tamanhoBytes: finalStat.size,
      tamanhoFormatado: `${(finalStat.size / 1024).toFixed(1)} KB`,
      arquivosCount: manifestFiles.length,
      manifesto: manifest
    };
  }

  /**
   * Coleta automaticamente os arquivos de código para o patch padrão (excluindo electron e dados)
   */
  _collectDefaultPatchFiles() {
    const collected = [];
    const targets = ['public', 'src', 'vendor', 'main.js', 'preload.cjs', 'package.json'];

    for (const target of targets) {
      const full = path.join(this.appRoot, target);
      if (!fs.existsSync(full)) continue;

      const stat = fs.statSync(full);
      if (stat.isFile()) {
        collected.push(target);
      } else if (stat.isDirectory()) {
        this._scanDirRecursive(full, this.appRoot, collected);
      }
    }

    return collected;
  }

  _scanDirRecursive(dir, base, list) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.relative(base, fullPath).replace(/\\/g, '/');

      // Pula temporários, git, dist, node_modules, bancos e uploads
      if (
        entry.name.startsWith('.') ||
        entry.name === 'node_modules' ||
        entry.name === 'dist' ||
        entry.name === 'uploads' ||
        entry.name.endsWith('.db') ||
        entry.name.endsWith('.sqlite') ||
        entry.name.endsWith('.backup') ||
        /^(?:.*_ref|ref_.*)\.(?:png|jpg)$/i.test(entry.name)
      ) {
        continue;
      }

      if (entry.isDirectory()) {
        this._scanDirRecursive(fullPath, base, list);
      } else if (entry.isFile()) {
        list.push(relPath);
      }
    }
  }

  /**
   * Inspeciona um arquivo de patch e valida sua integridade sem aplicar
   * @param {string} patchFilePath Caminho do arquivo .phypatch ou .zip
   */
  _readValidatedPatch(patchFilePath) {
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
      const name = String(file.path || '').split(String.fromCharCode(92)).join('/');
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
    const normalized = name.split(String.fromCharCode(92)).join('/');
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

  _preserveExistingAsset(name) {
    return /^public\//i.test(name) && /\.(?:png|jpe?g|webp|gif|svg|ico|bmp|avif|woff2?|ttf|otf)$/i.test(name);
  }

  async applyPatch(patchFilePath, usuarioId = null) {
    if (this._applying) throw new Error('Uma atualização já está em andamento.');
    const {zip,manifest} = this._readValidatedPatch(patchFilePath);
    this._applying = true;
    const previousFiles = [];
    let backup;
    try {
      backup = await this._createPrePatchBackup(manifest.version, manifest.files);
      const db = this.getDb();
      // File changes and SQL share one failure boundary; SQL rolls back on any error.
      db.transaction(() => {
        new CustomizationService(db,path.join(this.uploadsDir,'customizacao')).getThemeConfig();
        const theme = db.prepare("SELECT valor,atualizado_em FROM configuracoes WHERE chave='customizacao_tema'").get();
        for (const sql of manifest.sqlMigrations || []) {
          if (/\b(?:BEGIN|END|COMMIT|ROLLBACK|VACUUM|ATTACH|DETACH|PRAGMA)\b/i.test(sql)) throw new Error('Migração não transacional proibida.');
          db.exec(sql);
          if (!db.inTransaction) throw new Error('A migração encerrou a transação.');
        }
        // Migrações de código não redefinem textos, cores nem imagens da loja.
        db.prepare(`INSERT INTO configuracoes(chave,valor,atualizado_em) VALUES('customizacao_tema',?,?)
          ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_em=excluded.atualizado_em`).run(theme.valor,theme.atualizado_em);
        for (const file of manifest.files) {
          const target = this._safeTarget(file.path);
          if (this._preserveExistingAsset(file.path) && fs.existsSync(target)) continue;
          previousFiles.push({target,content:fs.existsSync(target)?fs.readFileSync(target):null});
          fs.mkdirSync(path.dirname(target),{recursive:true});
          fs.writeFileSync(target,zip.getEntry(file.path).getData());
        }
        if (db.pragma('foreign_key_check').length) throw new Error('A atualização gerou vínculos inválidos no banco.');
        db.prepare('INSERT INTO patch_historico(patch_id,versao,descricao,arquivos_modificados,usuario_id,sucesso,backup_criado) VALUES(?,?,?,?,?,1,?)').run(manifest.patchId,manifest.version,manifest.description || '',previousFiles.length,usuarioId,backup.caminho);
        db.prepare("INSERT INTO configuracoes(chave,valor) VALUES('sistema_versao',?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_em=CURRENT_TIMESTAMP").run(manifest.version);
      })();
      return {sucesso:true,versao:manifest.version,patchId:manifest.patchId,descricao:manifest.description,arquivosModificados:previousFiles.length,arquivosPreservados:manifest.files.length-previousFiles.length,backupCriado:backup.caminho,requiresRestart:true};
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

  async _createPrePatchBackup(versionTarget, files = []) {
    fs.mkdirSync(this.backupsDir,{recursive:true});
    const safeVersion = String(versionTarget).replace(/[^a-zA-Z0-9.-]/g,'_');
    const filename = 'pre-patch-v' + safeVersion + '-' + Date.now() + '.db';
    const destination = path.join(this.backupsDir,filename);
    await this.getDb().backup(destination);
    const codeArchive = new AdmZip();
    const originalFiles = [];
    for (const file of files) {
      const target = this._safeTarget(file.path);
      const existed = fs.existsSync(target);
      originalFiles.push({path:file.path,existed});
      if (existed) codeArchive.addFile(file.path,fs.readFileSync(target));
    }
    codeArchive.addFile('recovery.json',Buffer.from(JSON.stringify({database:filename,files:originalFiles},null,2)));
    const codePath = destination.replace(/\.db$/,'.code.zip');
    codeArchive.writeZip(codePath);
    return {sucesso:true,caminho:destination,nome:filename,arquivos:codePath};
  }

  /**
   * Retorna o histórico de patches já aplicados
   */
  getPatchHistory() {
    try {
      const db = this.getDb();
      return db.prepare(`
        SELECT p.*, u.nome as usuario_nome
        FROM patch_historico p
        LEFT JOIN usuarios u ON p.usuario_id = u.id
        ORDER BY p.id DESC
      `).all();
    } catch (err) {
      console.error('[PATCH] Erro ao buscar histórico:', err);
      return [];
    }
  }

  /**
   * Retorna informações da versão atual do software
   */
  getCurrentVersionInfo() {
    let pkgVersion = '1.0.0';
    try {
      const pkgPath = path.join(this.appRoot, 'package.json');
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
        pkgVersion = pkg.version || '1.0.0';
      }
    } catch (e) {}

    let dbVersion = null;
    try {
      const row = this.getDb().prepare("SELECT valor FROM configuracoes WHERE chave = 'sistema_versao'").get();
      if (row) dbVersion = row.valor;
    } catch (e) {}

    const history = this.getPatchHistory();
    const lastPatch = history.length > 0 ? history[0] : null;

    return {
      version: dbVersion || lastPatch?.versao || pkgVersion,
      pkgVersion,
      lastPatchDate: lastPatch?.aplicado_em || null,
      totalPatchesInstalled: history.filter(p => p.sucesso === 1).length,
      history
    };
  }
}
