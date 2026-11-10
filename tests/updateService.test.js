import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import {
  UpdateService,
  parseSemver,
  compareVersions,
  formatBytes
} from '../src/services/updateService.js';
import { PatchService } from '../src/services/patchService.js';
import { getDatabase } from '../src/config/database.js';

describe('UpdateService: Atualizações Online via GitHub Releases', () => {
  const testRoot = path.join(process.env.PDV_TEST_ROOT || '.', 'update_test_' + Date.now());
  const testAppRoot = path.join(testRoot, 'app');

  let db;
  let patchService;
  let updateService;

  test.beforeEach(() => {
    fs.mkdirSync(testAppRoot, { recursive: true });
    fs.writeFileSync(path.join(testAppRoot, 'package.json'), JSON.stringify({ version: '1.4.0' }));

    db = getDatabase();
    patchService = new PatchService(db, testAppRoot);
    updateService = new UpdateService(db, patchService, testAppRoot);
  });

  test.afterEach(() => {
    try {
      if (fs.existsSync(testRoot)) {
        fs.rmSync(testRoot, { recursive: true, force: true });
      }
    } catch (e) { }
  });

  test('1. Algoritmo SemVer e Comparação de Versões', () => {
    assert.deepEqual(parseSemver('1.4.0'), [1, 4, 0]);
    assert.deepEqual(parseSemver('v1.4.0'), [1, 4, 0]);
    assert.deepEqual(parseSemver('v2.1.3-beta.1'), [2, 1, 3]);
    assert.deepEqual(parseSemver(''), [0, 0, 0]);

    assert.equal(compareVersions('1.4.1', '1.4.0'), 1);
    assert.equal(compareVersions('v1.5.0', '1.4.9'), 1);
    assert.equal(compareVersions('2.0.0', '1.9.9'), 1);
    assert.equal(compareVersions('1.4.0', '1.4.0'), 0);
    assert.equal(compareVersions('v1.4.0', '1.4.0'), 0);
    assert.equal(compareVersions('1.3.9', '1.4.0'), -1);
  });

  test('2. Formatação Legível de Bytes', () => {
    assert.equal(formatBytes(0), '0 B');
    assert.equal(formatBytes(512), '512 B');
    assert.equal(formatBytes(1024), '1 KB');
    assert.equal(formatBytes(1536), '1.5 KB');
    assert.equal(formatBytes(1048576), '1 MB');
  });

  test('3. Configuração Persistente de Repositório e Flags no SQLite', () => {
    const initialConfig = updateService.getConfig();
    assert.equal(initialConfig.githubRepo, 'philipemarcel/Sistema-PDV-Simples');
    assert.equal(initialConfig.autoCheckOnStartup, true);

    const saved = updateService.saveConfig({
      githubRepo: 'minha-loja/pdv-releases',
      githubToken: 'ghp_token123456789',
      autoCheckOnStartup: false,
      autoDownload: true
    });

    assert.equal(saved.githubRepo, 'minha-loja/pdv-releases');
    assert.equal(saved.githubToken, 'ghp_token123456789');
    assert.equal(saved.autoCheckOnStartup, false);
    assert.equal(saved.autoDownload, true);

    const reloaded = updateService.getConfig();
    assert.equal(reloaded.githubRepo, 'minha-loja/pdv-releases');
    assert.equal(reloaded.githubToken, 'ghp_token123456789');
    assert.equal(reloaded.autoCheckOnStartup, false);
    assert.equal(reloaded.autoDownload, true);
  });

  test('4. Detecção de Nova Atualização Disponível com Priorização de .phypatch', async () => {
    const mockRelease = {
      tag_name: 'v1.5.0',
      name: 'Release v1.5.0 - Novas Telas',
      body: 'Changelog da versão 1.5.0: performance aprimorada.',
      published_at: '2026-11-05T20:00:00Z',
      html_url: 'https://github.com/philipemarcel/Sistema-PDV-Simples/releases/tag/v1.5.0',
      assets: [
        {
          name: 'Setup_Dani_Cristina_PDV_v1.5.0.exe',
          size: 15000000,
          browser_download_url: 'https://github.com/.../Setup.exe'
        },
        {
          name: 'Patch_Dani_Cristina_PDV_v1.5.0.phypatch',
          size: 250000,
          browser_download_url: 'https://github.com/.../Patch.phypatch'
        }
      ]
    };

    const mockFetch = async (url, opts) => {
      assert.ok(url.includes('/releases/latest'));
      assert.equal(opts.headers['User-Agent'], 'PDV-Sistema-Updater');
      return {
        ok: true,
        status: 200,
        json: async () => mockRelease
      };
    };

    const result = await updateService.checkForUpdates({ fetchFn: mockFetch });

    assert.equal(result.sucesso, true);
    assert.equal(result.hasUpdate, true);
    assert.equal(result.currentVersion, '1.4.0');
    assert.equal(result.latestVersion, '1.5.0');
    assert.equal(result.releaseName, 'Release v1.5.0 - Novas Telas');
    assert.ok(result.asset);
    // Deve priorizar .phypatch sobre o .exe
    assert.equal(result.asset.type, 'phypatch');
    assert.equal(result.asset.name, 'Patch_Dani_Cristina_PDV_v1.5.0.phypatch');
    assert.equal(result.asset.size, 250000);
  });

  test('5. Sistema Já Atualizado (Nenhuma Atualização Necessária)', async () => {
    const mockRelease = {
      tag_name: 'v1.4.0',
      name: 'Release v1.4.0',
      body: 'Mesma versão já instalada.',
      assets: []
    };

    const mockFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => mockRelease
    });

    const result = await updateService.checkForUpdates({ fetchFn: mockFetch });

    assert.equal(result.sucesso, true);
    assert.equal(result.hasUpdate, false);
    assert.equal(result.currentVersion, '1.4.0');
    assert.equal(result.latestVersion, '1.4.0');
  });

  test('6. Resiliência a Erros de Rede, 404 e Limite de API (403)', async () => {
    // Cenário 404
    const fetch404 = async () => ({ ok: false, status: 404 });
    const res404 = await updateService.checkForUpdates({ fetchFn: fetch404 });
    assert.equal(res404.hasUpdate, false);
    assert.ok(res404.aviso);

    // Cenário 403 Rate Limit
    const fetch403 = async () => ({
      ok: false,
      status: 403,
      headers: new Map([['x-ratelimit-remaining', '0']])
    });
    const res403 = await updateService.checkForUpdates({ fetchFn: fetch403 });
    assert.equal(res403.sucesso, false);
    assert.match(res403.erro, /Limite de requisições/);

    // Cenário Falha de Conexão
    const fetchNetworkError = async () => { throw new Error('ENOTFOUND api.github.com'); };
    const resNet = await updateService.checkForUpdates({ fetchFn: fetchNetworkError });
    assert.equal(resNet.sucesso, false);
    assert.match(resNet.erro, /Erro de conexão/);
  });

  test('7. Download do Pacote com Rastreamento de Progresso e Suporte a Repo Privado', async () => {
    const sampleContent = Buffer.from('CONTEUDO_DO_PATCH_PARA_TESTE_DE_DOWNLOAD');
    const asset = {
      name: 'patch-test.phypatch',
      size: sampleContent.length,
      downloadUrl: 'https://github.com/downloads/patch-test.phypatch',
      apiUrl: 'https://api.github.com/repos/test/releases/assets/999',
      type: 'phypatch'
    };

    updateService.saveConfig({ githubToken: 'ghp_test_token_123' });

    let fetchedUrl = '';
    let fetchedHeaders = {};
    const progressReports = [];
    const mockFetch = async (url, opts) => {
      fetchedUrl = url;
      fetchedHeaders = opts.headers;
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-length', String(sampleContent.length)]]),
        arrayBuffer: async () => sampleContent
      };
    };

    const dlResult = await updateService.downloadUpdate(
      asset,
      (p) => progressReports.push(p),
      mockFetch
    );

    assert.equal(dlResult.sucesso, true);
    assert.equal(fetchedUrl, 'https://api.github.com/repos/test/releases/assets/999');
    assert.equal(fetchedHeaders['Authorization'], 'Bearer ghp_test_token_123');
    assert.equal(fetchedHeaders['Accept'], 'application/octet-stream');
    assert.ok(fs.existsSync(dlResult.filePath));
    assert.equal(dlResult.size, sampleContent.length);
    assert.ok(progressReports.length > 0);
    assert.equal(progressReports.at(-1).percent, 100);
  });

  test('8. Aplicação de Patch .phypatch Baixado com Segurança Transacional', async () => {
    // Prepara arquivo alvo existente
    fs.mkdirSync(path.join(testAppRoot, 'public'), { recursive: true });
    fs.writeFileSync(path.join(testAppRoot, 'public', 'recurso.txt'), 'Versao Antiga');

    // Monta pacote .phypatch usando o próprio PatchService para ter sha256 e patch.json perfeitos
    const sourceDir = path.join(testRoot, 'source_v150');
    fs.mkdirSync(path.join(sourceDir, 'public'), { recursive: true });
    fs.writeFileSync(path.join(sourceDir, 'public', 'recurso.txt'), 'Versao Nova 1.5.0 Online');

    const sourcePatchService = new PatchService(db, sourceDir);
    const pkgResult = await sourcePatchService.createPatchPackage({
      version: '1.5.0',
      description: 'Atualização Online Aplicada',
      outputDir: updateService.downloadsDir,
      outputName: 'update-online.phypatch',
      sqlMigrations: ["INSERT INTO configuracoes(chave, valor) VALUES('param_novo', '123')"]
    });

    const patchPath = pkgResult.outputPath;

    // Aplica a atualização baixada
    const applyResult = await updateService.applyDownloadedUpdate(patchPath, 1);

    assert.equal(applyResult.sucesso, true);
    assert.equal(applyResult.versao, '1.5.0');
    assert.equal(applyResult.requiresRestart, true);

    // Valida que o arquivo foi atualizado
    const contentAtualizado = fs.readFileSync(path.join(testAppRoot, 'public', 'recurso.txt'), 'utf8');
    assert.equal(contentAtualizado, 'Versao Nova 1.5.0 Online');

    // Valida que a migration SQL rodou
    const row = db.prepare("SELECT valor FROM configuracoes WHERE chave='param_novo'").get();
    assert.equal(row.valor, '123');
  });
});
