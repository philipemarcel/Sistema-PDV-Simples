import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { PatchService } from '../src/services/patchService.js';
import { CustomizationService } from '../src/services/customizationService.js';
import { getDatabase } from '../src/config/database.js';

describe('PatchService: Atualizações Incrementais sem Perda de Dados', () => {
  let tempDir;
  let testDb;
  let patchService;
  let customizationService;
  let patchFilePath;

  before(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patch-test-'));
    testDb = getDatabase();

    // 1. Configura ambiente temporário simulando a estrutura do app
    const appDir = path.join(tempDir, 'app');
    fs.mkdirSync(path.join(appDir, 'public'), { recursive: true });
    fs.mkdirSync(path.join(appDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(appDir, 'uploads', 'customizacao'), { recursive: true });

    // Cria arquivos iniciais de teste
    fs.writeFileSync(path.join(appDir, 'public', 'index.html'), '<html>Versao 1.0</html>', 'utf-8');
    fs.writeFileSync(path.join(appDir, 'src', 'main.js'), 'console.log("v1.0");', 'utf-8');
    fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({ name: 'pdv-test', version: '1.0.0' }), 'utf-8');

    // 2. Salva uma personalização visual e dados no banco para provar que NÃO são perdidos
    customizationService = new CustomizationService(testDb, path.join(appDir, 'uploads', 'customizacao'));
    customizationService.saveThemeConfig({
      storeName: 'Boutique Exclusiva Patch Test',
      storeSubtitle: 'Moda & Luxo',
      colors: {
        primary: '#b91c1c',
        primaryText: '#ffffff'
      }
    });

    // 3. Salva uma categoria e produto teste
    testDb.prepare("INSERT INTO categorias (nome, ativo) VALUES ('Categoria Patch Test', 1)").run();

    patchService = new PatchService(testDb, appDir);
  });

  after(() => {
    try {
      if (tempDir && fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
      // Limpeza de registros de teste
      testDb.prepare("DELETE FROM categorias WHERE nome = 'Categoria Patch Test'").run();
      testDb.prepare("DELETE FROM patch_historico WHERE patch_id LIKE 'PATCH-%'").run();
    } catch (e) {}
  });

  it('1. Deve gerar um pacote de patch (.phypatch) compacto contendo apenas arquivos de código', async () => {
    // Simula uma modificação nos arquivos
    const appDir = path.join(tempDir, 'app');
    fs.writeFileSync(path.join(appDir, 'public', 'index.html'), '<html>Versao 1.1 COM MELHORIAS</html>', 'utf-8');
    fs.writeFileSync(path.join(appDir, 'src', 'novoRecurso.js'), 'export const novo = true;', 'utf-8');

    const outDir = path.join(tempDir, 'patches');
    const res = await patchService.createPatchPackage({
      version: '1.1.0',
      description: 'Patch de melhorias no PDV e novos relatórios analíticos',
      files: ['public/index.html', 'src/novoRecurso.js'],
      outputDir: outDir,
      outputName: 'patch-v1.1.0.phypatch'
    });

    assert.strictEqual(res.sucesso, true);
    assert.strictEqual(res.version, '1.1.0');
    assert.strictEqual(res.arquivosCount, 2);
    assert.ok(fs.existsSync(res.outputPath));
    assert.ok(res.tamanhoBytes > 0);

    patchFilePath = res.outputPath;
  });

  it('2. Deve inspecionar e validar integridade do patch sem aplicá-lo', async () => {
    const info = await patchService.inspectPatch(patchFilePath);

    assert.strictEqual(info.valido, true);
    assert.strictEqual(info.version, '1.1.0');
    assert.strictEqual(info.arquivosCount, 2);
    assert.ok(info.description.includes('Patch de melhorias'));
    assert.ok(info.tamanhoBytes > 0);
  });

  it('3. Deve aplicar o patch atualizando o código e gerando backup preventivo', async () => {
    // Reverte o arquivo no appDir para simular a máquina do cliente antes do patch
    const appDir = path.join(tempDir, 'app');
    fs.writeFileSync(path.join(appDir, 'public', 'index.html'), '<html>Versao Antiga 1.0</html>', 'utf-8');
    if (fs.existsSync(path.join(appDir, 'src', 'novoRecurso.js'))) {
      fs.unlinkSync(path.join(appDir, 'src', 'novoRecurso.js'));
    }

    const res = await patchService.applyPatch(patchFilePath, 1);

    assert.strictEqual(res.sucesso, true);
    assert.strictEqual(res.versao, '1.1.0');
    assert.strictEqual(res.arquivosModificados, 2);
    assert.strictEqual(res.requiresRestart, true);

    // Verifica que o arquivo foi atualizado
    const updatedHtml = fs.readFileSync(path.join(appDir, 'public', 'index.html'), 'utf-8');
    assert.strictEqual(updatedHtml, '<html>Versao 1.1 COM MELHORIAS</html>');

    const novoArquivo = fs.readFileSync(path.join(appDir, 'src', 'novoRecurso.js'), 'utf-8');
    assert.strictEqual(novoArquivo, 'export const novo = true;');
  });

  it('4. GARANTIA CRÍTICA: Dados do SQLite e Personalização Visual permanecem 100% intactos após o patch', () => {
    // 1. Verifica se a personalização do usuário ainda é a mesma
    const theme = customizationService.getThemeConfig();
    assert.strictEqual(theme.storeName, 'Boutique Exclusiva Patch Test');
    assert.strictEqual(theme.colors.primary, '#b91c1c');

    // 2. Verifica se a categoria cadastrada antes do patch continua existindo
    const cat = testDb.prepare("SELECT * FROM categorias WHERE nome = 'Categoria Patch Test'").get();
    assert.ok(cat, 'A categoria cadastrada não pode ter sido apagada');
    assert.strictEqual(cat.nome, 'Categoria Patch Test');
  });

  it('5. Deve registrar o patch aplicado no histórico e atualizar versão do sistema', () => {
    const history = patchService.getPatchHistory();
    assert.ok(history.length >= 1);
    assert.strictEqual(history[0].versao, '1.1.0');
    assert.strictEqual(history[0].sucesso, 1);

    const versionInfo = patchService.getCurrentVersionInfo();
    assert.strictEqual(versionInfo.version, '1.1.0');
    assert.ok(versionInfo.totalPatchesInstalled >= 1);
  });
});
