    function renderApp() {
      document.getElementById('loginScreen').classList.add('hidden');
      document.getElementById('appShell').classList.remove('hidden');

      document.getElementById('topUserName').textContent = currentUser.nome;
      const roleText = currentUser.cargo === 'GERENCIADOR'
        ? 'Gerenciador do Sistema (Master)'
        : (currentUser.cargo === 'ADMIN' ? 'Administrador' : (currentUser.cargo || 'Operador'));
      document.getElementById('topUserRole').textContent = roleText;

      const avatarEl = document.getElementById('userAvatarText');
      if (avatarEl) {
        if (currentUser.cargo === 'GERENCIADOR') {
          avatarEl.innerHTML = `
            <svg class="ui-icon avatar-authority-icon" viewBox="0 0 24 24" style="width: 22px; height: 22px; color: var(--primary-rose);" title="Gerenciador de Sistema (Nível Master)">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="var(--rose-gradient-sheen)" stroke="currentColor" stroke-width="1.6"/>
              <path d="m9 12 2 2 4-4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          `;
          avatarEl.classList.add('avatar-admin');
        } else if (currentUser.cargo === 'ADMIN') {
          avatarEl.innerHTML = `
            <svg class="ui-icon avatar-authority-icon" viewBox="0 0 24 24" style="width: 22px; height: 22px;" title="Administrador (Autoridade / Acesso Total)">
              <path d="M5 6 L8 9 L12 4 L16 9 L19 6 L18 11 H6 L5 6 Z" fill="#d1998c" stroke="#bd8376" stroke-width="1.2" stroke-linejoin="round"/>
              <circle cx="5" cy="5" r="1" fill="#bd8376"/>
              <circle cx="12" cy="3" r="1.2" fill="#bd8376"/>
              <circle cx="19" cy="5" r="1" fill="#bd8376"/>
              <circle cx="12" cy="13.5" r="3.2" fill="currentColor"/>
              <path d="M6 21 C6 17.8 8.7 16.5 12 16.5 C15.3 16.5 18 17.8 18 21" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>
            </svg>
          `;
          avatarEl.classList.add('avatar-admin');
        } else {
          avatarEl.innerHTML = `
            <svg class="ui-icon avatar-op-icon" viewBox="0 0 24 24" style="width: 20px; height: 20px;" title="Operador de Caixa">
              <circle cx="12" cy="8" r="4" fill="currentColor"/>
              <path d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>
            </svg>
          `;
          avatarEl.classList.remove('avatar-admin');
        }
      }

      // Configuração de botões e visibilidade de abas por papel
      const btnShutdown = document.getElementById('btnShutdownHeader');
      if (currentUser.cargo === 'GERENCIADOR') {
        if (btnShutdown) btnShutdown.style.display = 'inline-flex';
        // Gerenciador de Sistema: isolamento completo de governança
        // Oculta Dashboard, Caixa, Clientes, Estoque, Promoções, Relatórios, Usuários, Backup tradicional e atalhos operacionais
        document.getElementById('btnSidebarNovoProduto')?.classList.add('hidden');
        document.getElementById('btnSidebarFazerVenda')?.classList.add('hidden');
        document.getElementById('navDashboardLi')?.classList.add('hidden');
        document.getElementById('navCaixaLi')?.classList.add('hidden');
        document.getElementById('navClientesLi')?.classList.add('hidden');
        document.getElementById('navEstoqueLi')?.classList.add('hidden');
        document.getElementById('navPromocoesLi')?.classList.add('hidden');
        document.getElementById('navRelatoriosLi')?.classList.add('hidden');
        document.getElementById('navUsuariosLi')?.classList.add('hidden');
        document.getElementById('navBackupLi')?.classList.add('hidden');
        document.getElementById('caixaHeroCard')?.classList.add('hidden');

        // Exibe EXCLUSIVAMENTE a aba do Gerenciador do Sistema
        document.getElementById('navCustomizacaoLi')?.classList.remove('hidden');

        switchTab('customizacao');
        if (typeof initSearchClearButtons === 'function') initSearchClearButtons();
        requestAnimationFrame(() => updateSidebarIndicator(null, false));
        setTimeout(() => updateSidebarIndicator(null, false), 80);
        return; // Não executa carregamento de dados do varejo comercial
      } else if (currentUser.cargo === 'ADMIN') {
        if (btnShutdown) btnShutdown.style.display = 'inline-flex';
        document.getElementById('btnSidebarNovoProduto')?.classList.remove('hidden');
        document.getElementById('btnSidebarFazerVenda')?.classList.remove('hidden');
        document.getElementById('navDashboardLi')?.classList.remove('hidden');
        document.getElementById('navCaixaLi')?.classList.remove('hidden');
        document.getElementById('navClientesLi')?.classList.remove('hidden');
        document.getElementById('navEstoqueLi')?.classList.remove('hidden');
        document.getElementById('navUsuariosLi')?.classList.remove('hidden');
        document.getElementById('navRelatoriosLi')?.classList.remove('hidden');
        document.getElementById('navPromocoesLi')?.classList.remove('hidden');
        document.getElementById('navBackupLi')?.classList.remove('hidden');
        document.getElementById('navCustomizacaoLi')?.classList.add('hidden'); // Oculto para ADMIN
        document.getElementById('caixaHeroCard')?.classList.add('hidden');
        loadUsersList();
      } else {
        if (btnShutdown) btnShutdown.style.display = 'none';
        // Papel CAIXA: Botão "Fazer Venda" em evidência na sidebar
        document.getElementById('btnSidebarNovoProduto')?.classList.add('hidden');
        document.getElementById('btnSidebarFazerVenda')?.classList.remove('hidden');
        document.getElementById('navDashboardLi')?.classList.remove('hidden');
        document.getElementById('navCaixaLi')?.classList.remove('hidden');
        document.getElementById('navClientesLi')?.classList.remove('hidden');
        document.getElementById('navEstoqueLi')?.classList.add('hidden');
        document.getElementById('navUsuariosLi')?.classList.add('hidden');
        document.getElementById('navRelatoriosLi')?.classList.add('hidden');
        document.getElementById('navPromocoesLi')?.classList.add('hidden');
        document.getElementById('navBackupLi')?.classList.add('hidden');
        document.getElementById('navCustomizacaoLi')?.classList.add('hidden'); // Oculto para CAIXA
        document.getElementById('caixaHeroCard')?.classList.remove('hidden');
      }

      applyRoleDashboardVisibility();

      loadCategories();
      fetchActivePromotions();
      loadProductsList();

      // Se for operador de caixa vai para caixa; administradores vão para o dashboard
      if (currentUser.cargo === 'CAIXA') {
        switchTab('caixa');
      } else {
        switchTab('dashboard');
      }
      if (typeof initSearchClearButtons === 'function') initSearchClearButtons();
      requestAnimationFrame(() => updateSidebarIndicator(null, false));
      setTimeout(() => updateSidebarIndicator(null, false), 80);
    }

    function updatePageHeaderTitle(newTitle) {
      const titleEl = document.getElementById('pageMainTitle');
      if (!titleEl) return;
      if (titleEl.textContent === newTitle) return;
      titleEl.classList.add('title-transitioning');
      setTimeout(() => {
        titleEl.textContent = newTitle;
        titleEl.classList.remove('title-transitioning');
      }, 140);
    }

    let isSidebarIndicatorInitialized = false;

    function updateSidebarIndicator(activeLink, animate = true) {
      const indicator = document.getElementById('sidebarActiveIndicator');
      const nav = document.getElementById('sidebarNav');
      if (!indicator || !nav) return;

      if (!activeLink) {
        activeLink = nav.querySelector('.nav-item-link.active');
      }
      if (!activeLink || activeLink.offsetParent === null) {
        indicator.style.opacity = '0';
        return;
      }

      const navRect = nav.getBoundingClientRect();
      const linkRect = activeLink.getBoundingClientRect();
      const top = linkRect.top - navRect.top + nav.scrollTop;
      const height = linkRect.height;

      if (!isSidebarIndicatorInitialized || !animate) {
        indicator.style.transition = 'none';
        indicator.style.transform = `translateY(${top}px)`;
        indicator.style.height = `${height}px`;
        indicator.style.opacity = '1';
        void indicator.offsetHeight; // Forçar reflow para aplicar posição inicial imediatamente
        indicator.style.transition = 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), height 0.28s ease, opacity 0.2s ease';
        isSidebarIndicatorInitialized = true;
      } else {
        indicator.style.opacity = '1';
        indicator.style.transform = `translateY(${top}px)`;
        indicator.style.height = `${height}px`;
      }
    }

    window.addEventListener('resize', () => {
      updateSidebarIndicator(null, false);
    });

    function switchTab(tab) {
      if (currentUser && currentUser.cargo === 'GERENCIADOR') {
        tab = 'customizacao';
      } else if (tab === 'customizacao' && (!currentUser || currentUser.cargo !== 'GERENCIADOR')) {
        if (typeof showToastNotification === 'function') {
          showToastNotification('Acesso restrito exclusivamente ao Gerenciador de Sistema.', 'error');
        }
        tab = 'dashboard';
      }

      document.querySelectorAll('.sidebar-nav .nav-item-link').forEach(el => el.classList.remove('active'));
      const allSections = [
        'tabDashboardSection',
        'tabCaixaSection',
        'tabEstoqueSection',
        'tabUsuariosSection',
        'tabClientesSection',
        'tabRelatoriosSection',
        'tabPromocoesSection',
        'tabBackupSection',
        'tabCustomizacaoSection'
      ];
      allSections.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
      });
      if (typeof closeClienteDetalhe === 'function') closeClienteDetalhe();
      if (typeof closeModal === 'function') closeModal('cardLembretesVencimento');
      if (typeof initSearchClearButtons === 'function') initSearchClearButtons();
      const scrollArea = document.getElementById('mainScrollArea');
      if (scrollArea) scrollArea.scrollTop = 0;

      if (tab === 'dashboard') {
        document.getElementById('navDashboard')?.classList.add('active');
        document.getElementById('tabDashboardSection')?.classList.remove('hidden');
        updatePageHeaderTitle('Dashboard • Visão Geral');
        applyRoleDashboardVisibility();
        loadDashboardMetrics();
        if (lastDashboardTimelineData) {
          requestAnimationFrame(() => renderDashboardSplineChart(lastDashboardTimelineData));
        }
      } else if (tab === 'caixa') {
        document.getElementById('navCaixa')?.classList.add('active');
        document.getElementById('tabCaixaSection')?.classList.remove('hidden');
        updatePageHeaderTitle('Frente de Caixa');
        if (typeof fetchActivePromotions === 'function') {
          fetchActivePromotions();
        }
        renderPosCart();
        if (typeof searchProductsForPos === 'function') {
          searchProductsForPos({ immediate: true });
        }
        setTimeout(() => document.getElementById('posProductSearch')?.focus(), 100);
      } else if (tab === 'estoque') {
        document.getElementById('navEstoque')?.classList.add('active');
        document.getElementById('tabEstoqueSection')?.classList.remove('hidden');
        updatePageHeaderTitle('Estoque & Produtos');
        if (typeof fetchActivePromotions === 'function') {
          fetchActivePromotions();
        }
        loadProductsList();
      } else if (tab === 'usuarios') {
        document.getElementById('navUsuarios')?.classList.add('active');
        document.getElementById('tabUsuariosSection')?.classList.remove('hidden');
        updatePageHeaderTitle('Operadores & Acessos');
        loadUsersList();
      } else if (tab === 'relatorios') {
        document.getElementById('navRelatorios')?.classList.add('active');
        document.getElementById('tabRelatoriosSection')?.classList.remove('hidden');
        updatePageHeaderTitle('Relatórios & Analytics');
        loadReports(currentReportPeriod, currentReportPage);
      } else if (tab === 'promocoes') {
        document.getElementById('navPromocoes')?.classList.add('active');
        document.getElementById('tabPromocoesSection')?.classList.remove('hidden');
        updatePageHeaderTitle('Promoções & Descontos');
        loadPromotions();
      } else if (tab === 'backup') {
        document.getElementById('navBackup')?.classList.add('active');
        document.getElementById('tabBackupSection')?.classList.remove('hidden');
        updatePageHeaderTitle('Backup & Restauração');
        if (typeof loadAutoBackupData === 'function') {
          loadAutoBackupData();
        }
      } else if (tab === 'clientes') {
        document.getElementById('navClientes')?.classList.add('active');
        document.getElementById('tabClientesSection')?.classList.remove('hidden');
        updatePageHeaderTitle('Clientes & Crediário');
        if (typeof loadClientes === 'function') {
          loadClientes();
        }
      } else if (tab === 'customizacao') {
        if (!currentUser || currentUser.cargo !== 'GERENCIADOR') {
          showToastNotification('Acesso restrito exclusivamente ao Gerenciador de Sistema.', 'error');
          switchTab('dashboard');
          return;
        }
        document.getElementById('navCustomizacao')?.classList.add('active');
        document.getElementById('tabCustomizacaoSection')?.classList.remove('hidden');
        updatePageHeaderTitle('Gerenciador de Sistema • Painel Master');
        if (typeof switchGerenciadorSubTab === 'function') {
          switchGerenciadorSubTab(window._activeGerenciadorSubTab || 'visual');
        } else if (typeof renderCustomizacaoView === 'function') {
          renderCustomizacaoView();
        }
      }

      // Transição suave em slide para a barra de aba selecionada
      const currentActive = document.querySelector('.sidebar-nav .nav-item-link.active');
      if (currentActive) {
        updateSidebarIndicator(currentActive, true);
      } else {
        const ind = document.getElementById('sidebarActiveIndicator');
        if (ind) ind.style.opacity = '0';
      }
    }


    // ==========================================
    // NAVEGAÇÃO — compatibilidade switchTabWithClientes
    // ==========================================
    window.switchTabWithClientes = function (tab) {
      switchTab(tab);
    };
