import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import { fileURLToPath } from 'url';
import { getDatabase } from '../config/database.js';
import { ENV } from '../config/env.js';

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

    this._ensureTables();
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
      const normalizedRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
      const fullPath = path.join(this.appRoot, normalizedRel);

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

      const buffer = fs.readFileSync(fullPath);
      const sha256 = this._calcSha256(buffer);

      manifestFiles.push({
        path: normalizedRel,
        sha256,
        size: stat.size
      });

      // Adiciona ao zip mantendo a estrutura de diretórios
      const zipDir = path.posix.dirname(normalizedRel);
      zip.addFile(normalizedRel, buffer);
    }

    // Cria o Manifesto Oficial do Patch
    const manifest = {
      patchId,
      version,
      targetApp: 'Dani Cristina PDV',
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
    const targets = ['public', 'src', 'vendor', 'main.js', 'preload.cjs', 'preload.js', 'package.json'];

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
        entry.name.endsWith('.sqlite')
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
  async inspectPatch(patchFilePath) {
    if (!fs.existsSync(patchFilePath)) {
      throw new Error(`Arquivo de patch não encontrado em: ${patchFilePath}`);
    }

    const zip = new AdmZip(patchFilePath);
    const manifestEntry = zip.getEntry('patch.json');
    if (!manifestEntry) {
      throw new Error('Arquivo de atualização inválido: patch.json não foi encontrado no pacote.');
    }

    let manifest;
    try {
      const manifestJson = zip.readAsText(manifestEntry);
      manifest = JSON.parse(manifestJson);
    } catch (e) {
      throw new Error('Falha ao decodificar manifesto patch.json do pacote.');
    }

    if (!manifest.version || !Array.isArray(manifest.files)) {
      throw new Error('Estrutura de manifesto do patch corrompida.');
    }

    // Validação de segurança: verifica se há tentativas de sobrescrever banco de dados ou arquivos protegidos
    for (const f of manifest.files) {
      const norm = (f.path || '').replace(/\\/g, '/');
      if (
        norm.startsWith('../') ||
        norm.includes('/../') ||
        norm.startsWith('/') ||
        norm.endsWith('.db') ||
        norm.endsWith('.sqlite') ||
        norm.startsWith('uploads/')
      ) {
        throw new Error(`Tentativa de violação de segurança detectada no patch: caminho proibido '${norm}'.`);
      }
    }

    const stat = fs.statSync(patchFilePath);
    return {
      valido: true,
      patchId: manifest.patchId,
      version: manifest.version,
      description: manifest.description || 'Sem descrição fornecida.',
      createdAt: manifest.createdAt,
      arquivosCount: manifest.files.length,
      sqlMigrationsCount: (manifest.sqlMigrations || []).length,
      tamanhoBytes: stat.size,
      tamanhoFormatado: `${(stat.size / 1024).toFixed(1)} KB`,
      manifesto: manifest
    };
  }

  /**
   * Aplica com segurança um patch na aplicação:
   * 1. Cria snapshot de segurança (Backup do banco e configurações)
   * 2. Extrai e substitui apenas os arquivos de código
   * 3. Executa migrações SQL pendentes (se houver)
   * 4. Registra no histórico de auditoria
   * 
   * @param {string} patchFilePath Caminho do arquivo do patch
   * @param {number} [usuarioId] ID do usuário que autorizou o patch
   */
  async applyPatch(patchFilePath, usuarioId = null) {
    // 1. Validação prévia
    const inspection = await this.inspectPatch(patchFilePath);
    const manifest = inspection.manifesto;

    // 2. Snapshot de Segurança (Backup Pré-Patch)
    const backupResult = await this._createPrePatchBackup(manifest.version);

    try {
      const zip = new AdmZip(patchFilePath);
      let arquivosModificados = 0;

      // 3. Extrai cada arquivo de código substituindo apenas o alvo em appRoot
      for (const fileInfo of manifest.files) {
        const entry = zip.getEntry(fileInfo.path);
        if (!entry) {
          console.warn(`[PATCH_APPLY] Arquivo declarado no manifesto não encontrado no zip: ${fileInfo.path}`);
          continue;
        }

        const targetFullPath = path.join(this.appRoot, fileInfo.path);
        const targetDir = path.dirname(targetFullPath);

        if (!fs.existsSync(targetDir)) {
          fs.mkdirSync(targetDir, { recursive: true });
        }

        // Escreve o novo conteúdo de código
        const content = entry.getData();
        fs.writeFileSync(targetFullPath, content);
        arquivosModificados++;
      }

      // 4. Executa migrações SQL (se houver no patch)
      if (Array.isArray(manifest.sqlMigrations) && manifest.sqlMigrations.length > 0) {
        const db = this.getDb();
        db.transaction(() => {
          for (const sql of manifest.sqlMigrations) {
            if (sql && typeof sql === 'string' && sql.trim().length > 0) {
              db.exec(sql);
            }
          }
        })();
      }

      // 5. Registra aplicação no histórico
      const db = this.getDb();
      const stmt = db.prepare(`
        INSERT INTO patch_historico (patch_id, versao, descricao, arquivos_modificados, usuario_id, sucesso, backup_criado)
        VALUES (?, ?, ?, ?, ?, 1, ?)
      `);
      stmt.run(
        manifest.patchId,
        manifest.version,
        manifest.description,
        arquivosModificados,
        usuarioId,
        backupResult?.caminho || null
      );

      // Atualiza versão registrada em configuracoes
      try {
        db.prepare(`
          INSERT INTO configuracoes (chave, valor, atualizado_em)
          VALUES ('sistema_versao', ?, CURRENT_TIMESTAMP)
          ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = CURRENT_TIMESTAMP
        `).run(manifest.version);
      } catch (e) {}

      // Registra em auditoria_logs
      try {
        db.prepare(`
          INSERT INTO auditoria_logs (usuario_id, modulo, nivel, acao, detalhes)
          VALUES (?, 'SISTEMA', 'INFO', 'PATCH_APLICADO', ?)
        `).run(usuarioId, `Patch v${manifest.version} aplicado com sucesso. Arquivos modificados: ${arquivosModificados}. Backup: ${backupResult?.nome}`);
      } catch (e) {}

      return {
        sucesso: true,
        versao: manifest.version,
        patchId: manifest.patchId,
        descricao: manifest.description,
        arquivosModificados,
        backupCriado: backupResult?.caminho,
        requiresRestart: !!manifest.requiresRestart
      };
    } catch (err) {
      console.error('[PATCH_APPLY_ERROR]', err);
      // Tenta registrar falha
      try {
        const db = this.getDb();
        db.prepare(`
          INSERT INTO patch_historico (patch_id, versao, descricao, arquivos_modificados, usuario_id, sucesso, backup_criado)
          VALUES (?, ?, ?, 0, ?, 0, ?)
        `).run(manifest.patchId, manifest.version, `FALHA: ${err.message}`, usuarioId, backupResult?.caminho || null);
      } catch (e) {}

      throw new Error(`Falha ao aplicar patch: ${err.message}. O banco de dados foi preservado intacto.`);
    }
  }

  /**
   * Cria backup preventivo automático antes de qualquer atualização
   */
  async _createPrePatchBackup(versionTarget) {
    try {
      if (!fs.existsSync(this.backupsDir)) {
        fs.mkdirSync(this.backupsDir, { recursive: true });
      }

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFilename = `pre-patch-v${versionTarget}-${timestamp}.db`;
      const backupDestPath = path.join(this.backupsDir, backupFilename);

      if (fs.existsSync(this.dbPath)) {
        // Cópia atômica direta do SQLite
        fs.copyFileSync(this.dbPath, backupDestPath);
      }

      return {
        sucesso: true,
        caminho: backupDestPath,
        nome: backupFilename
      };
    } catch (err) {
      console.warn('[PATCH] Aviso ao criar backup preventivo:', err.message);
      return null;
    }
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
