    // ==========================================================================
    // CONTROLES DA JANELA BORDERLESS (Minimizar, Maximizar, Fechar)
    // ==========================================================================
    function initWindowControls() {
      if (window._windowControlsInitialized) return;
      window._windowControlsInitialized = true;

      const updateMaximizedUI = (isMax) => {
        if (isMax) {
          document.body.classList.add('is-maximized');
        } else {
          document.body.classList.remove('is-maximized');
        }

        const restoreSvg = '<path d="M7 4h12a1 1 0 0 1 1 1v12" stroke="currentColor" stroke-width="2.2" fill="none"/><rect x="4" y="7" width="13" height="13" rx="2" stroke="currentColor" stroke-width="2.2" fill="none"/>';
        const maxSvg = '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5" stroke="currentColor" stroke-width="2.2" fill="none"/>';

        const title = isMax ? 'Restaurar' : 'Maximizar';
        const svgContent = isMax ? restoreSvg : maxSvg;

        const btnMaxHeader = document.getElementById('btnWinMaximize');
        const btnMaxLogin = document.getElementById('btnWinMaximizeLogin');
        const iconHeader = document.getElementById('iconWinMaximize');
        const iconLogin = document.getElementById('iconWinMaximizeLogin');

        if (btnMaxHeader) btnMaxHeader.title = title;
        if (btnMaxLogin) btnMaxLogin.title = title;
        if (iconHeader) iconHeader.innerHTML = svgContent;
        if (iconLogin) iconLogin.innerHTML = svgContent;
      };

      const doMinimize = (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        if (window.api && typeof window.api.minimizeWindow === 'function') {
          window.api.minimizeWindow();
        }
      };

      const doMaximizeToggle = async (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        if (window.api && typeof window.api.maximizeWindow === 'function') {
          try {
            const isMax = await window.api.maximizeWindow();
            updateMaximizedUI(isMax);
          } catch (err) {
            console.error('Erro ao alternar maximização:', err);
          }
        }
      };

      const doClose = (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        if (window.api && typeof window.api.closeWindow === 'function') {
          window.api.closeWindow();
        }
      };

      // Vincular botões do cabeçalho e da tela de login
      ['btnWinMinimize', 'btnWinMinimizeLogin'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.onclick = doMinimize;
      });

      ['btnWinMaximize', 'btnWinMaximizeLogin'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.onclick = doMaximizeToggle;
      });

      ['btnWinClose', 'btnWinCloseLogin'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.onclick = doClose;
      });

      // Duplo clique nas barras de arraste para maximizar/restaurar
      const topHeader = document.querySelector('.top-header');
      if (topHeader) {
        topHeader.addEventListener('dblclick', (e) => {
          if (e.target.closest('button, a, input, select, .header-user-profile, .header-window-controls')) {
            return;
          }
          doMaximizeToggle(e);
        });
      }

      const loginDragBar = document.getElementById('loginDragBar');
      if (loginDragBar) {
        loginDragBar.addEventListener('dblclick', (e) => {
          doMaximizeToggle(e);
        });
      }

      const sidebarBrand = document.querySelector('.sidebar-brand');
      if (sidebarBrand) {
        sidebarBrand.addEventListener('dblclick', (e) => {
          doMaximizeToggle(e);
        });
      }

      // Sincronizar quando o sistema operacional disparar mudança de estado (ex: atalhos de teclado do Windows)
      if (window.api && typeof window.api.onWindowMaximizedChange === 'function') {
        window.api.onWindowMaximizedChange((isMax) => {
          updateMaximizedUI(isMax);
        });
      }

      // Checar estado inicial
      if (window.api && typeof window.api.isWindowMaximized === 'function') {
        window.api.isWindowMaximized().then((isMax) => {
          updateMaximizedUI(isMax);
        }).catch(() => { });
      }
    }
    initWindowControls();
