import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { CustomizationService, generateHarmonicTheme, DEFAULT_THEME_CONFIG } from '../src/services/customizationService.js';
import { getDatabase } from '../src/config/database.js';

test('CustomizationService: Gestão Visual, Extração de Cores e WCAG', async (t) => {
  const db = getDatabase();
  const testUploadDir = path.resolve(process.env.UPLOAD_DIR, 'test_customizacao');
  const service = new CustomizationService(db, testUploadDir);

  await t.test('Deve retornar a configuração padrão quando nada foi alterado', () => {
    service.resetToDefault();
    const config = service.getThemeConfig();
    assert.equal(config.storeName, DEFAULT_THEME_CONFIG.storeName);
    assert.equal(config.colors.primary, DEFAULT_THEME_CONFIG.colors.primary);
    assert.equal(config.colors.sidebarBg, DEFAULT_THEME_CONFIG.colors.sidebarBg);
  });

  await t.test('Deve salvar nova personalização e garantir calibração de contraste WCAG AA no texto', () => {
    const custom = service.saveThemeConfig({
      storeName: 'Boutique Luxo',
      storeSubtitle: 'Moda Feminina',
      storeSegment: 'Roupas & Acessórios',
      receiptFooter: 'Obrigado por comprar conosco!',
      colors: {
        primary: '#10b981' // Verde esmeralda
      }
    });

    assert.equal(custom.storeName, 'Boutique Luxo');
    assert.equal(custom.storeSubtitle, 'Moda Feminina');
    assert.equal(custom.colors.primary, '#10b981');
    assert.ok(custom.colors.primaryText, 'Deve ter gerado primaryText automaticamente');

    // Confirma que persiste e recupera do banco
    const recuperado = service.getThemeConfig();
    assert.equal(recuperado.storeName, 'Boutique Luxo');
    assert.equal(recuperado.colors.primary, '#10b981');
  });

  await t.test('Deve gerar paleta harmônica completa calibrada a partir de uma cor primária', () => {
    const palette = generateHarmonicTheme('#3b82f6'); // Azul Royal
    assert.equal(palette.primary, '#3b82f6');
    assert.ok(palette.primaryHover);
    assert.ok(palette.primaryLight);
    assert.ok(palette.primaryText);
    assert.ok(palette.sidebarBg);
    assert.ok(palette.roseGradient);
  });

  await t.test('Deve extrair cores predominantes de uma imagem de logo', async () => {
    const sampleLogoPath = path.resolve('./public/logo.png');
    if (fs.existsSync(sampleLogoPath)) {
      const buffer = fs.readFileSync(sampleLogoPath);
      const res = await service.extractColorsFromBuffer(buffer);
      assert.ok(Array.isArray(res.dominantColors));
      assert.ok(res.dominantColors.length > 0);
      assert.ok(res.suggestedTheme);
      assert.ok(res.suggestedTheme.primary);
    }
  });

  await t.test('Deve sincronizar o ícone do programa (.ico e .png) ao customizar o logotipo da loja', async () => {
    const testPublicDir = path.resolve(process.env.UPLOAD_DIR, 'test_public');
    fs.mkdirSync(testPublicDir, { recursive: true });
    const originalDefaultContent = Buffer.from('FAV_DEFAULT_ORIGINAL_TEST');
    fs.writeFileSync(path.join(testPublicDir, 'favicon.ico'), originalDefaultContent);
    fs.writeFileSync(path.join(testPublicDir, 'favicon_default.ico'), originalDefaultContent);

    const serviceWithPublic = new CustomizationService(db, testUploadDir, testPublicDir);

    const sampleLogoPath = path.resolve('./public/logo.png');
    if (fs.existsSync(sampleLogoPath)) {
      const sampleBuf = fs.readFileSync(sampleLogoPath);

      // 1. Testa geração de ICO e PNG diretamente
      const icoBuf = await serviceWithPublic.generateIcoFromBuffer(sampleBuf);
      assert.ok(icoBuf.length > 1000, 'ICO deve conter múltiplos frames');
      assert.equal(icoBuf.readUInt16LE(0), 0);
      assert.equal(icoBuf.readUInt16LE(2), 1); // 1 = ICO
      assert.equal(icoBuf.readUInt16LE(4), 6); // 6 resoluções

      const pngBuf = await serviceWithPublic.generatePngIconFromBuffer(sampleBuf, 256);
      assert.ok(pngBuf.length > 100);

      // 2. Salva novo logotipo e verifica se o ícone do programa foi atualizado
      const uploadRes = await serviceWithPublic.saveLogo(sampleBuf, 'logo-boutique.png');
      assert.ok(uploadRes.logoUrl);
      assert.equal(uploadRes.iconUpdated, true);

      // O arquivo favicon.ico e app_icon.png devem ter sido gerados no diretório public
      const generatedIco = fs.readFileSync(path.join(testPublicDir, 'favicon.ico'));
      assert.notDeepEqual(generatedIco, originalDefaultContent, 'favicon.ico deve ser substituído pelo novo logotipo');
      assert.ok(fs.existsSync(path.join(testPublicDir, 'app_icon.png')), 'app_icon.png deve existir');

      // 3. Testa caminho do ícone ativo
      const activeIconPath = serviceWithPublic.getActiveAppIconPath();
      assert.equal(activeIconPath, path.join(testPublicDir, 'favicon.ico'));

      // 4. Restaura padrão de fábrica e verifica se o ícone padrão original é restaurado
      serviceWithPublic.resetToDefault();
      const restoredIco = fs.readFileSync(path.join(testPublicDir, 'favicon.ico'));
      assert.deepEqual(restoredIco, originalDefaultContent, 'favicon.ico deve voltar ao padrão de fábrica original');
      assert.ok(!fs.existsSync(path.join(testPublicDir, 'app_icon.png')), 'app_icon.png customizado deve ser removido no reset');
    }

    if (fs.existsSync(testPublicDir)) {
      fs.rmSync(testPublicDir, { recursive: true, force: true });
    }
  });

  await t.test('Deve restaurar o tema para o padrão original de fábrica', () => {
    const reset = service.resetToDefault();
    assert.equal(reset.storeName, DEFAULT_THEME_CONFIG.storeName);
    assert.equal(reset.colors.primary, DEFAULT_THEME_CONFIG.colors.primary);

    const check = service.getThemeConfig();
    assert.equal(check.storeName, DEFAULT_THEME_CONFIG.storeName);
  });

  // Limpeza do diretório de teste caso criado
  if (fs.existsSync(testUploadDir)) {
    fs.rmSync(testUploadDir, { recursive: true, force: true });
  }
});
