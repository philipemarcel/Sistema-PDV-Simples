    // ============================================================================
    // MÓDULO DE PERSONALIZAÇÃO VISUAL, CORES E TEMAS (OPERADOR / ADMIN)
    // ============================================================================
    window.currentCustomization = null;
    window.editingCustomization = null;

    const THEME_PRESETS = [
      {
        key: 'phystems_blue',
        name: 'Phystems Tech Blue',
        subtitle: 'Padrão Oficial Phystems',
        primary: '#2563eb',
        primaryHover: '#1d4ed8',
        primaryLight: '#eff6ff',
        primaryText: '#1d4ed8',
        sidebarBg: '#0f172a',
        sidebarHover: '#1e293b',
        sidebarActive: '#334155',
        appBg: '#f8fafc',
        roseGradient: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 50%, #0f172a 100%)'
      },
      {
        key: 'tech_slate',
        name: 'Tech Minimalista',
        subtitle: 'Slate & Cyan',
        primary: '#0ea5e9',
        primaryHover: '#0284c7',
        primaryLight: '#e0f2fe',
        primaryText: '#0369a1',
        sidebarBg: '#0f172a',
        sidebarHover: '#1e293b',
        sidebarActive: '#334155',
        appBg: '#f8fafc',
        roseGradient: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)'
      },
      {
        key: 'boutique',
        name: 'Boutique Rosé',
        subtitle: 'Estilo Rose Gold',
        primary: '#d1998c',
        primaryHover: '#c08477',
        primaryLight: '#faeee9',
        primaryText: '#9e5246',
        sidebarBg: '#2b1b28',
        sidebarHover: '#382334',
        sidebarActive: '#482c43',
        appBg: '#f8f1e9',
        roseGradient: 'linear-gradient(135deg, #b35648 0%, #a44d41 50%, #944035 100%)'
      },
      {
        key: 'esmeralda',
        name: 'Esmeralda Nobre',
        subtitle: 'Verde & Dourado',
        primary: '#10b981',
        primaryHover: '#059669',
        primaryLight: '#ecfdf5',
        primaryText: '#047857',
        sidebarBg: '#064e3b',
        sidebarHover: '#065f46',
        sidebarActive: '#047857',
        appBg: '#f0fdf4',
        roseGradient: 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
      },
      {
        key: 'safira',
        name: 'Safira Corporativa',
        subtitle: 'Navy & Âmbar',
        primary: '#3b82f6',
        primaryHover: '#2563eb',
        primaryLight: '#eff6ff',
        primaryText: '#1d4ed8',
        sidebarBg: '#1e293b',
        sidebarHover: '#334155',
        sidebarActive: '#475569',
        appBg: '#f1f5f9',
        roseGradient: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)'
      },
      {
        key: 'carvao_ouro',
        name: 'Carvão & Âmbar',
        subtitle: 'Charcoal & Amber',
        primary: '#d97706',
        primaryHover: '#b45309',
        primaryLight: '#fef3c7',
        primaryText: '#92400e',
        sidebarBg: '#1c1917',
        sidebarHover: '#292524',
        sidebarActive: '#44403c',
        appBg: '#fafaf9',
        roseGradient: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)'
      },
      {
        key: 'ametista',
        name: 'Ametista Real',
        subtitle: 'Deep Purple & Lilac',
        primary: '#8b5cf6',
        primaryHover: '#7c3aed',
        primaryLight: '#f5f3ff',
        primaryText: '#6d28d9',
        sidebarBg: '#1e1b4b',
        sidebarHover: '#312e81',
        sidebarActive: '#3730a3',
        appBg: '#fbfaff',
        roseGradient: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)'
      }
    ];

    // Funções utilitárias de cores e WCAG
    function hexToRgb(hex) {
      if (!hex || typeof hex !== 'string') return { r: 0, g: 0, b: 0 };
      let clean = hex.replace('#', '').trim();
      if (clean.length === 3) clean = clean.split('').map(c => c + c).join('');
      if (clean.length !== 6) return { r: 0, g: 0, b: 0 };
      const num = parseInt(clean, 16);
      return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
    }

    function rgbToHex(r, g, b) {
      const clamp = c => Math.min(255, Math.max(0, Math.round(c))).toString(16).padStart(2, '0');
      return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
    }

    function hexToRgba(hex, alpha = 1) {
      const { r, g, b } = hexToRgb(hex);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    function rgbToHsl(r, g, b) {
      r /= 255; g /= 255; b /= 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      let h = 0, s = 0, l = (max + min) / 2;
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

    function getRelativeLuminance(r, g, b) {
      const [rs, gs, bs] = [r, g, b].map(v => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
    }

    function getContrastRatio(rgb1, rgb2) {
      const lum1 = getRelativeLuminance(rgb1.r, rgb1.g, rgb1.b);
      const lum2 = getRelativeLuminance(rgb2.r, rgb2.g, rgb2.b);
      const lighter = Math.max(lum1, lum2);
      const darker = Math.min(lum1, lum2);
      return (lighter + 0.05) / (darker + 0.05);
    }

    function calcWcagContrast(hex, bgHex = '#ffffff') {
      const rgbText = hexToRgb(hex);
      const rgbBg = hexToRgb(bgHex);
      const ratio = getContrastRatio(rgbText, rgbBg);
      return {
        ratio: Math.round(ratio * 100) / 100,
        passesAA: ratio >= 4.5,
        formatted: (Math.round(ratio * 10) / 10).toFixed(1)
      };
    }

    function adjustLightnessHex(hex, deltaL) {
      if (!hex) return hex;
      const rgb = hexToRgb(hex);
      const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
      const newL = Math.max(0.02, Math.min(0.98, l + deltaL));
      const newRgb = hslToRgb(h, s, newL);
      return rgbToHex(newRgb.r, newRgb.g, newRgb.b);
    }

    function updateSidebarScoops(appBg) {
      if (!appBg) return;
      const encBg = encodeURIComponent(appBg);
      let styleEl = document.getElementById('dynamicSidebarScoopStyle');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'dynamicSidebarScoopStyle';
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = `
        .sidebar-active-indicator::before {
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 20 20'%3E%3Cpath d='M20 0v20H0A20 20 0 0 0 20 0z' fill='${encBg}'/%3E%3C/svg%3E") !important;
        }
        .sidebar-active-indicator::after {
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 20 20'%3E%3Cpath d='M0 0h20v20A20 20 0 0 0 0 0z' fill='${encBg}'/%3E%3C/svg%3E") !important;
        }
      `;
    }

    function deriveThemeFromPrimary(primaryHex) {
      const rgb = hexToRgb(primaryHex);
      const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);

      const hoverRgb = hslToRgb(h, Math.min(1, s + 0.05), Math.max(0.14, l - 0.08));
      const lightRgb = hslToRgb(h, Math.max(0.12, s * 0.35), 0.94);
      const sidebarRgb = hslToRgb(h, Math.min(0.26, Math.max(0.10, s * 0.38)), 0.14);
      const sidebarHoverRgb = hslToRgb(h, Math.min(0.28, Math.max(0.12, s * 0.42)), 0.19);
      const sidebarActiveRgb = hslToRgb(h, Math.min(0.32, Math.max(0.14, s * 0.46)), 0.24);
      const appBgRgb = hslToRgb(h, Math.min(0.10, s * 0.18), 0.96);

      // Calibração WCAG AA automática do texto da cor primária
      let textL = l;
      let textRgb = hslToRgb(h, Math.min(0.9, s + 0.1), textL);
      while (getContrastRatio(textRgb, { r: 255, g: 255, b: 255 }) < 4.8 && textL > 0.08) {
        textL -= 0.02;
        textRgb = hslToRgb(h, Math.min(0.95, s + 0.15), textL);
      }

      const gradStartRgb = hslToRgb(h, Math.min(1, s + 0.04), Math.max(0.16, l - 0.03));
      const gradEndRgb = hslToRgb(h, Math.min(1, s + 0.08), Math.max(0.12, l - 0.12));

      return {
        primary: primaryHex,
        primaryHover: rgbToHex(hoverRgb.r, hoverRgb.g, hoverRgb.b),
        primaryLight: rgbToHex(lightRgb.r, lightRgb.g, lightRgb.b),
        primaryText: rgbToHex(textRgb.r, textRgb.g, textRgb.b),
        sidebarBg: rgbToHex(sidebarRgb.r, sidebarRgb.g, sidebarRgb.b),
        sidebarHover: rgbToHex(sidebarHoverRgb.r, sidebarHoverRgb.g, sidebarHoverRgb.b),
        sidebarActive: rgbToHex(sidebarActiveRgb.r, sidebarActiveRgb.g, sidebarActiveRgb.b),
        appBg: rgbToHex(appBgRgb.r, appBgRgb.g, appBgRgb.b),
        cardBg: '#ffffff',
        textMain: rgbToHex(sidebarRgb.r, sidebarRgb.g, sidebarRgb.b),
        roseGradient: `linear-gradient(135deg, ${primaryHex} 0%, ${rgbToHex(gradStartRgb.r, gradStartRgb.g, gradStartRgb.b)} 50%, ${rgbToHex(gradEndRgb.r, gradEndRgb.g, gradEndRgb.b)} 100%)`
      };
    }

    function deriveHeroCardTheme(primaryHex, sidebarHex) {
      if (!primaryHex) return null;
      const pRgb = hexToRgb(primaryHex);
      const pHsl = rgbToHsl(pRgb.r, pRgb.g, pRgb.b);

      let startRgb = hslToRgb(pHsl.h, Math.min(pHsl.s, 0.35), 0.16);
      let endRgb = hslToRgb(pHsl.h, Math.min(pHsl.s, 0.40), 0.08);

      if (sidebarHex) {
        const sRgb = hexToRgb(sidebarHex);
        const sLum = getRelativeLuminance(sRgb.r, sRgb.g, sRgb.b);
        if (sLum < 0.25) {
          startRgb = {
            r: Math.round(startRgb.r * 0.45 + sRgb.r * 0.55),
            g: Math.round(startRgb.g * 0.45 + sRgb.r * 0.55),
            b: Math.round(startRgb.b * 0.45 + sRgb.b * 0.55)
          };
          endRgb = {
            r: Math.round(endRgb.r * 0.35 + sRgb.r * 0.45),
            g: Math.round(endRgb.g * 0.35 + sRgb.r * 0.45),
            b: Math.round(endRgb.b * 0.35 + sRgb.b * 0.45)
          };
        }
      }

      const startHex = rgbToHex(startRgb.r, startRgb.g, startRgb.b);
      const endHex = rgbToHex(endRgb.r, endRgb.g, endRgb.b);

      return {
        bgGradient: `linear-gradient(150deg, ${startHex} 0%, ${endHex} 100%)`,
        borderColor: hexToRgba(primaryHex, 0.32),
        borderHoverColor: primaryHex,
        glowRadial: `radial-gradient(circle, ${hexToRgba(primaryHex, 0.25)} 0%, transparent 70%)`,
        shadow: `0 18px 42px -8px ${hexToRgba(endHex, 0.55)}, inset 0 1px 0 rgba(255, 255, 255, 0.12)`,
        shadowHover: `0 22px 48px -6px ${hexToRgba(primaryHex, 0.28)}`
      };
    }

    // Carregamento e Aplicação do Tema Global
    async function loadAndApplyCustomTheme() {
      try {
        if (!window.api?.getCustomizationConfig) return;
        const res = await window.api.getCustomizationConfig();
        if (res && res.sucesso && res.dados) {
          window.currentCustomization = res.dados;
          window.editingCustomization = JSON.parse(JSON.stringify(res.dados));
          applyThemeToUI(window.currentCustomization);
        }
      } catch (err) {
        console.error('[THEME_LOAD_ERROR]', err);
      }
    }

    function applyThemeToUI(config) {
      if (!config) return;
      window.currentCustomization = config;
      const root = document.documentElement;

      // 1. Variáveis CSS Globais
      if (config.colors) {
        const c = config.colors;
        if (c.primary) {
          root.style.setProperty('--primary-rose', c.primary);
          root.style.setProperty('--primary-rose-hover', c.primaryHover || c.primary);
          root.style.setProperty('--primary-rose-light', c.primaryLight || '#faeee9');
          root.style.setProperty('--primary-rose-subtle', hexToRgba(c.primary, 0.16));
          root.style.setProperty('--primary-rose-glow', hexToRgba(c.primary, 0.28));
          root.style.setProperty('--border-focus', c.primary);

          root.style.setProperty('--primary-blue', c.primaryHover || c.primary);
          root.style.setProperty('--primary-blue-hover', c.primaryHover || c.primary);
          root.style.setProperty('--primary-blue-light', c.primaryLight || '#faeee9');

          // Contraste dinâmico para textos dentro de botões primários
          const btnWhiteContrast = getContrastRatio(hexToRgb(c.primary), { r: 255, g: 255, b: 255 });
          const primaryBtnText = btnWhiteContrast >= 3.0 ? '#ffffff' : '#0f172a';
          root.style.setProperty('--primary-btn-text', primaryBtnText);

          // Sincroniza a barra de rolagem com a cor primária da personalização
          const scrollThumb = hexToRgba(c.primary, 0.45);
          const scrollThumbHover = c.primaryHover || c.primary;
          root.style.setProperty('--scrollbar-thumb', scrollThumb);
          root.style.setProperty('--scrollbar-thumb-hover', scrollThumbHover);
          root.style.setProperty('--scrollbar-track', 'transparent');

          // Atualiza estilos e gradientes dinâmicos dos cards Hero (Dashboard & Relatórios)
          const heroTheme = deriveHeroCardTheme(c.primary, c.sidebarBg);
          if (heroTheme) {
            root.style.setProperty('--hero-card-bg', heroTheme.bgGradient);
            root.style.setProperty('--hero-card-border', heroTheme.borderColor);
            root.style.setProperty('--hero-card-border-hover', heroTheme.borderHoverColor);
            root.style.setProperty('--hero-card-glow', heroTheme.glowRadial);
            root.style.setProperty('--hero-card-shadow', heroTheme.shadow);
            root.style.setProperty('--hero-card-shadow-hover', heroTheme.shadowHover);
          }

          // Atualiza gráfico Sparkline SVG em Relatórios
          const stop1 = document.getElementById('heroSparklineStop1');
          if (stop1) {
            stop1.setAttribute('stop-color', c.primary);
            stop1.style.stopColor = c.primary;
          }
          const stop2 = document.getElementById('heroSparklineStop2');
          if (stop2) {
            stop2.setAttribute('stop-color', c.primary);
            stop2.style.stopColor = c.primary;
          }
          const sparkPath = document.getElementById('heroSparklinePathStroke');
          if (sparkPath) {
            sparkPath.setAttribute('stroke', c.primary);
            sparkPath.style.stroke = c.primary;
          }
          const sparkDot = document.getElementById('heroSparklineCircle');
          if (sparkDot) {
            sparkDot.setAttribute('stroke', c.primary);
            sparkDot.style.stroke = c.primary;
          }
        }

        if (c.primaryText) {
          root.style.setProperty('--primary-rose-text', c.primaryText);
        }

        if (c.roseGradient) {
          root.style.setProperty('--rose-gradient', c.roseGradient);
        }

        if (c.sidebarBg) {
          root.style.setProperty('--sidebar-bg', c.sidebarBg);
          const sHover = c.sidebarHover || adjustLightnessHex(c.sidebarBg, 0.06);
          const sActive = c.sidebarActive || adjustLightnessHex(c.sidebarBg, 0.12);
          root.style.setProperty('--sidebar-hover', sHover);
          root.style.setProperty('--sidebar-active', sActive);
          root.style.setProperty('--dark-surface-gradient', `linear-gradient(180deg, ${sHover} 0%, ${c.sidebarBg} 100%)`);

          const sidebarEl = document.querySelector('.sidebar');
          if (sidebarEl) {
            sidebarEl.style.backgroundColor = c.sidebarBg;
            sidebarEl.style.backgroundImage = `linear-gradient(180deg, ${sHover} 0%, ${c.sidebarBg} 100%)`;
          }
        }

        if (c.appBg) {
          root.style.setProperty('--app-bg', c.appBg);
          updateSidebarScoops(c.appBg);
        }

        if (c.textMain) {
          root.style.setProperty('--text-main', c.textMain);
        }

        // Re-renderiza gráficos de relatórios se carregados na memória
        if (window.lastLoadedReportsData) {
          if (typeof renderTimelineSvg === 'function' && window.lastLoadedReportsData.graficos?.timeline) {
            renderTimelineSvg(window.lastLoadedReportsData.graficos.timeline);
          }
          if (typeof renderRevenuePieChart === 'function') {
            renderRevenuePieChart(window.lastLoadedReportsData);
          }
          if (typeof renderCategoryCharts === 'function' && window.lastLoadedReportsData.graficos?.saidas_por_categoria) {
            renderCategoryCharts(
              window.lastLoadedReportsData.graficos.saidas_por_categoria,
              window.lastLoadedReportsData.metricas?.total_liquido_real || 0
            );
          }
          if (typeof renderAccountingTab === 'function') {
            renderAccountingTab();
          }
          if (typeof renderSalesInfoTabSections === 'function') {
            renderSalesInfoTabSections();
          }
        }
      }

      // 2. Logotipos e Ícone do Programa
      const resolvedLogo = resolveImgSrc(config.logoUrl || 'logo_vector_gradient.png');
      const loginLogo = document.getElementById('loginBrandLogoImg');
      if (loginLogo) loginLogo.src = resolvedLogo;

      const sidebarLogo = document.getElementById('sidebarBrandLogoImg');
      if (sidebarLogo) sidebarLogo.src = resolvedLogo;

      const glassLogo = document.getElementById('loginGlassLogoImg');
      if (glassLogo) glassLogo.src = resolvedLogo;

      // Sincroniza o favicon / ícone do aplicativo com o logotipo da loja
      const faviconLink = document.getElementById('appFavicon') || document.querySelector("link[rel*='icon']");
      if (faviconLink) {
        if (!config.logoUrl || config.logoUrl === 'phystems_logo_transparent.png') {
          faviconLink.href = 'phystems_p_icon.png';
        } else {
          faviconLink.href = `${resolvedLogo}?t=${Date.now()}`;
        }
      }

      // 3. Fundo do Login
      const loginPane = document.getElementById('loginRightPane') || document.querySelector('.login-right-pane');
      if (loginPane && config.loginBgUrl) {
        const resolvedBg = resolveImgSrc(config.loginBgUrl);
        loginPane.style.backgroundImage = `url('${resolvedBg}')`;
      }

      // 4. Textos de Marca e Título da Janela
      const storeName = config.storeName || 'Phystems';
      const storeSub = config.storeSubtitle ?? '';
      const storeSeg = config.storeSegment ?? 'Sistemas Personalizados & Automação Comercial';

      const loginName = document.getElementById('loginBrandName');
      if (loginName) loginName.textContent = `${storeName} ${storeSub}`.trim();

      const loginSub = document.getElementById('loginBrandSubtitle');
      if (loginSub) loginSub.textContent = storeSeg;

      const glassName = document.getElementById('loginGlassStoreName');
      if (glassName) glassName.textContent = storeName;

      const glassSub = document.getElementById('loginGlassStoreSub');
      if (glassSub) glassSub.textContent = storeSub || storeSeg;

      const sidebarName = document.getElementById('sidebarBrandName');
      if (sidebarName) sidebarName.textContent = storeName;

      const sidebarSub = document.getElementById('sidebarBrandSub');
      if (sidebarSub) sidebarSub.textContent = storeSub;

      const dashStore = document.getElementById('dashHeaderStoreName');
      if (dashStore) dashStore.textContent = `${storeName} ${storeSub}`.trim();

      document.title = `${storeName} ${storeSub} • PDV & Gestão`.trim();
    }

    // Funções de formatação para cupom e mensagens
    function getStorePrintName() {
      if (window.currentCustomization && window.currentCustomization.storeName) {
        const s = window.currentCustomization.storeName;
        const sub = window.currentCustomization.storeSubtitle ? ' ' + window.currentCustomization.storeSubtitle : '';
        return `${s}${sub}`.toUpperCase();
      }
      return 'PHYSTEMS • SISTEMAS PERSONALIZADOS';
    }

    function getStoreReceiptFooter() {
      if (window.currentCustomization && window.currentCustomization.receiptFooter) {
        return window.currentCustomization.receiptFooter;
      }
      return 'Phystems • Sistemas Personalizados Sob Medida • www.phystems.com.br';
    }

    function getStoreNameForWhatsApp() {
      if (window.currentCustomization && window.currentCustomization.storeName) {
        const s = window.currentCustomization.storeName;
        const sub = window.currentCustomization.storeSubtitle ? ' ' + window.currentCustomization.storeSubtitle : '';
        return `${s}${sub}`.trim();
      }
      return 'Phystems Sistemas';
    }

    // Painel de Personalização: Renderização da Tela
    function renderCustomizacaoView() {
      if (!window.editingCustomization) {
        window.editingCustomization = JSON.parse(JSON.stringify(window.currentCustomization || {
          storeName: 'Phystems',
          storeSubtitle: 'Sistemas Personalizados',
          storeSegment: 'Sistemas Personalizados & Automação Comercial',
          receiptFooter: 'Phystems • Sistemas Personalizados Sob Medida • www.phystems.com.br',
          logoUrl: 'phystems_logo_transparent.png',
          loginBgUrl: 'phystems_tech_bg.jpg',
          colors: { ...THEME_PRESETS[0] }
        }));
      }

      const cfg = window.editingCustomization;

      // Preenche inputs de texto
      const inputName = document.getElementById('cfgStoreName');
      if (inputName) inputName.value = cfg.storeName || '';

      const inputSub = document.getElementById('cfgStoreSubtitle');
      if (inputSub) inputSub.value = cfg.storeSubtitle || '';

      const inputSeg = document.getElementById('cfgStoreSegment');
      if (inputSeg) inputSeg.value = cfg.storeSegment || '';

      const inputFoot = document.getElementById('cfgReceiptFooter');
      if (inputFoot) inputFoot.value = cfg.receiptFooter || '';

      // Prévia da Logo
      const logoPreview = document.getElementById('customizerLogoPreview');
      if (logoPreview) logoPreview.src = resolveImgSrc(cfg.logoUrl || 'logo_vector_gradient.png');

      // Prévia do Fundo de Login
      const bgThumb = document.getElementById('cfgLoginBgThumb');
      if (bgThumb) {
        const resolvedBg = resolveImgSrc(cfg.loginBgUrl || 'login-bg.jpg');
        bgThumb.style.backgroundImage = `url('${resolvedBg}')`;
      }

      // Color pickers e inputs HEX
      const pColor = cfg.colors?.primary || '#d1998c';
      const sColor = cfg.colors?.sidebarBg || '#2b1b28';
      const aColor = cfg.colors?.appBg || '#f8f1e9';

      const pickerP = document.getElementById('pickerPrimary');
      if (pickerP) pickerP.value = pColor;
      const hexP = document.getElementById('hexPrimary');
      if (hexP) hexP.value = pColor.toUpperCase();

      const pickerS = document.getElementById('pickerSidebar');
      if (pickerS) pickerS.value = sColor;
      const hexS = document.getElementById('hexSidebar');
      if (hexS) hexS.value = sColor.toUpperCase();

      const pickerA = document.getElementById('pickerAppBg');
      if (pickerA) pickerA.value = aColor;
      const hexA = document.getElementById('hexAppBg');
      if (hexA) hexA.value = aColor.toUpperCase();

      // Renderiza Swatches de Cores Extraídas da Logo
      renderExtractedSwatches();

      // Renderiza Grade de Presets
      renderPresetsGrid();

      // Atualiza Indicador WCAG e Mockup
      updateWcagBadge();
      updateLiveMockup();
    }

    function renderExtractedSwatches() {
      const banner = document.getElementById('bannerCoresLogo');
      const container = document.getElementById('swatchesContainer');
      if (!container || !banner) return;

      const palette = window.editingCustomization?.extractedPalette || [];
      if (palette.length === 0) {
        banner.style.display = 'none';
        return;
      }

      banner.style.display = 'flex';
      container.innerHTML = palette.map((hex, idx) => {
        const isCurrent = (window.editingCustomization?.colors?.primary || '').toLowerCase() === hex.toLowerCase();
        return `
          <button type="button" class="extracted-swatch-chip ${isCurrent ? 'active' : ''}" 
                  onclick="selecionarCorExtraida('${hex}')" title="Usar ${hex} como Cor Primária">
            <span class="swatch-color-dot" style="background: ${hex};"></span>
            <span class="swatch-hex-text">${hex.toUpperCase()}</span>
          </button>
        `;
      }).join('');
    }

    function renderPresetsGrid() {
      const container = document.getElementById('presetsGridContainer');
      if (!container) return;

      const curPrimary = (window.editingCustomization?.colors?.primary || '').toLowerCase();

      container.innerHTML = THEME_PRESETS.map(p => {
        const isActive = curPrimary === p.primary.toLowerCase();
        return `
          <div class="preset-card-item ${isActive ? 'active' : ''}" onclick="aplicarPresetTema('${p.key}')">
            <div class="preset-swatch-bar">
              <span class="preset-swatch-band" style="background: ${p.primary};" title="Primária"></span>
              <span class="preset-swatch-band" style="background: ${p.sidebarBg};" title="Sidebar"></span>
              <span class="preset-swatch-band" style="background: ${p.appBg};" title="Fundo"></span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <span class="preset-name-label">${p.name}</span>
              ${isActive ? '<span style="font-size: 10px; color: var(--primary-rose); font-weight: 800;">✓</span>' : ''}
            </div>
          </div>
        `;
      }).join('');
    }

    function updateWcagBadge() {
      const cfg = window.editingCustomization;
      if (!cfg || !cfg.colors) return;

      const primary = cfg.colors.primary || '#d1998c';
      const res = calcWcagContrast(primary, '#ffffff');

      const badge = document.getElementById('wcagBadgeContainer');
      const badgeText = document.getElementById('wcagBadgeText');
      const ratioNum = document.getElementById('wcagRatioNumber');
      const btnCalibrate = document.querySelector('.btn-autocalibrate-wcag');

      if (ratioNum) ratioNum.textContent = `${res.formatted} : 1`;

      if (badge && badgeText) {
        if (res.passesAA) {
          badge.className = 'wcag-compliance-badge';
          badgeText.textContent = `WCAG 2.1 AA Aprovado (${res.formatted}:1)`;
          if (btnCalibrate) {
            btnCalibrate.style.opacity = '0.75';
            btnCalibrate.innerHTML = `<span>${AppIcons.check} Contraste Aprovado</span>`;
          }
        } else {
          badge.className = 'wcag-compliance-badge warning';
          badgeText.textContent = `Atenção: Contraste Baixo (${res.formatted}:1)`;
          if (btnCalibrate) {
            btnCalibrate.style.opacity = '1';
            btnCalibrate.innerHTML = `<span>${AppIcons.refresh} Calibrar Contraste (4.5:1)</span>`;
          }
        }
      }
    }

    function updateLiveMockup() {
      const cfg = window.editingCustomization;
      if (!cfg) return;

      const mLogo = document.getElementById('mockupLogoImg');
      if (mLogo) mLogo.src = resolveImgSrc(cfg.logoUrl || 'logo_vector_gradient.png');

      const mName = document.getElementById('mockupBrandName');
      if (mName) mName.textContent = cfg.storeName || 'Phystems';

      const mSub = document.getElementById('mockupBrandSub');
      if (mSub) mSub.textContent = cfg.storeSubtitle || 'Store';

      const mSidebar = document.getElementById('mockupSidebar');
      if (mSidebar && cfg.colors?.sidebarBg) {
        mSidebar.style.background = cfg.colors.sidebarBg;
      }

      const mMain = document.getElementById('mockupMain');
      if (mMain && cfg.colors?.appBg) {
        mMain.style.background = cfg.colors.appBg;
      }

      const mBadge = document.getElementById('mockupBadge');
      if (mBadge && cfg.colors?.primaryLight && cfg.colors?.primaryText) {
        mBadge.style.background = cfg.colors.primaryLight;
        mBadge.style.color = cfg.colors.primaryText;
      }

      const mBtn = document.getElementById('mockupBtnPrimary');
      if (mBtn && cfg.colors?.primary) {
        mBtn.style.background = cfg.colors.roseGradient || cfg.colors.primary;
      }
    }

    // Ações do Usuário no Painel
    function onCustomizerFieldChange() {
      if (!window.editingCustomization) return;
      window.editingCustomization.storeName = document.getElementById('cfgStoreName')?.value || '';
      window.editingCustomization.storeSubtitle = document.getElementById('cfgStoreSubtitle')?.value || '';
      window.editingCustomization.storeSegment = document.getElementById('cfgStoreSegment')?.value || '';
      window.editingCustomization.receiptFooter = document.getElementById('cfgReceiptFooter')?.value || '';
      updateLiveMockup();
      applyThemeToUI(window.editingCustomization);
    }

    function onCustomizerColorPickerChange(prop, value) {
      if (!window.editingCustomization) return;
      if (!window.editingCustomization.colors) window.editingCustomization.colors = {};

      if (prop === 'primary') {
        const derived = deriveThemeFromPrimary(value);
        window.editingCustomization.colors.primary = derived.primary;
        window.editingCustomization.colors.primaryHover = derived.primaryHover;
        window.editingCustomization.colors.primaryLight = derived.primaryLight;
        window.editingCustomization.colors.primaryText = derived.primaryText;
        window.editingCustomization.colors.roseGradient = derived.roseGradient;
      } else if (prop === 'sidebarBg') {
        window.editingCustomization.colors.sidebarBg = value;
        window.editingCustomization.colors.sidebarHover = adjustLightnessHex(value, 0.06);
        window.editingCustomization.colors.sidebarActive = adjustLightnessHex(value, 0.12);
      } else if (prop === 'appBg') {
        window.editingCustomization.colors.appBg = value;
      } else {
        window.editingCustomization.colors[prop] = value;
      }

      // Sincroniza inputs HEX
      const hexInput = document.getElementById(`hex${prop.charAt(0).toUpperCase() + prop.slice(1)}`);
      if (hexInput) hexInput.value = value.toUpperCase();

      renderPresetsGrid();
      renderExtractedSwatches();
      updateWcagBadge();
      updateLiveMockup();
      applyThemeToUI(window.editingCustomization);
    }

    function onCustomizerHexInputChange(prop, value) {
      if (!value.startsWith('#')) value = '#' + value;
      if (/^#[0-9A-F]{6}$/i.test(value)) {
        const picker = document.getElementById(`picker${prop.charAt(0).toUpperCase() + prop.slice(1)}`);
        if (picker) picker.value = value;
        onCustomizerColorPickerChange(prop, value);
      }
    }

    function selecionarCorExtraida(hex) {
      onCustomizerColorPickerChange('primary', hex);
      const picker = document.getElementById('pickerPrimary');
      if (picker) picker.value = hex;
      const hexInput = document.getElementById('hexPrimary');
      if (hexInput) hexInput.value = hex.toUpperCase();
      showToastNotification(`Cor ${hex.toUpperCase()} aplicada como Primária!`);
    }

    function aplicarTemaSugeridoLogo() {
      if (!window.editingCustomization?.extractedPalette || window.editingCustomization.extractedPalette.length === 0) {
        showToastNotification('Nenhuma paleta extraída disponível para aplicar.', 'warning');
        return;
      }
      const primaryHex = window.editingCustomization.extractedPalette[0];
      const derived = deriveThemeFromPrimary(primaryHex);
      window.editingCustomization.colors = {
        ...window.editingCustomization.colors,
        ...derived
      };
      renderCustomizacaoView();
      applyThemeToUI(window.editingCustomization);
      showToastNotification('Paleta harmônica da logo aplicada com sucesso!');
    }

    function aplicarPresetTema(key) {
      const preset = THEME_PRESETS.find(p => p.key === key);
      if (!preset || !window.editingCustomization) return;

      window.editingCustomization.colors = {
        ...window.editingCustomization.colors,
        primary: preset.primary,
        primaryHover: preset.primaryHover,
        primaryLight: preset.primaryLight,
        primaryText: preset.primaryText,
        sidebarBg: preset.sidebarBg,
        sidebarHover: preset.sidebarHover,
        sidebarActive: preset.sidebarActive,
        appBg: preset.appBg,
        roseGradient: preset.roseGradient
      };

      // Sincroniza inputs
      const pickerP = document.getElementById('pickerPrimary');
      if (pickerP) pickerP.value = preset.primary;
      const hexP = document.getElementById('hexPrimary');
      if (hexP) hexP.value = preset.primary.toUpperCase();

      const pickerS = document.getElementById('pickerSidebar');
      if (pickerS) pickerS.value = preset.sidebarBg;
      const hexS = document.getElementById('hexSidebar');
      if (hexS) hexS.value = preset.sidebarBg.toUpperCase();

      const pickerA = document.getElementById('pickerAppBg');
      if (pickerA) pickerA.value = preset.appBg;
      const hexA = document.getElementById('hexAppBg');
      if (hexA) hexA.value = preset.appBg.toUpperCase();

      renderCustomizacaoView();
      applyThemeToUI(window.editingCustomization);
      showToastNotification(`Tema predefinido "${preset.name}" selecionado!`);
    }

    async function selecionarEUploadaLogo() {
      try {
        if (!window.api?.selecionarImagem || !window.api?.uploadLogoCustomizacao) {
          showToastNotification('Upload de imagem não disponível neste ambiente.', 'error');
          return;
        }

        const dialogRes = await window.api.selecionarImagem();
        if (dialogRes.cancelado || !dialogRes.sucesso) return;

        showToastNotification('Processando imagem e extraindo paleta inteligente...');

        const token = authToken || localStorage.getItem('pdv_token');
        const uploadRes = await window.api.uploadLogoCustomizacao({
          base64Data: dialogRes.base64,
          filename: dialogRes.filename
        }, token);

        if (!uploadRes.sucesso) {
          throw new Error(uploadRes.erro || 'Falha ao processar logo');
        }

        window.editingCustomization.logoUrl = uploadRes.logoUrl;
        if (uploadRes.dominantColors && uploadRes.dominantColors.length > 0) {
          window.editingCustomization.extractedPalette = uploadRes.dominantColors;
          // Aplica automaticamente a paleta sugerida na edição
          if (uploadRes.suggestedTheme) {
            window.editingCustomization.colors = {
              ...window.editingCustomization.colors,
              ...uploadRes.suggestedTheme
            };
          }
        }

        renderCustomizacaoView();
        applyThemeToUI(window.editingCustomization);

        if (window.api?.saveCustomizationConfig) {
          try {
            const saveRes = await window.api.saveCustomizationConfig(window.editingCustomization, token);
            if (saveRes?.sucesso && saveRes.dados) {
              window.currentCustomization = saveRes.dados;
              window.editingCustomization = JSON.parse(JSON.stringify(saveRes.dados));
            }
          } catch (_saveErr) {}
        }

        showToastNotification('Nova logo aplicada automaticamente como ícone do programa!');
      } catch (err) {
        console.error('[UPLOAD_LOGO_ERROR]', err);
        showToastNotification(err.message || 'Erro ao enviar logotipo.', 'error');
      }
    }

    async function restaurarLogoPadrao() {
      if (!window.editingCustomization) return;
      window.editingCustomization.logoUrl = 'phystems_logo_transparent.png';
      renderCustomizacaoView();
      applyThemeToUI(window.editingCustomization);
      if (window.api?.saveCustomizationConfig) {
        try {
          const token = authToken || localStorage.getItem('pdv_token');
          const saveRes = await window.api.saveCustomizationConfig(window.editingCustomization, token);
          if (saveRes?.sucesso && saveRes.dados) {
            window.currentCustomization = saveRes.dados;
            window.editingCustomization = JSON.parse(JSON.stringify(saveRes.dados));
          }
        } catch (_e) {}
      }
      showToastNotification('Logotipo e ícone padrão da Phystems restaurados.');
    }

    async function selecionarEUploadaLoginBg() {
      try {
        if (!window.api?.selecionarImagem || !window.api?.uploadLoginBgCustomizacao) {
          showToastNotification('Upload não disponível.', 'error');
          return;
        }

        const dialogRes = await window.api.selecionarImagem();
        if (dialogRes.cancelado || !dialogRes.sucesso) return;

        showToastNotification('Otimizando imagem de fundo para Full HD...');

        const token = authToken || localStorage.getItem('pdv_token');
        const uploadRes = await window.api.uploadLoginBgCustomizacao({
          base64Data: dialogRes.base64,
          filename: dialogRes.filename
        }, token);

        if (!uploadRes.sucesso) {
          throw new Error(uploadRes.erro || 'Falha ao processar imagem');
        }

        window.editingCustomization.loginBgUrl = uploadRes.loginBgUrl;
        renderCustomizacaoView();
        applyThemeToUI(window.editingCustomization);
        showToastNotification('Nova foto de fundo do login carregada com sucesso!');
      } catch (err) {
        console.error('[UPLOAD_LOGIN_BG_ERROR]', err);
        showToastNotification(err.message || 'Erro ao enviar foto de fundo.', 'error');
      }
    }

    function restaurarLoginBgPadrao() {
      if (!window.editingCustomization) return;
      window.editingCustomization.loginBgUrl = 'phystems_tech_bg.jpg';
      renderCustomizacaoView();
      applyThemeToUI(window.editingCustomization);
      showToastNotification('Plano de fundo tech padrão restaurado na prévia.');
    }

    function autoCalibrarContrasteWCAG() {
      if (!window.editingCustomization?.colors?.primary) return;
      const curPrimary = window.editingCustomization.colors.primary;
      const initialContrast = calcWcagContrast(curPrimary, '#ffffff');

      let calibratedHex = curPrimary;
      if (!initialContrast.passesAA) {
        // Escurece a cor primária progressivamente mantendo o tom até alcançar >= 4.52:1 de contraste
        const rgb = hexToRgb(curPrimary);
        const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
        let curL = l;
        let testRgb = rgb;
        while (getContrastRatio(testRgb, { r: 255, g: 255, b: 255 }) < 4.52 && curL > 0.05) {
          curL -= 0.01;
          testRgb = hslToRgb(h, Math.min(1, s + 0.05), curL);
        }
        calibratedHex = rgbToHex(testRgb.r, testRgb.g, testRgb.b);
      }

      onCustomizerColorPickerChange('primary', calibratedHex);
      const picker = document.getElementById('pickerPrimary');
      if (picker) picker.value = calibratedHex;
      const hexInput = document.getElementById('hexPrimary');
      if (hexInput) hexInput.value = calibratedHex.toUpperCase();

      const newContrast = calcWcagContrast(calibratedHex, '#ffffff');
      showToastNotification(`Contraste calibrado com sucesso para WCAG 2.1 AA (${newContrast.formatted}:1)!`);
    }

    async function salvarPersonalizacaoVisual() {
      const btn = document.getElementById('btnSalvarTema');
      if (btn) btn.disabled = true;

      try {
        onCustomizerFieldChange();
        showToastNotification('Salvando preferências visuais no sistema...');

        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.saveCustomizationConfig(window.editingCustomization, token);
        if (!res || !res.sucesso) {
          throw new Error(res?.erro || 'Erro ao salvar personalização');
        }

        window.currentCustomization = res.dados;
        window.editingCustomization = JSON.parse(JSON.stringify(res.dados));
        applyThemeToUI(window.currentCustomization);
        renderCustomizacaoView();

        showToastNotification('Personalização visual e identidade salvas com sucesso!');
      } catch (err) {
        console.error('[SAVE_THEME_ERROR]', err);
        showToastNotification(err.message || 'Erro ao salvar tema.', 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    function restaurarTemaFabricaPrompt() {
      showConfirmModal(
        'Deseja restaurar todas as configurações visuais para o padrão original de fábrica (Phystems • Sistemas Personalizados)?\n\nTodas as cores e textos serão redefinidos.',
        AppIcons.refresh || AppIcons.settings,
        async () => {
          try {
            showToastNotification('Restaurando tema original...');
            const token = authToken || localStorage.getItem('pdv_token');
            const res = await window.api.resetCustomizationDefault(token);
            if (res && res.sucesso) {
              window.currentCustomization = res.dados;
              window.editingCustomization = JSON.parse(JSON.stringify(res.dados));
              applyThemeToUI(window.currentCustomization);
              renderCustomizacaoView();
              showToastNotification('Tema restaurado com sucesso para o padrão de fábrica!');
            }
          } catch (err) {
            console.error('[RESET_THEME_ERROR]', err);
            showToastNotification(err.message || 'Erro ao restaurar configurações padrão.', 'error');
          }
        }
      );
    }

    // Ouvinte em tempo real para sincronização do ícone do aplicativo
    if (window.api?.onIconUpdated) {
      window.api.onIconUpdated((data) => {
        const faviconLink = document.getElementById('appFavicon') || document.querySelector("link[rel*='icon']");
        if (faviconLink && data?.iconUrl) {
          const resolved = resolveImgSrc(data.iconUrl);
          faviconLink.href = `${resolved}?t=${data.timestamp || Date.now()}`;
        }
      });
    }
