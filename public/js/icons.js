    const safeUiActions = new Set(["abrirMovimentacaoEstoqueDeVg","abrirEdicaoProdutoDeVg","openEditProductModal","openStockModal","deleteProduct","removePromotionProduct","openPasswordModal","confirmarInativarUsuario","confirmarExcluirUsuario","updateCartItemQty","removeCartItem","restaurarBackupAutomaticoEspecifico"]);
    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-ui-action]');
      if (!button || !safeUiActions.has(button.dataset.uiAction)) return;
      const handler = window[button.dataset.uiAction];
      if (typeof handler === 'function') handler(...JSON.parse(button.dataset.uiArgs));
    });
    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-reminder]');
      if (!button) return;
      const data = JSON.parse(button.dataset.reminder);
      enviarLembreteWhatsApp(data.tel, data.nome, data.valor, data.dataVenc, data.parcelaStr, data.atrasada);
    });

    // BIBLIOTECA DE ÍCONES VETORIAIS DE ALTA PRECISÃO (SVG)
    const AppIcons = {
      "exclamation": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v10"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/></svg>',
      "dashboard": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><rect width=\"7\" height=\"9\" x=\"3\" y=\"3\" rx=\"1.5\"/><rect width=\"7\" height=\"5\" x=\"14\" y=\"3\" rx=\"1.5\"/><rect width=\"7\" height=\"9\" x=\"14\" y=\"12\" rx=\"1.5\"/><rect width=\"7\" height=\"5\" x=\"3\" y=\"16\" rx=\"1.5\"/></svg>",
      "package": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"m7.5 4.27 9 5.15\"/><path d=\"M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z\"/><path d=\"m3.3 7 8.7 5 8.7-5\"/><path d=\"M12 22V12\"/></svg>",
      "cart": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><circle cx=\"8\" cy=\"21\" r=\"1\"/><circle cx=\"19\" cy=\"21\" r=\"1\"/><path d=\"M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12\"/></svg>",
      "tag": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z\"/><circle cx=\"7\" cy=\"7\" r=\"1.5\" fill=\"currentColor\"/></svg>",
      "user": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"8\" r=\"5\"/><path d=\"M20 21a8 8 0 0 0-16 0\"/></svg>",
      "users": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.87\"/><path d=\"M16 3.13a4 4 0 0 1 0 7.75\"/></svg>",
      "reports": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M3 3v18h18\"/><path d=\"m19 9-5 5-4-4-3 3\"/></svg>",
      "backup": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><ellipse cx=\"12\" cy=\"5\" rx=\"9\" ry=\"3\"/><path d=\"M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5\"/><path d=\"M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3\"/></svg>",
      "logout": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4\"/><polyline points=\"16 17 21 12 16 7\"/><line x1=\"21\" x2=\"9\" y1=\"12\" y2=\"12\"/></svg>",
      "power": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M18.36 6.64a9 9 0 1 1-12.73 0\"/><line x1=\"12\" y1=\"2\" x2=\"12\" y2=\"12\"/></svg>",
      "search": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><circle cx=\"11\" cy=\"11\" r=\"8\"/><path d=\"m21 21-4.3-4.3\"/></svg>",
      "plus": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M12 5v14M5 12h14\"/></svg>",
      "edit": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z\"/><path d=\"m15 5 4 4\"/></svg>",
      "trash": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M3 6h18\"/><path d=\"M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6\"/><path d=\"M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2\"/><line x1=\"10\" x2=\"10\" y1=\"11\" y2=\"17\"/><line x1=\"14\" x2=\"14\" y1=\"11\" y2=\"17\"/></svg>",
      "refresh": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/></svg>",
      "card": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><rect width=\"20\" height=\"14\" x=\"2\" y=\"5\" rx=\"2\"/><line x1=\"2\" x2=\"22\" y1=\"10\" y2=\"10\"/></svg>",
      "cash": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><rect width=\"20\" height=\"12\" x=\"2\" y=\"6\" rx=\"2\"/><circle cx=\"12\" cy=\"12\" r=\"2.5\"/><path d=\"M6 12h.01M18 12h.01\"/></svg>",
      "pix": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"m12 2 8 8-8 8-8-8 8-8z\"/><path d=\"m7.5 10.5 4.5 4.5 4.5-4.5\"/></svg>",
      "calendar": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M16 2v4M8 2v4M3 10h18\"/></svg>",
      "printer": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><polyline points=\"6 9 6 2 18 2 18 9\"/><path d=\"M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2\"/><rect width=\"12\" height=\"8\" x=\"6\" y=\"14\"/></svg>",
      "camera": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z\"/><circle cx=\"12\" cy=\"13\" r=\"3\"/></svg>",
      "folder": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z\"/></svg>",
      "alert": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z\"/><line x1=\"12\" x2=\"12\" y1=\"9\" y2=\"13\"/><line x1=\"12\" x2=\"12.01\" y1=\"17\" y2=\"17\"/></svg>",
      "check": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><polyline points=\"20 6 9 17 4 12\"/></svg>",
      "checkCircle": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M22 11.08V12a10 10 0 1 1-5.93-9.14\"/><polyline points=\"22 4 12 14.01 9 11.01\"/></svg>",
      "close": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M18 6 6 18M6 6l12 12\"/></svg>",
      "key": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><circle cx=\"7.5\" cy=\"15.5\" r=\"5.5\"/><path d=\"m21 2-9.6 9.6\"/><path d=\"m15.5 7.5 3 3L22 7l-3-3\"/></svg>",
      "lock": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\" ry=\"2\"/><path d=\"M7 11V7a5 5 0 0 1 10 0v4\"/></svg>",
      "sparkles": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z\"/></svg>",
      "shield": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z\"/></svg>",
      "receipt": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z\"/><path d=\"M8 7h8M8 11h8M8 15h5\"/></svg>",
      "download": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><polyline points=\"7 10 12 15 17 10\"/><line x1=\"12\" x2=\"12\" y1=\"15\" y2=\"3\"/></svg>",
      "moneyBag": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8\"/><path d=\"M12 6v12\"/></svg>",
      "whatsapp": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z\"/></svg>",
      "clock": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"10\"/><polyline points=\"12 6 12 12 16 14\"/></svg>",
      "arrowRight": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\"/><polyline points=\"12 5 19 12 12 19\"/></svg>",
      "multiplo": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"m16 3 4 4-4 4\"/><path d=\"M20 7H4\"/><path d=\"m8 21-4-4 4-4\"/><path d=\"M4 17h16\"/></svg>",
      "ban": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"10\"/><line x1=\"4.93\" y1=\"4.93\" x2=\"19.07\" y2=\"19.07\"/></svg>",
      "flame": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 3z\"/></svg>",
      "party": "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\"><path d=\"M5.8 11.3 2 22l10.7-3.79\"/><path d=\"M4 3h.01\"/><path d=\"M22 8h.01\"/><path d=\"M15 2h.01\"/><path d=\"M22 20h.01\"/><path d=\"m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12v0c.1.86-.57 1.63-1.45 1.63h-.38e-2a2 2 0 0 1-1.6-3.16L17 2\"/></svg>"
    };
    window.AppIcons = AppIcons;
    function uiIcon(name) {
      return AppIcons[name] || '';
    }

