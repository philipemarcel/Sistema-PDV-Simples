import { extractArchive } from '../utils/archive.js';
import { getAppVersion } from '../config/version.js';
import fs from 'fs';
import path from 'path';
import os from 'os';
import AdmZip from 'adm-zip';
import Database from 'better-sqlite3';
import { getDatabase, closeDatabase, openDatabaseFile } from '../config/database.js';
import { CategoryService } from './categoryService.js';

export class BackupService {
  constructor(db = null) {
    this._db = db;
    this.getDb = () => this._db || getDatabase();
    this.getDbPath = () => path.resolve(process.env.DB_PATH || './pdv.db');
    this.getUploadsDir = () => path.resolve(process.env.UPLOAD_DIR || './uploads');
  }

  /**
   * Conta recursivamente a quantidade de arquivos em um diretório
   */
  _countFiles(dir) {
    if (!fs.existsSync(dir)) return 0;
    let count = 0;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        count += this._countFiles(fullPath);
      } else if (entry.isFile()) {
        count++;
      }
    }
    return count;
  }

  /**
   * Copia recursivamente um diretório para outro
   */
  _copyDirRecursive(src, dest) {
    if (!fs.existsSync(src)) return;
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(dest, { recursive: true });
    }
    const entries = fs.readdirSync(src, { withFileTypes: true });
    for (const entry of entries) {
      const srcPath = path.join(src, entry.name);
      const destPath = path.join(dest, entry.name);
      if (entry.isDirectory()) {
        this._copyDirRecursive(srcPath, destPath);
      } else {
        fs.copyFileSync(srcPath, destPath);
      }
    }
  }

  /**
   * Gera uma cópia completa de segurança (Banco SQLite + Fotos + Manifesto)
   * @param {string} targetFilePath Caminho de destino do arquivo compactado (.pdvbackup ou .zip)
   * @returns {Promise<{ sucesso: boolean, caminho: string, tamanho: number, manifesto: object }>}
   */
  async generateBackup(targetFilePath) {
    if (!targetFilePath) {
      throw new Error('Caminho de destino do backup não informado.');
    }

    // Garante que o diretório de destino existe
    const targetDir = path.dirname(path.resolve(targetFilePath));
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const tempDir = path.join(os.tmpdir(), `pdv_backup_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`);
    fs.mkdirSync(tempDir, { recursive: true });

    try {
      const db = this.getDb();
      const tempDbPath = path.join(tempDir, 'pdv.db');

      // 1. Snapshot transacional seguro do SQLite usando a API nativa .backup()
      await db.backup(tempDbPath);

      // 2. Coleta métricas para o manifesto de integridade
      let produtosCount = 0;
      let vendasCount = 0;
      let usuariosCount = 0;
      let categoriasCount = 0;
      try {
        produtosCount = db.prepare('SELECT COUNT(*) as c FROM produtos').get()?.c || 0;
        vendasCount = db.prepare('SELECT COUNT(*) as c FROM vendas').get()?.c || 0;
        usuariosCount = db.prepare('SELECT COUNT(*) as c FROM usuarios').get()?.c || 0;
        categoriasCount = db.prepare('SELECT COUNT(*) as c FROM categorias').get()?.c || 0;
      } catch (e) {
        console.warn('[BACKUP] Erro ao coletar estatísticas do banco:', e.message);
      }

      const uploadsDir = this.getUploadsDir();
      const totalImagens = this._countFiles(uploadsDir);

      const manifest = {
        app: 'PDV Simples Phystems',
        version: getAppVersion(),
        createdAt: new Date().toISOString(),
        system: {
          platform: process.platform,
          arch: process.arch,
          node: process.version
        },
        stats: {
          produtos: produtosCount,
          vendas: vendasCount,
          usuarios: usuariosCount,
          categorias: categoriasCount,
          imagens: totalImagens
        }
      };

      // 3. Monta o pacote compactado via AdmZip
      const zip = new AdmZip();
      zip.addLocalFile(tempDbPath, '', 'pdv.db');
      zip.addFile('backup_manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));

      if (fs.existsSync(uploadsDir)) {
        zip.addLocalFolder(uploadsDir, 'uploads');
      }

      // Escreve o arquivo final no destino
      zip.writeZip(targetFilePath);

      const fileStats = fs.statSync(targetFilePath);

      return {
        sucesso: true,
        caminho: targetFilePath,
        tamanho: fileStats.size,
        manifesto: manifest
      };
    } finally {
      // Limpeza do diretório temporário
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch (e) {
        console.warn('[BACKUP] Não foi possível remover pasta temporária:', tempDir);
      }
    }
  }

  /**
   * Restaura um backup existente a partir de um arquivo .pdvbackup ou .zip
   * @param {string} backupFilePath Caminho do arquivo de backup
   * @returns {Promise<{ sucesso: boolean, mensagem: string, manifesto?: object }>}
   */
  async restoreBackup(backupFilePath) {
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
    const newUploads = [];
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
      recoveryZip.addFile('backup_manifest.json',Buffer.from(JSON.stringify({app:'PDV Simples Phystems',version:getAppVersion(),createdAt:new Date().toISOString(),purpose:'pre-restore'})));
      recoveryZip.writeZip(recoveryPath);
      if (this._db) { this._db.close(); this._db = null; }
      closeDatabase();
      for (const suffix of ['-wal','-shm']) if (fs.existsSync(activeDb+suffix)) fs.unlinkSync(activeDb+suffix);
      replaced = true;
      fs.copyFileSync(candidate,activeDb);
      const incomingUploads = path.join(incoming,'uploads');
      if (fs.existsSync(incomingUploads)) {
        const recordNew = (directory, relative = '') => {
          for (const entry of fs.readdirSync(directory, {withFileTypes:true})) {
            const name = path.join(relative, entry.name);
            if (entry.isDirectory()) recordNew(path.join(directory, entry.name), name);
            else if (!fs.existsSync(path.join(activeUploads, name))) newUploads.push(path.join(activeUploads, name));
          }
        };
        recordNew(incomingUploads);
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
        for (const file of newUploads) if (fs.existsSync(file)) fs.unlinkSync(file);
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

  /**
   * Obtém a pasta de destino para backups automáticos (customizada ou padrão)
   */
  getAutoBackupDir() {
    try {
      const db = this.getDb();
      const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'backup_custom_dir'").get();
      if (row && row.valor && typeof row.valor === 'string' && row.valor.trim() !== '') {
        const customDir = path.resolve(row.valor.trim());
        if (!fs.existsSync(customDir)) {
          fs.mkdirSync(customDir, { recursive: true });
        }
        return customDir;
      }
    } catch (e) {
      console.warn('[BACKUP] Aviso ao carregar pasta customizada de backup:', e.message);
    }
    const defaultDir = path.resolve(path.dirname(this.getDbPath()), 'backups', 'automaticos');
    if (!fs.existsSync(defaultDir)) {
      fs.mkdirSync(defaultDir, { recursive: true });
    }
    return defaultDir;
  }

  /**
   * Verifica se a pasta de backup automático atual é customizada
   */
  isCustomAutoBackupDir() {
    try {
      const db = this.getDb();
      const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'backup_custom_dir'").get();
      return !!(row && row.valor && row.valor.trim() !== '');
    } catch (e) {
      return false;
    }
  }

  /**
   * Altera a pasta de destino dos backups automáticos
   */
  setAutoBackupDir(newDir) {
    if (!newDir || typeof newDir !== 'string' || newDir.trim() === '') {
      throw new Error('Caminho de pasta inválido.');
    }
    const resolved = path.resolve(newDir.trim());
    if (!fs.existsSync(resolved)) {
      fs.mkdirSync(resolved, { recursive: true });
    }
    // Testa permissão de escrita
    const testFile = path.join(resolved, `.test_write_${Date.now()}`);
    try {
      fs.writeFileSync(testFile, 'ok', 'utf8');
      fs.unlinkSync(testFile);
    } catch (err) {
      throw new Error(`Sem permissão de gravação na pasta selecionada: ${err.message}`);
    }

    const db = this.getDb();
    db.prepare(`
      INSERT INTO configuracoes (chave, valor, atualizado_em)
      VALUES ('backup_custom_dir', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = CURRENT_TIMESTAMP
    `).run(resolved);

    return resolved;
  }

  /**
   * Restaura a pasta de backup automático para o diretório padrão da aplicação
   */
  resetAutoBackupDir() {
    try {
      const db = this.getDb();
      db.prepare("DELETE FROM configuracoes WHERE chave = 'backup_custom_dir'").run();
    } catch (e) {}
    return this.getAutoBackupDir();
  }

  /**
   * Executa a rotina de backup automático completo com rótulo de tipo e rotação
   * @param {string|null} tipo Intervalo, DIARIO, FECHAMENTO ou MANUAL
   */
  async runAutoBackup(tipo = null) {
    const previous = this._autoBackupPending || Promise.resolve();
    const job = previous.catch(() => {}).then(() => this._runAutoBackup(tipo));
    this._autoBackupPending = job;
    try { return await job; }
    finally { if (this._autoBackupPending === job) this._autoBackupPending = null; }
  }

  async _runAutoBackup(tipo) {
    tipo ||= this.getRoutineConfig().intervalo_horas + 'H';
    const autoDir = this.getAutoBackupDir();
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;

    let prefix = 'Backup_Auto_' + (/^\d+H$/i.test(tipo) ? tipo.toLowerCase() : this.getRoutineConfig().intervalo_horas + 'h');
    if (tipo === 'DIARIO') {
      prefix = 'Backup_Diario';
    } else if (tipo === 'FECHAMENTO') {
      prefix = 'Backup_Fechamento';
    } else if (tipo === 'MANUAL') {
      prefix = 'Backup_Auto_Manual';
    }

    const filename = `${prefix}_${timestamp}-${String(now.getMilliseconds()).padStart(3,'0')}.pdvbackup`;
    const targetFilePath = path.join(autoDir, filename);

    const result = await this.generateBackup(targetFilePath);

    // Salva informações do último backup automático no banco
    try {
      const db = this.getDb();
      const lastBackupData = JSON.stringify({
        data: now.toISOString(),
        arquivo: filename,
        caminho: targetFilePath,
        tamanho: result.tamanho,
        tipo: tipo,
        stats: result.manifesto?.stats || {}
      });
      db.prepare(`
        INSERT INTO configuracoes (chave, valor, atualizado_em)
        VALUES ('backup_last_auto', ?, CURRENT_TIMESTAMP)
        ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = CURRENT_TIMESTAMP
      `).run(lastBackupData);
    } catch (e) {
      console.warn('[BACKUP] Erro ao registrar último backup automático:', e.message);
    }

    // Rotação automática de arquivos: manter no máximo os últimos 30 backups
    this.pruneOldAutoBackups(this.getRoutineConfig().max_arquivos_retencao);

    return {
      ...result,
      tipo,
      nomeArquivo: filename
    };
  }

  /**
   * Lista os backups automáticos presentes na pasta de destino ordenados por data decrescente
   */
  listAutoBackups() {
    const autoDir = this.getAutoBackupDir();
    if (!fs.existsSync(autoDir)) return [];

    try {
      const files = fs.readdirSync(autoDir);
      const backups = [];

      for (const file of files) {
        if (!/^Backup_(?:Auto_(?:\d+h|Manual)|Fechamento|Diario)_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}(?:-\d{3})?\.pdvbackup$/.test(file)) continue;
        const fullPath = path.join(autoDir, file);
        try {
          const stat = fs.statSync(fullPath);
          if (!stat.isFile()) continue;
          const archive = new AdmZip(fullPath);
          const manifest = JSON.parse(archive.readAsText('backup_manifest.json'));
          const validApps = ['PDV Simples Phystems', 'Dani Cristina Store • PDV & Gestão'];
          if (!validApps.includes(manifest.app) || !archive.getEntry('pdv.db')) continue;
          let tipo = 'AUTOMATICO';
          if (file.includes('Fechamento')) tipo = 'FECHAMENTO';
          else if (file.includes('Diario')) tipo = 'DIARIO';
          else if (/Auto_\d+h/.test(file)) tipo = file.match(/Auto_(\d+)h/)[1] + 'H';
          else if (file.includes('Manual')) tipo = 'MANUAL';

          backups.push({
            nome: file,
            caminho: fullPath,
            tamanho: stat.size,
            criadoEm: stat.mtime,
            tipo
          });
        } catch (e) {}
      }

      backups.sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime());
      return backups;
    } catch (e) {
      console.warn('[BACKUP] Erro ao listar backups automáticos:', e.message);
      return [];
    }
  }

  /**
   * Mantém no máximo maxKeep arquivos na pasta de backups automáticos, excluindo os mais antigos
   */
  pruneOldAutoBackups(maxKeep = 30) {
    maxKeep = Math.max(1, Math.floor(Number(maxKeep) || 30));
    try {
      const backups = this.listAutoBackups();
      if (backups.length > maxKeep) {
        const toDelete = backups.slice(maxKeep);
        for (const item of toDelete) {
          try {
            if (fs.existsSync(item.caminho)) {
              fs.unlinkSync(item.caminho);
              console.log('[BACKUP] Backup antigo removido por rotação:', item.nome);
            }
          } catch (delErr) {
            console.warn('[BACKUP] Erro ao deletar backup antigo na rotação:', item.nome, delErr.message);
          }
        }
      }
    } catch (e) {
      console.warn('[BACKUP] Erro durante rotação de backups antigos:', e.message);
    }
  }

  /**
   * Retorna o status completo das rotinas automáticas de backup
   */
  getAutoBackupStatus() {
    const autoDir = this.getAutoBackupDir();
    const isCustom = this.isCustomAutoBackupDir();
    let ultimoBackup = null;

    try {
      const db = this.getDb();
      const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'backup_last_auto'").get();
      if (row && row.valor) {
        ultimoBackup = JSON.parse(row.valor);
      }
    } catch (e) {}

    const lista = this.listAutoBackups();
    const espacoTotal = lista.reduce((acc, item) => acc + (item.tamanho || 0), 0);

    if (!ultimoBackup && lista.length > 0) {
      const maisRecente = lista[0];
      ultimoBackup = {
        data: maisRecente.criadoEm,
        arquivo: maisRecente.nome,
        caminho: maisRecente.caminho,
        tamanho: maisRecente.tamanho,
        tipo: maisRecente.tipo
      };
    }

    return {
      ativo: true,
      intervaloHoras: this.getRoutineConfig().intervalo_horas,
      aoFechar: Boolean(this.getRoutineConfig().backup_ao_fechar),
      horarioDiario: this.getRoutineConfig().horario_diario,
      retencaoMaxima: this.getRoutineConfig().max_arquivos_retencao,
      pastaDestino: autoDir,
      isCustomDir: isCustom,
      ultimoBackup,
      totalBackups: lista.length,
      espacoTotalBytes: espacoTotal
    };
  }
}

