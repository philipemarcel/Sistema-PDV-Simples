import sharp from 'sharp';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDatabase } from '../config/database.js';
import { ENV } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Utilitários de Cor e WCAG 2.1 AA
 */
function clamp(val, min = 0, max = 255) {
  return Math.min(max, Math.max(min, val));
}

function hexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return { r: 0, g: 0, b: 0 };
  let clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean.split('').map(c => c + c).join('');
  }
  if (clean.length !== 6) return { r: 0, g: 0, b: 0 };
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

function rgbToHex(r, g, b) {
  const toHex = c => Math.round(clamp(c)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h: h * 360, s, l };
}

function hslToRgb(h, s, l) {
  h = (h % 360 + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r1 = 0, g1 = 0, b1 = 0;
  if (h < 60) { r1 = c; g1 = x; b1 = 0; }
  else if (h < 120) { r1 = x; g1 = c; b1 = 0; }
  else if (h < 180) { r1 = 0; g1 = c; b1 = x; }
  else if (h < 240) { r1 = 0; g1 = x; b1 = c; }
  else if (h < 300) { r1 = x; g1 = 0; b1 = c; }
  else { r1 = c; g1 = 0; b1 = x; }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255)
  };
}

/**
 * Calcula luminância relativa sRGB conforme especificação WCAG 2.1
 */
function getRelativeLuminance(r, g, b) {
  const [rs, gs, bs] = [r, g, b].map(val => {
    val /= 255;
    return val <= 0.03928 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * Calcula a taxa de contraste (WCAG 2.1) entre duas cores RGB
 */
function getContrastRatio(rgb1, rgb2) {
  const lum1 = getRelativeLuminance(rgb1.r, rgb1.g, rgb1.b);
  const lum2 = getRelativeLuminance(rgb2.r, rgb2.g, rgb2.b);
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Garante que a cor de texto atinja no mínimo ratio de 4.5:1 (WCAG AA) contra fundo branco
 */
function ensureAccessibleTextColor(baseRgb, minRatio = 4.5) {
  const white = { r: 255, g: 255, b: 255 };
  let { h, s, l } = rgbToHsl(baseRgb.r, baseRgb.g, baseRgb.b);
  
  // Se o contraste já passa com folga, verifica se é aceitável
  let currentRgb = hslToRgb(h, Math.min(0.85, s + 0.05), l);
  let ratio = getContrastRatio(currentRgb, white);

  // Escurece gradativamente se não atingir 4.5:1
  while (ratio < minRatio && l > 0.08) {
    l -= 0.02;
    currentRgb = hslToRgb(h, Math.min(0.9, s + 0.1), l);
    ratio = getContrastRatio(currentRgb, white);
  }

  return rgbToHex(currentRgb.r, currentRgb.g, currentRgb.b);
}

/**
 * Gera uma paleta de cores harmoniosa, sofisticada e acessível a partir de uma cor primária
 */
export function generateHarmonicTheme(primaryHex) {
  const rgb = hexToRgb(primaryHex);
  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);

  // Hover: escurece levemente mantendo saturação
  const hoverRgb = hslToRgb(h, Math.min(1, s + 0.05), Math.max(0.15, l - 0.08));
  const primaryHover = rgbToHex(hoverRgb.r, hoverRgb.g, hoverRgb.b);

  // Light / Tint: tom pastel muito suave para badges e active-subtle
  const lightRgb = hslToRgb(h, Math.max(0.15, s * 0.4), 0.94);
  const primaryLight = rgbToHex(lightRgb.r, lightRgb.g, lightRgb.b);

  // Texto legível (WCAG AA >= 4.5:1 contra cards brancos)
  const primaryText = ensureAccessibleTextColor(rgb, 4.8);

  // Sidebar: tom escuro sofisticado ancorado na matiz da marca
  const sidebarRgb = hslToRgb(h, Math.min(0.28, Math.max(0.10, s * 0.4)), 0.14);
  const sidebarBg = rgbToHex(sidebarRgb.r, sidebarRgb.g, sidebarRgb.b);

  const sidebarHoverRgb = hslToRgb(h, Math.min(0.30, Math.max(0.12, s * 0.45)), 0.19);
  const sidebarHover = rgbToHex(sidebarHoverRgb.r, sidebarHoverRgb.g, sidebarHoverRgb.b);

  const sidebarActiveRgb = hslToRgb(h, Math.min(0.35, Math.max(0.15, s * 0.5)), 0.24);
  const sidebarActive = rgbToHex(sidebarActiveRgb.r, sidebarActiveRgb.g, sidebarActiveRgb.b);

  // App Background: tom neutro suave com toque sutil da matiz
  const appBgRgb = hslToRgb(h, Math.min(0.12, s * 0.2), 0.96);
  const appBg = rgbToHex(appBgRgb.r, appBgRgb.g, appBgRgb.b);

  // Gradiente primário elegante
  const gradStartRgb = hslToRgb(h, Math.min(1, s + 0.05), Math.max(0.15, l - 0.04));
  const gradEndRgb = hslToRgb(h, Math.min(1, s + 0.1), Math.max(0.12, l - 0.12));
  const roseGradient = `linear-gradient(135deg, ${primaryHex} 0%, ${rgbToHex(gradStartRgb.r, gradStartRgb.g, gradStartRgb.b)} 50%, ${rgbToHex(gradEndRgb.r, gradEndRgb.g, gradEndRgb.b)} 100%)`;

  return {
    primary: primaryHex,
    primaryHover,
    primaryLight,
    primaryText,
    sidebarBg,
    sidebarHover,
    sidebarActive,
    appBg,
    cardBg: '#ffffff',
    textMain: sidebarBg, // cor sólida de texto principal derivada do tom escuro da marca
    roseGradient
  };
}

export const DEFAULT_THEME_CONFIG = {
  storeName: 'Phystems',
  storeSubtitle: 'Sistemas Personalizados',
  storeSegment: 'Sistemas Personalizados & Automação Comercial',
  receiptFooter: 'Phystems • Sistemas Personalizados Sob Medida • www.phystems.com.br',
  logoUrl: 'phystems_logo_transparent.png',
  loginBgUrl: 'phystems_tech_bg.jpg',
  colors: {
    primary: '#2563eb',
    primaryHover: '#1d4ed8',
    primaryLight: '#eff6ff',
    primaryText: '#1d4ed8',
    sidebarBg: '#0f172a',
    sidebarHover: '#1e293b',
    sidebarActive: '#334155',
    appBg: '#f8fafc',
    cardBg: '#ffffff',
    textMain: '#0f172a',
    roseGradient: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 50%, #0f172a 100%)'
  },
  extractedPalette: [
    '#2563eb',
    '#1d4ed8',
    '#00c6fc',
    '#0f172a',
    '#eff6ff',
    '#38bdf8'
  ]
};

export class CustomizationService {
  constructor(db = null, uploadDir = null, publicDir = null) {
    this._customDb = db;
    this.uploadDir = uploadDir || path.resolve(ENV.UPLOAD_DIR, 'customizacao');
    this.publicDir = publicDir || path.resolve(__dirname, '../../public');
    this.ensureDirectoryExists();
    this._ensureDefaultFaviconBackup();
  }

  get db() {
    return this._customDb || getDatabase();
  }

  ensureDirectoryExists() {
    if (this.uploadDir && !fs.existsSync(this.uploadDir)) {
      try {
        fs.mkdirSync(this.uploadDir, { recursive: true });
      } catch (e) {}
    }
    if (this.publicDir && !fs.existsSync(this.publicDir)) {
      try {
        fs.mkdirSync(this.publicDir, { recursive: true });
      } catch (e) {}
    }
  }

  _ensureDefaultFaviconBackup() {
    try {
      if (!this.publicDir) return;
      const favPath = path.join(this.publicDir, 'favicon.ico');
      const backupPath = path.join(this.publicDir, 'favicon_default.ico');
      if (fs.existsSync(favPath) && !fs.existsSync(backupPath)) {
        fs.copyFileSync(favPath, backupPath);
      }
    } catch (e) {}
  }

  /**
   * Constrói um buffer de ícone .ico do Windows multi-resolução com suporte a transparência RGBA
   */
  async generateIcoFromBuffer(imageBuffer) {
    if (!imageBuffer || imageBuffer.length === 0) {
      throw new Error('Buffer de imagem inválido para geração de ícone.');
    }
    const sizes = [16, 32, 48, 64, 128, 256];
    const pngBuffers = [];

    for (const s of sizes) {
      const buf = await sharp(imageBuffer)
        .resize(s, s, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 }
        })
        .png()
        .toBuffer();
      pngBuffers.push({ size: s, buffer: buf });
    }

    const count = pngBuffers.length;
    const headerSize = 6 + count * 16;
    let offset = headerSize;
    const entries = [];

    for (const item of pngBuffers) {
      const entry = Buffer.alloc(16);
      entry.writeUInt8(item.size === 256 ? 0 : item.size, 0);
      entry.writeUInt8(item.size === 256 ? 0 : item.size, 1);
      entry.writeUInt8(0, 2);
      entry.writeUInt8(0, 3);
      entry.writeUInt16LE(1, 4);
      entry.writeUInt16LE(32, 6);
      entry.writeUInt32LE(item.buffer.length, 8);
      entry.writeUInt32LE(offset, 12);
      offset += item.buffer.length;
      entries.push(entry);
    }

    const dir = Buffer.alloc(6);
    dir.writeUInt16LE(0, 0);
    dir.writeUInt16LE(1, 2);
    dir.writeUInt16LE(count, 4);

    return Buffer.concat([dir, ...entries, ...pngBuffers.map(p => p.buffer)]);
  }

  /**
   * Constrói um buffer de ícone PNG quadrado de alta resolução (256x256)
   */
  async generatePngIconFromBuffer(imageBuffer, size = 256) {
    if (!imageBuffer || imageBuffer.length === 0) {
      throw new Error('Buffer de imagem inválido para geração de PNG.');
    }
    return await sharp(imageBuffer)
      .resize(size, size, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      })
      .png()
      .toBuffer();
  }

  /**
   * Retorna o caminho do arquivo de ícone (.ico ou .png) ativo do programa
   */
  getActiveAppIconPath() {
    try {
      if (this.publicDir) {
        const favIco = path.join(this.publicDir, 'favicon.ico');
        if (fs.existsSync(favIco)) return favIco;

        const appPng = path.join(this.publicDir, 'app_icon.png');
        if (fs.existsSync(appPng)) return appPng;

        const defaultIco = path.join(this.publicDir, 'favicon_default.ico');
        if (fs.existsSync(defaultIco)) return defaultIco;
      }
      if (this.uploadDir) {
        const uploadIco = path.join(this.uploadDir, 'app_icon.ico');
        if (fs.existsSync(uploadIco)) return uploadIco;
      }
    } catch (e) {}

    return path.join(this.publicDir || '', 'favicon.ico');
  }

  /**
   * Retorna o caminho do ícone .ico com hash único (para evitar cache do Explorer/Taskbar do Windows)
   */
  getActiveTaskbarIcoPath() {
    try {
      if (this.uploadDir && fs.existsSync(this.uploadDir)) {
        const files = fs.readdirSync(this.uploadDir)
          .filter(f => /^app_icon_[a-f0-9]+\.ico$/i.test(f))
          .map(f => ({
            fullPath: path.join(this.uploadDir, f),
            mtime: fs.statSync(path.join(this.uploadDir, f)).mtimeMs
          }))
          .sort((a, b) => b.mtime - a.mtime);
        if (files.length > 0) return files[0].fullPath;

        const uploadIco = path.join(this.uploadDir, 'app_icon.ico');
        if (fs.existsSync(uploadIco)) return uploadIco;
      }
    } catch (e) {}

    return this.getActiveAppIconPath();
  }

  /**
   * Retorna o caminho do ícone PNG de alta resolução ativo (para nativeImage do Electron)
   */
  getActiveAppPngPath() {
    try {
      if (this.uploadDir) {
        const uploadPng = path.join(this.uploadDir, 'app_icon.png');
        if (fs.existsSync(uploadPng)) return uploadPng;
      }
      if (this.publicDir) {
        const publicPng = path.join(this.publicDir, 'app_icon.png');
        if (fs.existsSync(publicPng)) return publicPng;

        const defaultPng = path.join(this.publicDir, 'phystems_p_icon.png');
        if (fs.existsSync(defaultPng)) return defaultPng;
      }
    } catch (e) {}

    return this.getActiveAppIconPath();
  }

  /**
   * Sincroniza o ícone do programa (.ico e .png) com o logotipo da loja
   * Se buffer for fornecido, usa-o diretamente. Caso contrário, busca a logo configurada no banco.
   */
  async syncAppIconWithLogo(buffer = null) {
    try {
      let imageBuffer = buffer;

      if (!imageBuffer) {
        const theme = this.getThemeConfig();
        const logoUrl = theme.logoUrl;

        // Se estiver usando o logotipo padrão de fábrica, restaura o favicon padrão
        if (!logoUrl || logoUrl === DEFAULT_THEME_CONFIG.logoUrl || logoUrl === 'phystems_logo_transparent.png') {
          return this.restoreDefaultAppIcon();
        }

        // Tenta localizar a imagem do logotipo no disco
        const filename = path.basename(logoUrl);
        const candidates = [
          path.join(this.uploadDir, filename),
          path.join(this.publicDir, filename),
          path.resolve(logoUrl)
        ];

        let foundPath = null;
        for (const c of candidates) {
          if (fs.existsSync(c)) {
            foundPath = c;
            break;
          }
        }

        if (foundPath) {
          imageBuffer = fs.readFileSync(foundPath);
        } else {
          console.warn('[CUSTOMIZATION] Arquivo de logo não encontrado para sincronizar ícone:', logoUrl);
          return { sucesso: false, erro: 'Arquivo de logo não encontrado' };
        }
      }

      // Gera os buffers de ícone
      const icoBuffer = await this.generateIcoFromBuffer(imageBuffer);
      const pngBuffer = await this.generatePngIconFromBuffer(imageBuffer, 256);
      const iconHash = crypto.createHash('sha256').update(icoBuffer).digest('hex').slice(0, 8);

      const targetIcoPublic = path.join(this.publicDir, 'favicon.ico');
      const targetPngPublic = path.join(this.publicDir, 'app_icon.png');
      const targetIcoUpload = path.join(this.uploadDir, 'app_icon.ico');
      const targetHashedIcoUpload = path.join(this.uploadDir, `app_icon_${iconHash}.ico`);
      const targetPngUpload = path.join(this.uploadDir, 'app_icon.png');

      if (this.uploadDir && fs.existsSync(this.uploadDir)) {
        try {
          for (const f of fs.readdirSync(this.uploadDir)) {
            if (/^app_icon_[a-f0-9]+\.ico$/i.test(f) && f !== `app_icon_${iconHash}.ico`) {
              try { fs.unlinkSync(path.join(this.uploadDir, f)); } catch (_e) {}
            }
          }
          fs.writeFileSync(targetHashedIcoUpload, icoBuffer);
          fs.writeFileSync(targetIcoUpload, icoBuffer);
          fs.writeFileSync(targetPngUpload, pngBuffer);
        } catch (upErr) {
          console.warn('[CUSTOMIZATION] Aviso ao gravar ícone na pasta de uploads:', upErr.message);
        }
      }

      if (this.publicDir && fs.existsSync(this.publicDir)) {
        try {
          fs.writeFileSync(targetIcoPublic, icoBuffer);
          fs.writeFileSync(targetPngPublic, pngBuffer);
        } catch (pubErr) {
          console.warn('[CUSTOMIZATION] Aviso ao gravar ícone na pasta public:', pubErr.message);
        }
      }

      return {
        sucesso: true,
        isDefault: false,
        iconHash,
        icoPath: targetIcoPublic,
        taskbarIcoPath: fs.existsSync(targetHashedIcoUpload) ? targetHashedIcoUpload : targetIcoPublic,
        pngPath: fs.existsSync(targetPngUpload) ? targetPngUpload : targetPngPublic
      };
    } catch (err) {
      console.error('[CUSTOMIZATION] Erro ao sincronizar ícone do programa com o logotipo:', err);
      return { sucesso: false, erro: err.message };
    }
  }

  /**
   * Restaura o ícone original de fábrica do programa
   */
  restoreDefaultAppIcon() {
    try {
      const defaultIco = path.join(this.publicDir, 'favicon_default.ico');
      const targetIco = path.join(this.publicDir, 'favicon.ico');
      const targetPng = path.join(this.publicDir, 'app_icon.png');

      if (fs.existsSync(defaultIco)) {
        try { fs.copyFileSync(defaultIco, targetIco); } catch (e) {}
      }

      if (fs.existsSync(targetPng)) {
        try { fs.unlinkSync(targetPng); } catch (e) {}
      }

      if (this.uploadDir && fs.existsSync(this.uploadDir)) {
        for (const f of fs.readdirSync(this.uploadDir)) {
          if (/^app_icon(_[a-f0-9]+)?\.(ico|png)$/i.test(f)) {
            try { fs.unlinkSync(path.join(this.uploadDir, f)); } catch (e) {}
          }
        }
      }

      return {
        sucesso: true,
        isDefault: true,
        icoPath: targetIco
      };
    } catch (err) {
      console.error('[CUSTOMIZATION] Erro ao restaurar ícone padrão:', err);
      return { sucesso: false, erro: err.message };
    }
  }

  /**
   * Obtém a configuração de personalização atual do sistema.
   * Materializa o tema efetivo, inclusive valores padrão ainda não salvos.
   * Assim uma atualização dos padrões do código não troca a identidade da loja.
   */
  getThemeConfig() {
    try {
      const stmt = this.db.prepare(`
        SELECT valor FROM configuracoes WHERE chave = 'customizacao_tema'
      `);
      const row = stmt.get();

      const parsed = row?.valor ? JSON.parse(row.valor) : {};
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Personalização salva inválida.');
      const effective = {
        ...DEFAULT_THEME_CONFIG,
        ...parsed,
        colors: {
          ...DEFAULT_THEME_CONFIG.colors,
          ...(parsed.colors || {})
        }
      };
      const serialized = JSON.stringify(effective);
      if (!row || serialized !== JSON.stringify(parsed)) {
        this.db.prepare(`INSERT INTO configuracoes(chave,valor) VALUES('customizacao_tema',?)
          ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_em=CURRENT_TIMESTAMP`).run(serialized);
      }
      return structuredClone(effective);
    } catch (err) {
      console.error('[CUSTOMIZATION_GET_ERROR]', err.message);
      throw new Error('Não foi possível carregar a personalização da loja: ' + err.message);
    }
  }

  /**
   * Salva a configuração de personalização visual no banco de dados.
   */
  saveThemeConfig(config, adminUserId = null) {
    if (!config || typeof config !== 'object') {
      throw new Error('Configuração inválida fornecida.');
    }

    const current = this.getThemeConfig();
    const updated = {
      storeName: (config.storeName || current.storeName || 'Minha Loja').trim(),
      storeSubtitle: (config.storeSubtitle !== undefined ? config.storeSubtitle : current.storeSubtitle || '').trim(),
      storeSegment: (config.storeSegment !== undefined ? config.storeSegment : current.storeSegment || '').trim(),
      receiptFooter: (config.receiptFooter !== undefined ? config.receiptFooter : current.receiptFooter || '').trim(),
      logoUrl: config.logoUrl || current.logoUrl || 'logo_vector_gradient.png',
      loginBgUrl: config.loginBgUrl || current.loginBgUrl || 'login-bg.jpg',
      colors: {
        ...current.colors,
        ...(config.colors || {})
      },
      extractedPalette: Array.isArray(config.extractedPalette) ? config.extractedPalette : current.extractedPalette
    };

    // Garante que o texto primário respeite contraste WCAG AA caso o usuário tenha trocado só a cor primária
    if (updated.colors.primary && !config.colors?.primaryText) {
      const pRgb = hexToRgb(updated.colors.primary);
      updated.colors.primaryText = ensureAccessibleTextColor(pRgb, 4.5);
    }

    const jsonStr = JSON.stringify(updated);
    const stmt = this.db.prepare(`
      INSERT INTO configuracoes (chave, valor, atualizado_em)
      VALUES ('customizacao_tema', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(chave) DO UPDATE SET
        valor = excluded.valor,
        atualizado_em = CURRENT_TIMESTAMP
    `);
    stmt.run(jsonStr);

    if (adminUserId) {
      try {
        const auditStmt = this.db.prepare(`
          INSERT INTO auditoria_logs (usuario_id, acao, detalhes)
          VALUES (?, 'PERSONALIZACAO_ATUALIZADA', ?)
        `);
        auditStmt.run(adminUserId, `Personalização visual atualizada: ${updated.storeName}`);
      } catch (e) {
        // auditoria opcional
      }
    }

    return updated;
  }

  /**
   * Restaura para as configurações padrão do sistema (PDV Simples Phystems).
   */
  resetToDefault(adminUserId = null) {
    const stmt = this.db.prepare(`
      DELETE FROM configuracoes WHERE chave = 'customizacao_tema'
    `);
    stmt.run();

    try {
      this.restoreDefaultAppIcon();
    } catch (e) {}

    if (adminUserId) {
      try {
        const auditStmt = this.db.prepare(`
          INSERT INTO auditoria_logs (usuario_id, acao, detalhes)
          VALUES (?, 'PERSONALIZACAO_RESTAURADA', 'Tema restaurado para o padrão original de fábrica.')
        `);
        auditStmt.run(adminUserId);
      } catch (e) {}
    }

    return this.getThemeConfig();
  }

  /**
   * Extrai cores predominantes e gera sugestão harmônica com base em um buffer de imagem.
   */
  async extractColorsFromBuffer(buffer) {
    if (!buffer || buffer.length === 0) {
      return { dominantColors: DEFAULT_THEME_CONFIG.extractedPalette, suggestedTheme: DEFAULT_THEME_CONFIG.colors };
    }

    try {
      // Amostra a imagem em 64x64 com canal alfa
      const { data, info } = await sharp(buffer)
        .resize(64, 64, { fit: 'inside' })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const colorBins = {};
      const step = info.channels;

      for (let i = 0; i < data.length; i += step) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = step === 4 ? data[i + 3] : 255;

        // Ignora pixels transparentes
        if (a < 60) continue;

        const { s, l } = rgbToHsl(r, g, b);

        // Ignora fundos quase brancos puros ou cinzas claríssimos sem saturação
        if ((r > 235 && g > 235 && b > 235) || (l > 0.92 && s < 0.15)) continue;
        // Ignora pretos absolutos
        if (l < 0.04 || (r < 25 && g < 25 && b < 25)) continue;

        // Agrupa em intervalos de 18 para agrupar tons similares
        const qr = Math.min(255, Math.round(r / 18) * 18);
        const qg = Math.min(255, Math.round(g / 18) * 18);
        const qb = Math.min(255, Math.round(b / 18) * 18);

        const key = `${qr},${qg},${qb}`;
        if (!colorBins[key]) {
          colorBins[key] = { r: qr, g: qg, b: qb, count: 0, s, l };
        }
        colorBins[key].count++;
      }

      // Pontua os grupos favorecendo saturação e relevância
      const candidates = Object.values(colorBins).sort((a, b) => {
        // Dá peso maior a cores cromáticas/vibrantes sobre cinzas opacos
        const scoreA = a.count * (a.s * 1.8 + 0.3);
        const scoreB = b.count * (b.s * 1.8 + 0.3);
        return scoreB - scoreA;
      });

      // Seleciona as cores mais distintas entre si (distância euclidiana mínima)
      const selectedRgbList = [];
      for (const item of candidates) {
        if (selectedRgbList.length >= 6) break;

        const isTooClose = selectedRgbList.some(existing => {
          const dist = Math.sqrt(
            Math.pow(item.r - existing.r, 2) +
            Math.pow(item.g - existing.g, 2) +
            Math.pow(item.b - existing.b, 2)
          );
          return dist < 42; // distância mínima perceptível
        });

        if (!isTooClose) {
          selectedRgbList.push(item);
        }
      }

      // Se não encontrou cores suficientes (ex: imagem monocromática)
      if (selectedRgbList.length === 0) {
        selectedRgbList.push({ r: 209, g: 153, b: 140 }); // fallback rose
      }

      const dominantColors = selectedRgbList.map(c => rgbToHex(c.r, c.g, c.b));

      // A primeira cor é a principal da marca
      const bestPrimary = dominantColors[0];
      const suggestedTheme = generateHarmonicTheme(bestPrimary);

      return {
        dominantColors,
        suggestedTheme
      };
    } catch (err) {
      console.error('[EXTRACT_COLORS_ERROR]', err.message);
      return {
        dominantColors: DEFAULT_THEME_CONFIG.extractedPalette,
        suggestedTheme: DEFAULT_THEME_CONFIG.colors
      };
    }
  }

  /**
   * Processa e salva a nova logo da loja, extraindo automaticamente as cores
   */
  async saveLogo(buffer, originalFilename = 'logo') {
    if (!buffer || buffer.length === 0) {
      throw new Error('Nenhum arquivo de imagem recebido.');
    }

    const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const filename = `logo_${uniqueSuffix}.webp`;
    const outputPath = path.join(this.uploadDir, filename);

    // Otimiza e salva a logo em WebP preservando transparência e nitidez
    await sharp(buffer)
      .resize({
        width: 800,
        height: 800,
        fit: 'inside',
        withoutEnlargement: true
      })
      .webp({ quality: 90, effort: 4 })
      .toFile(outputPath);

    const logoUrl = `/uploads/customizacao/${filename}`;

    // Sincroniza o ícone do programa (.ico e .png) com o novo logotipo da loja
    try {
      await this.syncAppIconWithLogo(buffer);
    } catch (iconErr) {
      console.warn('[CUSTOMIZATION] Aviso ao sincronizar ícone do aplicativo com a logo:', iconErr.message);
    }

    // Extrai paleta de cores
    const { dominantColors, suggestedTheme } = await this.extractColorsFromBuffer(buffer);

    // Persiste imediatamente a nova logoUrl no banco de dados para que o logotipo e o ícone
    // permaneçam ativos mesmo se o aplicativo for fechado antes de clicar em "Salvar Alterações"
    try {
      const currentTheme = this.getThemeConfig();
      this.saveThemeConfig({
        ...currentTheme,
        logoUrl,
        extractedPalette: dominantColors && dominantColors.length > 0 ? dominantColors : currentTheme.extractedPalette
      });
    } catch (persistErr) {
      console.warn('[CUSTOMIZATION] Aviso ao persistir logoUrl automaticamente:', persistErr.message);
    }

    return {
      logoUrl,
      dominantColors,
      suggestedTheme,
      iconUpdated: true
    };
  }

  /**
   * Processa e salva imagem de fundo da tela de login
   */
  async saveLoginBackground(buffer, originalFilename = 'login_bg') {
    if (!buffer || buffer.length === 0) {
      throw new Error('Nenhum arquivo de imagem recebido.');
    }

    const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const filename = `login_bg_${uniqueSuffix}.webp`;
    const outputPath = path.join(this.uploadDir, filename);

    // Redimensiona para resolução Full HD com proporção preservada
    await sharp(buffer)
      .resize({
        width: 1920,
        height: 1080,
        fit: 'cover',
        withoutEnlargement: true
      })
      .webp({ quality: 82, effort: 3 })
      .toFile(outputPath);

    const loginBgUrl = `/uploads/customizacao/${filename}`;
    return { loginBgUrl };
  }
}
