import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pipeline } from 'stream/promises';
import { Readable, Transform } from 'stream';
import { spawn } from 'child_process';
import { getDatabase } from '../config/database.js';
import { DEFAULT_GITHUB_REPO, loadBundledUpdateAuth } from '../config/bundledUpdateAuth.js';
import { PatchService } from './patchService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Utilitário de análise de versões semânticas (SemVer)
 * Suporta formatos: '1.4.0', 'v1.4.0', 'v1.4.0-patch1', etc.
 */
export function parseSemver(v) {
  if (!v || typeof v !== 'string') return [0, 0, 0];
  const clean = v.trim().replace(/^v/i, '').split(/[-+]/)[0];
  const parts = clean.split('.').map(p => parseInt(p, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return parts.slice(0, 3);
}

/**
 * Compara duas versões SemVer
 * @returns {number} 1 se v1 > v2; -1 se v1 < v2; 0 se v1 == v2
 */
export function compareVersions(v1, v2) {
  const [maj1, min1, pat1] = parseSemver(v1);
  const [maj2, min2, pat2] = parseSemver(v2);
  if (maj1 !== maj2) return maj1 > maj2 ? 1 : -1;
  if (min1 !== min2) return min1 > min2 ? 1 : -1;
  if (pat1 !== pat2) return pat1 > pat2 ? 1 : -1;
  return 0;
}

/**
 * Formata bytes legíveis (ex: '150.5 KB', '2.4 MB')
 */
export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Serviço de Atualizações Online via GitHub Releases
 * Consulta releases, compara versões, realiza download com stream/progresso
 * e delega aplicação atômica com zero perda de dados para o PatchService.
 */
export class UpdateService {
  constructor(db = null, patchService = null, customAppRoot = null, options = {}) {
    this._db = db;
    this.getDb = () => this._db || getDatabase();
    this.patchService = patchService || new PatchService(this.getDb(), customAppRoot);
    this.appRoot = this.patchService.appRoot;
    this._allowBundledAuthInTest = Boolean(options?.allowBundledAuthInTest);

    this.downloadsDir = path.resolve(path.join(this.patchService.baseDataDir, 'downloads'));
    this._ensureDirs();
  }

  _loadBundledAuth() {
    return loadBundledUpdateAuth(this.appRoot, { allowInTest: this._allowBundledAuthInTest });
  }

  _ensureDirs() {
    try {
      fs.mkdirSync(this.downloadsDir, { recursive: true });
    } catch (err) {
      console.error('[UPDATE SERVICE] Erro ao criar diretório de downloads:', err.message);
    }
  }

  /**
   * Obtém a versão atual do sistema a partir do package.json ou banco
   */
  getCurrentVersion() {
    let pkgVersion = null;
    try {
      const pkgPath = path.join(this.appRoot, 'package.json');
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (pkg.version) pkgVersion = pkg.version;
      }
    } catch (e) { }

    let dbVersion = null;
    try {
      const db = this.getDb();
      const row = db.prepare("SELECT valor FROM configuracoes WHERE chave='sistema_versao'").get();
      if (row && row.valor) dbVersion = row.valor;
    } catch (e) { }

    if (pkgVersion && dbVersion) {
      return compareVersions(dbVersion, pkgVersion) > 0 ? dbVersion : pkgVersion;
    }

    return pkgVersion || dbVersion || '1.0.0';
  }

  /**
   * Retorna as configurações vigentes do serviço de atualização (uso interno no processo principal)
   */
  getConfig() {
    const db = this.getDb();
    const rows = db.prepare("SELECT chave, valor FROM configuracoes WHERE chave LIKE 'update_%' OR chave LIKE 'github_%'").all();
    const map = {};
    for (const r of rows) map[r.chave] = r.valor;

    const bundledAuth = this._loadBundledAuth();
    const customToken = String(map['github_token'] || '').trim();
    const envToken = String(process.env.GITHUB_TOKEN || '').trim();
    const bundledToken = String(bundledAuth?.token || '').trim();

    return {
      githubRepo: String(map['github_repo'] || '').trim() || bundledAuth?.repo || process.env.GITHUB_REPO || DEFAULT_GITHUB_REPO,
      githubToken: customToken || bundledToken || envToken || '',
      hasCustomToken: Boolean(customToken),
      hasBundledToken: Boolean(bundledToken),
      tokenConfigured: Boolean(customToken || bundledToken || envToken),
      autoCheckOnStartup: map['update_auto_check'] !== '0',
      autoDownload: map['update_auto_download'] === '1',
      lastCheckAt: map['update_last_check_at'] || null,
      lastCheckStatus: map['update_last_check_status'] || null
    };
  }

  /**
   * Versão sanitizada das configurações para a interface (nunca expõe o token ao renderer)
   */
  getPublicConfig() {
    const config = this.getConfig();
    return {
      ...config,
      githubToken: ''
    };
  }

  /**
   * Salva configurações do serviço de atualização
   */
  saveConfig(config = {}) {
    const db = this.getDb();
    const setConfig = (chave, valor) => {
      if (valor === undefined) return;
      db.prepare(`
        INSERT INTO configuracoes (chave, valor, atualizado_em)
        VALUES (?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = CURRENT_TIMESTAMP
      `).run(chave, String(valor));
    };

    if (config.githubRepo !== undefined) {
      setConfig('github_repo', String(config.githubRepo).trim());
    }
    if (config.clearCustomToken === true || config.githubToken === '') {
      db.prepare("DELETE FROM configuracoes WHERE chave = 'github_token'").run();
    } else if (typeof config.githubToken === 'string' && config.githubToken.trim().length > 0) {
      setConfig('github_token', config.githubToken.trim());
    }
    if (config.autoCheckOnStartup !== undefined) setConfig('update_auto_check', config.autoCheckOnStartup ? '1' : '0');
    if (config.autoDownload !== undefined) setConfig('update_auto_download', config.autoDownload ? '1' : '0');

    return this.getConfig();
  }

  /**
   * Grava status da última verificação no banco
   */
  _recordLastCheck(statusText) {
    try {
      const db = this.getDb();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO configuracoes (chave, valor, atualizado_em)
        VALUES ('update_last_check_at', ?, CURRENT_TIMESTAMP)
        ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = CURRENT_TIMESTAMP
      `).run(now);

      db.prepare(`
        INSERT INTO configuracoes (chave, valor, atualizado_em)
        VALUES ('update_last_check_status', ?, CURRENT_TIMESTAMP)
        ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = CURRENT_TIMESTAMP
      `).run(statusText);
    } catch (e) { }
  }

  /**
   * Busca e seleciona o melhor ativo de atualização (prioriza .phypatch)
   */
  _selectBestAsset(assets = []) {
    if (!Array.isArray(assets) || assets.length === 0) return null;

    // 1ª Prioridade: Arquivo .phypatch (aplicação atômica interna)
    const phypatchAsset = assets.find(a => /\.phypatch$/i.test(a.name));
    if (phypatchAsset) {
      return {
        id: phypatchAsset.id,
        name: phypatchAsset.name,
        size: phypatchAsset.size,
        sizeFormatted: formatBytes(phypatchAsset.size),
        downloadUrl: phypatchAsset.browser_download_url,
        apiUrl: phypatchAsset.url,
        type: 'phypatch'
      };
    }

    // 2ª Prioridade: Patch executável Inno Setup (Patch_*.exe)
    const patchExeAsset = assets.find(a => /^Patch_.*\.exe$/i.test(a.name));
    if (patchExeAsset) {
      return {
        id: patchExeAsset.id,
        name: patchExeAsset.name,
        size: patchExeAsset.size,
        sizeFormatted: formatBytes(patchExeAsset.size),
        downloadUrl: patchExeAsset.browser_download_url,
        apiUrl: patchExeAsset.url,
        type: 'exe_patch'
      };
    }

    // 3ª Prioridade: Qualquer instalador .exe
    const exeAsset = assets.find(a => /\.exe$/i.test(a.name));
    if (exeAsset) {
      return {
        id: exeAsset.id,
        name: exeAsset.name,
        size: exeAsset.size,
        sizeFormatted: formatBytes(exeAsset.size),
        downloadUrl: exeAsset.browser_download_url,
        apiUrl: exeAsset.url,
        type: 'exe_setup'
      };
    }

    // 4ª Prioridade: Arquivo .zip
    const zipAsset = assets.find(a => /\.zip$/i.test(a.name));
    if (zipAsset) {
      return {
        id: zipAsset.id,
        name: zipAsset.name,
        size: zipAsset.size,
        sizeFormatted: formatBytes(zipAsset.size),
        downloadUrl: zipAsset.browser_download_url,
        apiUrl: zipAsset.url,
        type: 'zip'
      };
    }

    return null;
  }

  /**
   * Verifica se há atualizações disponíveis no GitHub Releases
   * @param {object} [options]
   * @param {string} [options.repo] Repositório customizado (owner/repo)
   * @param {string} [options.token] Token do GitHub para repositórios privados
   * @param {Function} [options.fetchFn] Injeção de função fetch para testes
   */
  async checkForUpdates(options = {}) {
    const config = this.getConfig();
    const repo = (options.repo || config.githubRepo || DEFAULT_GITHUB_REPO).trim();
    const explicitToken = typeof options.token === 'string' ? options.token.trim() : '';
    const hasExplicitToken = explicitToken.length > 0;
    const token = (hasExplicitToken ? explicitToken : config.githubToken).trim();
    const fetchFunc = options.fetchFn || globalThis.fetch;

    const currentVersion = this.getCurrentVersion();

    if (!repo || !repo.includes('/')) {
      const errMsg = 'Repositório GitHub inválido. Configure no formato "usuario/repositorio".';
      this._recordLastCheck('ERRO: Repositório inválido');
      return {
        sucesso: false,
        hasUpdate: false,
        currentVersion,
        erro: errMsg
      };
    }

    const apiUrl = `https://api.github.com/repos/${repo}/releases/latest`;
    const headers = {
      'User-Agent': 'PDV-Sistema-Updater',
      'Accept': 'application/vnd.github.v3+json'
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    try {
      const response = await fetchFunc(apiUrl, { headers, redirect: 'follow' });

      if (response.status === 404) {
        const hint = token
          ? 'Nenhuma release publicada encontrada no repositório.'
          : 'Repositório não encontrado ou privado. Se o repositório for privado, configure seu Token do GitHub nas configurações.';
        this._recordLastCheck('404: Não encontrado ou sem releases');
        return {
          sucesso: true,
          hasUpdate: false,
          currentVersion,
          aviso: hint
        };
      }

      if (response.status === 403) {
        const rateLimitRemaining = response.headers?.get?.('x-ratelimit-remaining');
        const isRateLimit = rateLimitRemaining === '0';
        const msg = isRateLimit
          ? 'Limite de requisições à API do GitHub atingido para este IP. Informe um Token do GitHub para aumentar a cota.'
          : 'Acesso não autorizado ao repositório GitHub. Verifique o Token configurado.';
        this._recordLastCheck('403: Acesso negado ou Rate Limit');
        return {
          sucesso: false,
          hasUpdate: false,
          currentVersion,
          erro: msg
        };
      }

      if (!response.ok) {
        const msg = `Falha ao consultar GitHub: HTTP ${response.status} ${response.statusText}`;
        this._recordLastCheck(`HTTP ${response.status}`);
        return {
          sucesso: false,
          hasUpdate: false,
          currentVersion,
          erro: msg
        };
      }

      const releaseData = await response.json();
      const requestedRepo = typeof options.repo === 'string' ? options.repo.trim() : '';
      const shouldSaveRepo = Boolean(requestedRepo && requestedRepo !== config.githubRepo);
      if ((shouldSaveRepo || hasExplicitToken) && this.db) {
        try {
          this.saveConfig({
            ...(shouldSaveRepo ? { githubRepo: repo } : {}),
            ...(hasExplicitToken ? { githubToken: token } : {})
          });
        } catch (_e) {
          // Ignora falha silenciosa de persistência secundária
        }
      }
      const latestTag = releaseData.tag_name || releaseData.name || '';
      const latestVersion = latestTag.replace(/^v/i, '').trim();

      const comparison = compareVersions(latestVersion, currentVersion);
      const hasUpdate = comparison > 0;

      const bestAsset = this._selectBestAsset(releaseData.assets);

      const result = {
        sucesso: true,
        hasUpdate,
        currentVersion,
        latestVersion,
        releaseName: releaseData.name || `Versão ${latestVersion}`,
        releaseNotes: releaseData.body || 'Sem notas adicionais publicadas.',
        publishedAt: releaseData.published_at,
        releaseUrl: releaseData.html_url,
        asset: bestAsset,
        allAssets: (releaseData.assets || []).map(a => ({
          id: a.id,
          name: a.name,
          size: a.size,
          sizeFormatted: formatBytes(a.size),
          downloadUrl: a.browser_download_url,
          apiUrl: a.url
        }))
      };

      this._recordLastCheck(hasUpdate ? `Atualização disponível (v${latestVersion})` : 'Sistema em dia');
      return result;
    } catch (err) {
      const msg = `Erro de conexão ao verificar atualizações: ${err.message}`;
      this._recordLastCheck('Erro de conexão');
      return {
        sucesso: false,
        hasUpdate: false,
        currentVersion,
        erro: msg
      };
    }
  }

  /**
   * Realiza o download do arquivo de atualização com callback de progresso
   * @param {object} asset Objeto do asset contendo downloadUrl e name
   * @param {Function} [onProgress] Callback ({ downloadedBytes, totalBytes, percent })
   * @param {Function} [fetchFn] Injeção de fetch para testes
   */
  async downloadUpdate(asset, onProgress = null, fetchFn = null) {
    if (!asset || !asset.downloadUrl) {
      throw new Error('Dados do pacote de atualização inválidos para download.');
    }

    this._ensureDirs();
    const config = this.getConfig();
    const fetchFunc = fetchFn || globalThis.fetch;

    const safeName = (asset.name || 'update-package.phypatch').replace(/[^a-zA-Z0-9._-]/g, '_');
    const targetFilePath = path.join(this.downloadsDir, safeName);

    const headers = {
      'User-Agent': 'PDV-Sistema-Updater',
      'Accept': 'application/octet-stream'
    };
    if (config.githubToken) {
      headers['Authorization'] = `Bearer ${config.githubToken}`;
    }

    // Para repositórios privados, a API do GitHub requer a URL direta do asset na API (/releases/assets/:id)
    // ao invés de browser_download_url, acompanhada do cabeçalho Accept: application/octet-stream
    const apiAssetUrl = asset.apiUrl || (asset.id && config.githubRepo
      ? `https://api.github.com/repos/${config.githubRepo}/releases/assets/${asset.id}`
      : null);
    const urlToFetch = (config.githubToken && apiAssetUrl) ? apiAssetUrl : asset.downloadUrl;
    const response = await fetchFunc(urlToFetch, { headers, redirect: 'follow' });

    if (!response.ok) {
      throw new Error(`Falha no download da atualização: HTTP ${response.status} ${response.statusText}`);
    }

    const totalBytes = parseInt(response.headers?.get?.('content-length') || String(asset.size || 0), 10);
    let downloadedBytes = 0;

    const progressTransform = new Transform({
      transform(chunk, encoding, callback) {
        downloadedBytes += chunk.length;
        if (typeof onProgress === 'function') {
          const percent = totalBytes > 0
            ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
            : 0;
          onProgress({ downloadedBytes, totalBytes, percent });
        }
        callback(null, chunk);
      }
    });

    const fileStream = fs.createWriteStream(targetFilePath);

    if (response.body && typeof response.body.getReader === 'function') {
      const nodeReadable = Readable.fromWeb(response.body);
      await pipeline(nodeReadable, progressTransform, fileStream);
    } else if (response.body && typeof response.body.pipe === 'function') {
      await pipeline(response.body, progressTransform, fileStream);
    } else {
      // Fallback para buffer completo
      const buffer = Buffer.from(await response.arrayBuffer());
      fs.writeFileSync(targetFilePath, buffer);
      if (typeof onProgress === 'function') {
        onProgress({ downloadedBytes: buffer.length, totalBytes: buffer.length, percent: 100 });
      }
    }

    const stat = fs.statSync(targetFilePath);
    if (stat.size === 0) {
      fs.unlinkSync(targetFilePath);
      throw new Error('O arquivo baixado está vazio ou foi corrompido durante a transferência.');
    }

    return {
      sucesso: true,
      filePath: targetFilePath,
      fileName: safeName,
      size: stat.size,
      sizeFormatted: formatBytes(stat.size),
      assetType: asset.type || (safeName.endsWith('.phypatch') ? 'phypatch' : 'exe')
    };
  }

  /**
   * Aplica a atualização baixada
   * Se for um .phypatch: executa transação no PatchService (com backup prévio e zero perda de dados)
   * Se for um .exe: dispara o instalador em background e solicita encerramento
   */
  async applyDownloadedUpdate(filePath, usuarioId = null) {
    if (!filePath || !fs.existsSync(filePath)) {
      throw new Error('Arquivo de atualização não encontrado no disco local.');
    }

    const ext = path.extname(filePath).toLowerCase();

    if (ext === '.phypatch' || ext === '.zip') {
      // Aplicação atômica no runtime do sistema
      const resultado = await this.patchService.applyPatch(filePath, usuarioId);
      return {
        ...resultado,
        tipo: 'phypatch',
        mensagem: `Atualização v${resultado.versao} aplicada com sucesso! Reinicie o sistema para carregar as alterações.`
      };
    }

    if (ext === '.exe') {
      // Instalador executável (Inno Setup)
      // Dispara o instalador desanexado para substituir binários fechados
      try {
        const child = spawn(filePath, ['/SILENT', '/NORESTART', '/CLOSEAPPLICATIONS'], {
          detached: true,
          stdio: 'ignore'
        });
        child.unref();

        return {
          sucesso: true,
          requiresRestart: true,
          tipo: 'executable',
          mensagem: 'Instalador disparado. O sistema será fechado para prosseguir com a instalação.'
        };
      } catch (err) {
        throw new Error(`Falha ao executar instalador da atualização: ${err.message}`);
      }
    }

    throw new Error(`Formato de pacote de atualização não suportado: ${ext}`);
  }
}
