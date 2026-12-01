import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function runTests(win) {
  const { seedUsers } = await import(pathToFileURL(path.resolve('src/db/seed.js')).href);
  seedUsers();

  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3) errors.push(`console[level=${level}]: ${message}`);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    errors.push(`render-process-gone: ${JSON.stringify(details)}`);
  });

  const evalJs = (code) => win.webContents.executeJavaScript(code, true);

  const report = await evalJs(`(async () => {
    const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
    const dispatchEsc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const isHidden = (id) => document.getElementById(id)?.classList.contains('hidden');

    // 1. Login
    document.getElementById('username').value = 'admin';
    document.getElementById('password').value = 'admin123';
    document.getElementById('loginForm').dispatchEvent(new Event('submit', { cancelable: true }));
    for (let i = 0; i < 40; i++) {
      if (!document.getElementById('appShell').classList.contains('hidden')) break;
      await tick(80);
    }
    if (document.getElementById('appShell').classList.contains('hidden')) {
      throw new Error('Falha no login no teste UI.');
    }

    // 2. Criar dados de teste (categoria, produtos acentuados/sem acento, cliente acentuado)
    const cRes = await apiRequest('/api/categorias', { method: 'POST', body: { nome: 'Laticínios' } });
    const catId = cRes.categoria?.id || cRes.id || 1;

    await apiRequest('/api/produtos', {
      method: 'POST',
      body: { id: 'LEITE001', nome: 'Leite Integral Teste', categoria_id: Number(catId), preco_custo: 6, preco_venda: 13, quantidade_estoque: 50 }
    });
    await apiRequest('/api/produtos', {
      method: 'POST',
      body: { id: 'PAOFRAN01', nome: 'Pão Francês Especial', categoria_id: Number(catId), preco_custo: 2, preco_venda: 10, quantidade_estoque: 20 }
    });
    await apiRequest('/api/produtos', {
      method: 'POST',
      body: { id: 'PAOCAS02', nome: 'Pao Caseiro Tradicional', categoria_id: Number(catId), preco_custo: 3, preco_venda: 12, quantidade_estoque: 15 }
    });
    await apiRequest('/api/produtos', {
      method: 'POST',
      body: { id: '23423', nome: 'máscara', categoria_id: Number(catId), preco_custo: 15, preco_venda: 34, quantidade_estoque: 4 }
    });

    const cliRes = await window.api.createCliente({ nome: 'José Conceição', apelido: 'Zé' }, localStorage.getItem('pdv_token'));
    const clienteId = cliRes.cliente?.id || cliRes.id;

    // 3. Validar helpers de busca sem/com acento e fallback de clientes
    const searchHelpersOk =
      normalizeSearchText('MáScArA Facial') === 'mascara facial'
      && normalizeSearchText('  MáScArA  ') === '  mascara  '
      && matchesSearchText('Café Expresso', '  cafe  ')
      && matchesSearchText('Acucar Mascavo', 'AÇÚCAR')
      && matchesSearchText('máscara', 'mas')
      && matchesSearchText('máscara', 'mascara');

    const fallbackClientes = await mergeAccentFilteredClientes([], 'jose conceicao', localStorage.getItem('pdv_token'));
    const clientFallbackFound = fallbackClientes.some(c => c.id === clienteId);

    // 4. Validar Frente de Caixa (layout wireframe, cards do carrinho, pesquisa sem acento + fallback)
    switchTab('caixa');
    await tick(120);
    const searchInput = document.getElementById('posProductSearch');
    const posQueries = {};
    for (const q of ['m', 'mas', 'mascara', 'MÁSCARA', 'pao fran', 'pão caseiro']) {
      searchInput.value = q;
      searchProductsForPos({ immediate: true });
      await tick(90);
      const txt = document.getElementById('posSearchResults')?.textContent || '';
      posQueries[q] = q.startsWith('p')
        ? (q.includes('fran') ? txt.includes('PAOFRAN01') : txt.includes('PAOCAS02'))
        : (txt.includes('máscara') && txt.includes('23423'));
    }

    // Fallback cliente quando API retorna lista vazia para busca
    const origGetProdutos = window.api.getProdutos;
    let legacyFallbackMatchedMas = false;
    window.api.getProdutos = async (params, tk) => {
      const r = await origGetProdutos(params, tk);
      if (params && params.busca) {
        return { ...r, produtos: [], paginacao: { ...(r.paginacao || {}), total: 0 } };
      }
      return r;
    };
    try {
      searchInput.value = 'mas';
      searchProductsForPos({ immediate: true });
      await tick(120);
      const legacyTxt = document.getElementById('posSearchResults')?.textContent || '';
      legacyFallbackMatchedMas = legacyTxt.includes('máscara') && legacyTxt.includes('23423');
    } finally {
      window.api.getProdutos = origGetProdutos;
    }

    clearPosProductSearch();
    await tick(80);
    addItemToPosCart({ id: 'PAOFRAN01', nome: 'Pão Francês Especial', preco_venda: 10, quantidade_estoque: 20 });
    await tick(40);

    const searchBarRect = document.querySelector('#tabCaixaSection .pos-search-bar-card')?.getBoundingClientRect();
    const resultsCardRect = document.querySelector('#tabCaixaSection .pos-results-card')?.getBoundingClientRect();
    const summaryRect = document.querySelector('#tabCaixaSection .pos-summary-card')?.getBoundingClientRect();
    const cartRect = document.querySelector('#tabCaixaSection .pos-cart-section')?.getBoundingClientRect();
    const posLayoutOk = Boolean(
      searchBarRect && resultsCardRect && summaryRect && cartRect
      && summaryRect.width <= 340
      && resultsCardRect.top >= searchBarRect.bottom - 2
      && resultsCardRect.right <= summaryRect.left + 2
      && cartRect.width > summaryRect.width + 200
      && cartRect.top >= resultsCardRect.bottom - 2
      && cartRect.top >= summaryRect.bottom - 2
      && document.querySelectorAll('#posCartTableBody .pos-cart-item-card').length === 1
      && getComputedStyle(document.getElementById('posSearchResults')).display !== 'none'
    );

    // 5. Validar bloqueio de vendas parceladas sem cliente vinculado (IPC e Checkout UI)
    let apiRejectedParceladoNoClient = false;
    try {
      await apiRequest('/api/vendas', {
        method: 'POST',
        body: {
          itens: [{ produto_id: 'LEITE001', quantidade: 1 }],
          forma_pagamento: 'CARTAO_CREDITO',
          parcelas: 2,
          pagamentos: [{ forma_pagamento: 'CARTAO_CREDITO', valor: 13, parcelas: 2 }]
        }
      });
    } catch (e) {
      apiRejectedParceladoNoClient = /cliente vinculado/i.test(e.message);
    }

    openCheckoutModal();
    await tick(30);

    // 5a. Cartão Crédito 2x sem cliente
    selectPaymentMethod('CARTAO_CREDITO');
    await tick(25);
    const creditoAnimName = getComputedStyle(document.getElementById('payDetailsCredito')).animationName;
    setCreditoModalidade('PRAZO');
    document.getElementById('selectParcelas').value = '2';
    updateCheckoutCalculations();
    await tick(25);
    const creditoPrazoAnimName = getComputedStyle(document.getElementById('boxCreditoPrazoFields')).animationName;
    const reqHintParcelado = document.getElementById('checkoutClienteReqHint')?.textContent || '';
    await submitSale();
    const blockedCreditoPrazoUi =
      document.getElementById('checkoutClienteSearch')?.classList.contains('is-invalid')
      && !isHidden('checkoutModal');

    // 5b. PIX A Prazo 2x sem cliente
    selectPaymentMethod('PIX');
    setPixModalidade('PRAZO');
    document.getElementById('selectParcelasPix').value = '2';
    updateCheckoutCalculations();
    await submitSale();
    const blockedPixPrazoUi =
      document.getElementById('checkoutClienteSearch')?.classList.contains('is-invalid')
      && !isHidden('checkoutModal');

    // 5c. Crediário sem cliente
    selectPaymentMethod('CREDITO_LOJA');
    updateCheckoutCalculations();
    await submitSale();
    const blockedCredLojaUi =
      document.getElementById('checkoutClienteSearch')?.classList.contains('is-invalid')
      && !isHidden('checkoutModal');

    // 5d. Múltiplo com parcela 2x sem cliente
    selectPaymentMethod('MULTIPLO');
    document.getElementById('multiploDinheiro').value = '5.00';
    document.getElementById('multiploCredito').value = '5.00';
    document.getElementById('multiploCreditoParcelas').value = '2';
    updateCheckoutCalculations();
    await submitSale();
    const blockedMultiploParceladoUi =
      document.getElementById('checkoutClienteSearch')?.classList.contains('is-invalid')
      && !isHidden('checkoutModal');

    if (typeof setFieldValid === 'function') setFieldValid(document.getElementById('checkoutClienteSearch'));
    hideAlert('checkoutAlert');

    // 6. Validar checkbox de desconto manual no checkout + conclusão da venda + Esc no recibo
    selectPaymentMethod('DINHEIRO');
    await tick(25);
    const chkDiscount = document.getElementById('chkEnableCheckoutDiscount');
    const wrapDiscount = document.getElementById('checkoutManualDiscountWrap');
    const inpDiscount = document.getElementById('inputCheckoutDiscount');
    const discountInitiallyHidden = wrapDiscount.classList.contains('hidden');

    chkDiscount.checked = true;
    toggleCheckoutDiscountField();
    const discountShownWhenChecked = !wrapDiscount.classList.contains('hidden');
    inpDiscount.value = '3.50';
    handleCheckoutDiscountInput();
    const totalWithDiscount = document.getElementById('checkoutModalTotal').textContent;

    chkDiscount.checked = false;
    toggleCheckoutDiscountField();
    const totalAfterUncheck = document.getElementById('checkoutModalTotal').textContent;
    const discountHiddenWhenUnchecked = wrapDiscount.classList.contains('hidden');

    chkDiscount.checked = true;
    toggleCheckoutDiscountField();
    inpDiscount.value = '3.50';
    handleCheckoutDiscountInput();
    document.getElementById('inputValorRecebido').value = '10';
    await submitSale();
    for (let i = 0; i < 30; i++) {
      if (isHidden('checkoutModal') && !isHidden('saleReceiptModal')) break;
      await tick(50);
    }
    const receiptOpenedAfterSale = isHidden('checkoutModal') && !isHidden('saleReceiptModal');
    dispatchEsc();
    await tick(30);
    const escClosedReceipt = isHidden('saleReceiptModal');

    // Criar vendas extras para validar Relatórios (PIX + Crédito Parcelado 2x COM cliente + taxa maquininha)
    await apiRequest('/api/vendas', {
      method: 'POST',
      body: {
        itens: [{ produto_id: 'LEITE001', quantidade: 2, desconto: 0 }],
        forma_pagamento: 'PIX',
        parcelas: 1,
        acrescimo: 6,
        total_acrescimo: 6,
        acrescimo_loja: 6,
        acrescimo_cartao: 0,
        pagamentos: [{ forma_pagamento: 'PIX', valor: 32, parcelas: 1, a_prazo: false }]
      }
    });
    const creditSale = await apiRequest('/api/vendas', {
      method: 'POST',
      body: {
        cliente_id: clienteId,
        itens: [{ produto_id: 'LEITE001', quantidade: 1, desconto: 2 }],
        forma_pagamento: 'CARTAO_CREDITO',
        parcelas: 2,
        acrescimo: 4,
        total_acrescimo: 4,
        acrescimo_loja: 0,
        acrescimo_cartao: 4,
        pagamentos: [{ forma_pagamento: 'CARTAO_CREDITO', valor: 15, parcelas: 2, a_prazo: false }]
      }
    });

    // 7. Validar Relatórios, tooltips, composição, paginação fora do scroll e modais
    switchTab('relatorios');
    for (let i = 0; i < 40; i++) {
      if (window.lastLoadedReportsData && window.lastLoadedReportsData.metricas?.quantidade_vendas >= 3) break;
      await tick(80);
    }
    await tick(150);

    const dockVg = document.getElementById('reportsTopStickyDock')?.getBoundingClientRect();
    const pillsEl = document.querySelector('#repRevenuePieChartCard .pie-mode-pills');
    setReportPieMode('pagamentos');
    await tick(30);
    const pillsPag = pillsEl?.getBoundingClientRect();
    setReportPieMode('composicao');
    await tick(30);
    const pillsComp = pillsEl?.getBoundingClientRect();
    const pieLegendAnimName = getComputedStyle(document.getElementById('repPieLegendContainer')).animationName;
    const compTitles = [...document.querySelectorAll('#repPieLegendContainer .pie-legend-row .pie-legend-title-line span')].map(el => el.textContent.trim());
    const valRights = [...document.querySelectorAll('#repPieLegendContainer .pie-legend-val')].map(el => Math.round(el.getBoundingClientRect().right));
    const badgeLefts = [...document.querySelectorAll('#repPieLegendContainer .pie-legend-pct-badge')].map(el => Math.round(el.getBoundingClientRect().left));

    switchReportSubTab('contabilidade');
    await tick(40);
    const dockContab = document.getElementById('reportsTopStickyDock')?.getBoundingClientRect();

    let tooltipOk = false;
    const dreTip = document.querySelector('#accDreTableBody .info-tip-btn[data-info-tip]');
    if (dreTip) {
      dreTip.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      const tipEl = document.getElementById('globalInfoTooltip');
      tooltipOk = Boolean(tipEl && tipEl.classList.contains('visible') && tipEl.textContent.trim().length > 10);
      dreTip.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    }

    switchReportSubTab('vendas');
    await tick(40);
    const dockVendas = document.getElementById('reportsTopStickyDock')?.getBoundingClientRect();
    const paginationBarEl = document.querySelector('#repSubTabVendas .pagination-bar');
    const paginationOutsideScroll = Boolean(
      paginationBarEl && !paginationBarEl.closest('.table-scroll-container') && paginationBarEl.previousElementSibling?.tagName === 'DIV'
    );

    switchReportSubTab('categorias');
    await tick(40);
    const dockCat = document.getElementById('reportsTopStickyDock')?.getBoundingClientRect();
    const catCardEl = document.querySelector('#repSubTabCategorias .charts-grid .chart-card');
    const catTitleRect = catCardEl?.querySelector('.chart-card-header > div')?.getBoundingClientRect();
    const catBadgeEl = document.getElementById('repTotalCategoriasCount');
    const catBadgeRect = catBadgeEl?.getBoundingClientRect();

    switchReportSubTab('visao-geral');
    await tick(40);

    // 8. Validar Esc para sair de TODOS os modais (vazio, bloqueado em envio, simples, confirm, creditOrder, empilhados)
    const escWhenNoneOpen = closeTopmostModalOnEscape(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    // Checkout bloqueado durante saleSubmitting = true
    addItemToPosCart({ id: 'PAOFRAN01', nome: 'Pão Francês Especial', preco_venda: 10, quantidade_estoque: 20 });
    openCheckoutModal();
    await tick(25);
    saleSubmitting = true;
    dispatchEsc();
    await tick(25);
    const escIgnoredWhileSubmitting = !isHidden('checkoutModal');
    saleSubmitting = false;
    dispatchEsc();
    await tick(25);
    const escClosedCheckout = isHidden('checkoutModal');
    posCart = [];
    renderPosCart();

    // confirmModal (aviso + confirmação)
    showMessageModal('Teste Esc');
    await tick(25);
    dispatchEsc();
    await tick(25);
    const escClosedMessageModal = isHidden('confirmModal');

    let confirmCanceled = false;
    showConfirmModal('Confirmar?', AppIcons.alert, () => { confirmCanceled = false; });
    await tick(25);
    dispatchEsc();
    await tick(25);
    confirmCanceled = isHidden('confirmModal');

    // newProductModal, categoriesModal, modalLoginGerenciador, modalVisaoGeralEstoque
    document.getElementById('newProductModal').classList.remove('hidden');
    await tick(20);
    dispatchEsc();
    await tick(20);
    const escClosedNewProduct = isHidden('newProductModal');

    document.getElementById('categoriesModal').classList.remove('hidden');
    await tick(20);
    dispatchEsc();
    await tick(20);
    const escClosedCategories = isHidden('categoriesModal');

    abrirModalLoginGerenciador();
    await tick(20);
    showMessageModal('Erro login gerenciador');
    await tick(20);
    const topmostOverInertManager = getTopmostOpenModal()?.id || null;
    dispatchEsc();
    await tick(20);
    const escFirstClosedAlertOverManager = isHidden('confirmModal') && !isHidden('modalLoginGerenciador');
    dispatchEsc();
    await tick(20);
    const escSecondClosedManager = isHidden('modalLoginGerenciador');

    await abrirModalVisaoGeralEstoque();
    await tick(30);
    dispatchEsc();
    await tick(20);
    const escClosedStockOverview = isHidden('modalVisaoGeralEstoque');

    // Modais empilhados: clienteDetalhePanel (1050) + saleDetailsModal (1100)
    document.getElementById('clienteDetalhePanel').classList.remove('hidden');
    document.getElementById('saleDetailsModal').classList.remove('hidden');
    await tick(20);
    const stackedTopClientSale = getTopmostOpenModal()?.id || null;
    dispatchEsc();
    await tick(20);
    const escClosedSaleDetailsOnly = isHidden('saleDetailsModal') && !isHidden('clienteDetalhePanel');
    dispatchEsc();
    await tick(20);
    const escClosedClientePanelSecond = isHidden('clienteDetalhePanel') && !getTopmostOpenModal();

    // Modais empilhados: modalStockMovementsReport + modalStockMovementDetails (DOM order)
    document.getElementById('modalStockMovementsReport').classList.remove('hidden');
    document.getElementById('modalStockMovementDetails').classList.remove('hidden');
    await tick(20);
    const stackedTopStock = getTopmostOpenModal()?.id || null;
    dispatchEsc();
    await tick(20);
    const escClosedMovementDetailOnly = isHidden('modalStockMovementDetails') && !isHidden('modalStockMovementsReport');
    dispatchEsc();
    await tick(20);
    const escClosedMovementsReportSecond = isHidden('modalStockMovementsReport') && !getTopmostOpenModal();

    // creditOrderModal (aberto sobre pedido crediário real e fechado via Esc restaurando inert)
    const credOrderSale = await apiRequest('/api/vendas', {
      method: 'POST',
      body: {
        cliente_id: clienteId,
        itens: [{ produto_id: 'PAOFRAN01', quantidade: 1 }],
        forma_pagamento: 'CREDITO_LOJA',
        parcelas: 1,
        pagamentos: [{ forma_pagamento: 'CREDITO_LOJA', valor: 10, parcelas: 1, a_prazo: true }]
      }
    });
    await openCreditOrder(credOrderSale.venda?.id || credOrderSale.id);
    await tick(30);
    const creditOrderOpened = !isHidden('creditOrderModal') && document.getElementById('appShell').inert === true;
    dispatchEsc();
    await tick(30);
    const escClosedCreditOrderAndRestoredInert = isHidden('creditOrderModal') && document.getElementById('appShell').inert === false;

    const updateConfigRes = await window.api.getConfigAtualizacaoOnline();
    await window.carregarConfiguracaoAtualizacaoOnline();
    const githubInputEl = document.getElementById('inputGithubToken');
    const githubTokenEmptyInDom = Boolean(githubInputEl && githubInputEl.value === '');
    const githubTokenHiddenOverIpc = Boolean(updateConfigRes?.sucesso && updateConfigRes.config?.githubToken === '');

    // 10. Validar edição de promoção (PUT /api/promocoes/:id) e aplicação em produtos da categoria selecionada
    const catOutroRes = await apiRequest('/api/categorias', { method: 'POST', body: { nome: 'Bebidas Sem Promo' } });
    const catOutroId = catOutroRes.categoria?.id || catOutroRes.id;
    await apiRequest('/api/produtos', {
      method: 'POST',
      body: { id: 'AGUA001', nome: 'Água Mineral Sem Promo', categoria_id: Number(catOutroId), preco_custo: 1, preco_venda: 10, quantidade_estoque: 30 }
    });
    await loadCategories();

    const createdPromoRes = await apiRequest('/api/promocoes', {
      method: 'POST',
      body: {
        nome: 'Reinauguração',
        tipo_alvo: 'CATEGORIA',
        alvo_id: String(catId),
        tipo_desconto: 'PORCENTAGEM',
        valor_desconto: 10,
        data_inicio: null,
        data_fim: null
      }
    });
    const createdPromoId = createdPromoRes.promocao?.id;
    await loadPromotions();
    await openEditPromotionModal(createdPromoId);
    await tick(60);
    const editModalOpened = !isHidden('newPromotionModal') && document.getElementById('promoAlvoCategoria')?.value === String(catId);
    document.getElementById('promoNome').value = 'Reinauguração Editada';
    document.getElementById('promoValorDesconto').value = '20';
    document.getElementById('newPromotionForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    for (let i = 0; i < 40; i++) {
      if (isHidden('newPromotionModal')) break;
      await tick(30);
    }
    const editModalSaved = isHidden('newPromotionModal');
    const updatedPromo = activePromosList.find(p => Number(p.id) === Number(createdPromoId));
    const promoUpdatedCorrectly = Boolean(
      updatedPromo
      && updatedPromo.nome === 'Reinauguração Editada'
      && Number(updatedPromo.valor_desconto) === 20
      && updatedPromo.tipo_alvo === 'CATEGORIA'
    );

    switchTab('caixa');
    await tick(150);
    const posCatalogHtml = document.getElementById('posSearchResults')?.textContent || '';
    const posCatalogShowsPromo = posCatalogHtml.includes('Reinauguração Editada') && posCatalogHtml.includes('8.00');

    posCart = [];
    const prodCatPromo = (await apiRequest('/api/produtos/PAOFRAN01')).produto;
    const prodCatOutra = (await apiRequest('/api/produtos/AGUA001')).produto;
    addItemToPosCart(prodCatPromo);
    addItemToPosCart(prodCatOutra);
    await tick(50);
    const promoCartTotals = getCartTotals();
    const categoryDiscountAppliedInCart =
      promoCartTotals.totalBruto === 20
      && promoCartTotals.totalDesconto === 2
      && promoCartTotals.baseLiquido === 18;
    posCart = [];
    renderPosCart();

    switchTab('estoque');
    await tick(150);
    const stockTableText = document.getElementById('productsTableBody')?.textContent || '';
    const stockShowsPromo = stockTableText.includes('Promo: R$ 8,00');

    await apiRequest('/api/promocoes/' + createdPromoId, { method: 'DELETE' });
    await fetchActivePromotions();

    // 11. Validar que backup automático no perfil CAIXA não dispara chamadas IPC restritas a ADMIN
    let caixaBackupIpcCalls = 0;
    const origGetAutoBackupStatus = window.api.getAutoBackupStatus;
    const origListAutoBackups = window.api.listAutoBackups;
    const prevUserForBackupTest = currentUser;
    window.api.getAutoBackupStatus = async (...args) => { caixaBackupIpcCalls++; return origGetAutoBackupStatus(...args); };
    window.api.listAutoBackups = async (...args) => { caixaBackupIpcCalls++; return origListAutoBackups(...args); };
    try {
      currentUser = { id: 2, nome: 'Operador Caixa', cargo: 'CAIXA' };
      await loadAutoBackupData();
      currentUser = null;
      await loadAutoBackupData();
    } finally {
      currentUser = prevUserForBackupTest;
      window.api.getAutoBackupStatus = origGetAutoBackupStatus;
      window.api.listAutoBackups = origListAutoBackups;
    }
    const caixaSkipsAdminAutoBackupRefresh = caixaBackupIpcCalls === 0;

    return {
      searchHelpersOk,
      clientFallbackFound,
      posQueries,
      legacyFallbackMatchedMas,
      posLayoutOk,
      apiRejectedParceladoNoClient,
      checkout: {
        creditoAnimName,
        creditoPrazoAnimName,
        reqHintParcelado,
        blockedCreditoPrazoUi,
        blockedPixPrazoUi,
        blockedCredLojaUi,
        blockedMultiploParceladoUi,
        discountInitiallyHidden,
        discountShownWhenChecked,
        totalWithDiscount,
        totalAfterUncheck,
        discountHiddenWhenUnchecked,
        receiptOpenedAfterSale,
        escClosedReceipt
      },
      reports: {
        docksAligned:
          Math.abs(dockVg.top - dockContab.top) <= 1 && Math.abs(dockVg.height - dockContab.height) <= 1
          && Math.abs(dockVg.top - dockVendas.top) <= 1 && Math.abs(dockVg.height - dockVendas.height) <= 1
          && Math.abs(dockVg.top - dockCat.top) <= 1 && Math.abs(dockVg.height - dockCat.height) <= 1,
        pillsStable:
          Math.abs(pillsPag.top - pillsComp.top) <= 1 && Math.abs(pillsPag.right - pillsComp.right) <= 1,
        pieLegendAnimName,
        firstCompIsTotalLoja: compTitles[0]?.includes('Total da Loja'),
        hasDescontosDados: compTitles.some(t => t.includes('Descontos Dados')),
        omitsZeroEstornos: !compTitles.some(t => /Devolu|Cancelad|Estorno/i.test(t)),
        valRightsAligned: valRights.length >= 4 && valRights.every(x => Math.abs(x - valRights[0]) <= 1),
        badgesAligned: badgeLefts.length >= 4 && badgeLefts.every(x => Math.abs(x - badgeLefts[0]) <= 1),
        noGenericAiBadge: document.querySelectorAll('.acc-statement-badge').length === 0,
        tooltipOk,
        paginationOutsideScroll,
        catCardNoOverlap: Boolean(catTitleRect && catBadgeRect && (catTitleRect.right <= catBadgeRect.left - 4 || catTitleRect.bottom <= catBadgeRect.top - 4))
          && !catBadgeEl.textContent.includes('(s)')
      },
      escape: {
        escWhenNoneOpen,
        escIgnoredWhileSubmitting,
        escClosedCheckout,
        escClosedMessageModal,
        confirmCanceled,
        escClosedNewProduct,
        escClosedCategories,
        topmostOverInertManager,
        escFirstClosedAlertOverManager,
        escSecondClosedManager,
        escClosedStockOverview,
        stackedTopClientSale,
        escClosedSaleDetailsOnly,
        escClosedClientePanelSecond,
        stackedTopStock,
        escClosedMovementDetailOnly,
        escClosedMovementsReportSecond,
        creditOrderOpened,
        escClosedCreditOrderAndRestoredInert
      },
      updateAuthUi: {
        githubTokenEmptyInDom,
        githubTokenHiddenOverIpc
      },
      promotionsUi: {
        editModalOpened,
        editModalSaved,
        promoUpdatedCorrectly,
        posCatalogShowsPromo,
        categoryDiscountAppliedInCart,
        stockShowsPromo,
        caixaSkipsAdminAutoBackupRefresh
      }
    };
  })()`);

  assert.deepEqual(errors, [], 'Erros no console Electron: ' + errors.join(' | '));
  assert.equal(report.searchHelpersOk, true);
  assert.equal(report.clientFallbackFound, true);
  assert.ok(Object.values(report.posQueries).every(Boolean), JSON.stringify(report.posQueries));
  assert.equal(report.legacyFallbackMatchedMas, true);
  assert.equal(report.posLayoutOk, true);
  assert.equal(report.apiRejectedParceladoNoClient, true);

  assert.equal(report.checkout.creditoAnimName, 'panelFadeSlideIn');
  assert.equal(report.checkout.creditoPrazoAnimName, 'panelFadeSlideIn');
  assert.ok(report.checkout.reqHintParcelado.includes('Obrigatório nesta venda parcelada'));
  assert.equal(report.checkout.blockedCreditoPrazoUi, true);
  assert.equal(report.checkout.blockedPixPrazoUi, true);
  assert.equal(report.checkout.blockedCredLojaUi, true);
  assert.equal(report.checkout.blockedMultiploParceladoUi, true);
  assert.equal(report.checkout.discountInitiallyHidden, true);
  assert.equal(report.checkout.discountShownWhenChecked, true);
  assert.equal(report.checkout.totalWithDiscount, 'R$ 6,50');
  assert.equal(report.checkout.totalAfterUncheck, 'R$ 10,00');
  assert.equal(report.checkout.discountHiddenWhenUnchecked, true);
  assert.equal(report.checkout.receiptOpenedAfterSale, true);
  assert.equal(report.checkout.escClosedReceipt, true);

  assert.equal(report.reports.docksAligned, true, JSON.stringify(report.reports));
  assert.equal(report.reports.pillsStable, true, JSON.stringify(report.reports));
  assert.equal(report.reports.pieLegendAnimName, 'piePanelReveal');
  assert.equal(report.reports.firstCompIsTotalLoja, true);
  assert.equal(report.reports.hasDescontosDados, true);
  assert.equal(report.reports.omitsZeroEstornos, true);
  assert.equal(report.reports.valRightsAligned, true);
  assert.equal(report.reports.badgesAligned, true);
  assert.equal(report.reports.noGenericAiBadge, true);
  assert.equal(report.reports.tooltipOk, true);
  assert.equal(report.reports.paginationOutsideScroll, true);
  assert.equal(report.reports.catCardNoOverlap, true);

  assert.equal(report.escape.escWhenNoneOpen, false);
  assert.equal(report.escape.escIgnoredWhileSubmitting, true);
  assert.equal(report.escape.escClosedCheckout, true);
  assert.equal(report.escape.escClosedMessageModal, true);
  assert.equal(report.escape.confirmCanceled, true);
  assert.equal(report.escape.escClosedNewProduct, true);
  assert.equal(report.escape.escClosedCategories, true);
  assert.equal(report.escape.topmostOverInertManager, 'confirmModal');
  assert.equal(report.escape.escFirstClosedAlertOverManager, true);
  assert.equal(report.escape.escSecondClosedManager, true);
  assert.equal(report.escape.escClosedStockOverview, true);
  assert.equal(report.escape.stackedTopClientSale, 'saleDetailsModal');
  assert.equal(report.escape.escClosedSaleDetailsOnly, true);
  assert.equal(report.escape.escClosedClientePanelSecond, true);
  assert.equal(report.escape.stackedTopStock, 'modalStockMovementDetails');
  assert.equal(report.escape.escClosedMovementDetailOnly, true);
  assert.equal(report.escape.escClosedMovementsReportSecond, true);
  assert.equal(report.escape.creditOrderOpened, true);
  assert.equal(report.escape.escClosedCreditOrderAndRestoredInert, true);
  assert.equal(report.updateAuthUi.githubTokenEmptyInDom, true);
  assert.equal(report.updateAuthUi.githubTokenHiddenOverIpc, true);
  assert.equal(report.promotionsUi.editModalOpened, true, JSON.stringify(report.promotionsUi));
  assert.equal(report.promotionsUi.editModalSaved, true, JSON.stringify(report.promotionsUi));
  assert.equal(report.promotionsUi.promoUpdatedCorrectly, true, JSON.stringify(report.promotionsUi));
  assert.equal(report.promotionsUi.posCatalogShowsPromo, true, JSON.stringify(report.promotionsUi));
  assert.equal(report.promotionsUi.categoryDiscountAppliedInCart, true, JSON.stringify(report.promotionsUi));
  assert.equal(report.promotionsUi.stockShowsPromo, true, JSON.stringify(report.promotionsUi));
  assert.equal(report.promotionsUi.caixaSkipsAdminAutoBackupRefresh, true, JSON.stringify(report.promotionsUi));

  console.log('TODAY_UI_SMOKE_OK');
}
