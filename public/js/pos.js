    // Estado do Carrinho da Frente de Caixa (Módulo 3)
    let posCart = [];
    let selectedPayment = 'DINHEIRO';


    // ==========================================
    // FRENTE DE CAIXA (Módulo 3 - Vendas & Checkout)
    // ==========================================
    let posSearchRequestSeq = 0;
    let lastPosSearchItems = null;
    let lastPosSearchQuery = '';

    function refreshPosCatalogWithPromos() {
      if (Array.isArray(lastPosSearchItems)) {
        renderPosSearchResults(lastPosSearchItems, lastPosSearchQuery);
      }
    }

    function renderPosSearchResults(items = [], query = '') {
      const resultsContainer = document.getElementById('posSearchResults');
      const titleEl = document.getElementById('posResultsTitle');
      const badgeEl = document.getElementById('posResultsCountBadge');
      if (!resultsContainer) return;

      const list = Array.isArray(items) ? items : [];
      lastPosSearchItems = list;
      lastPosSearchQuery = query || '';
      if (titleEl) {
        titleEl.textContent = query ? `Resultados para "${query}"` : 'Produtos Disponíveis';
      }
      if (badgeEl) {
        badgeEl.textContent = `${list.length} ${list.length === 1 ? 'item' : 'itens'}`;
      }

      if (list.length === 0) {
        resultsContainer.innerHTML = `<div class="pos-result-empty">${query ? 'Nenhum produto encontrado para esta pesquisa.' : 'Nenhum produto ativo cadastrado no estoque.'}</div>`;
        resultsContainer.style.display = 'grid';
        return;
      }

      resultsContainer.innerHTML = '';
      list.forEach(p => {
        const div = document.createElement('div');
        const semEstoque = Number(p.quantidade_estoque) <= 0;
        div.className = `pos-result-item${semEstoque ? ' is-out-of-stock' : ''}`;
        div.onclick = () => addItemToPosCart(p);

        const img = p.imagem_path
          ? `<img src="${escapeHtml(resolveImgSrc(p.imagem_path))}" style="width: 38px; height: 38px; border-radius: 8px; object-fit: cover; flex-shrink: 0;">`
          : `<div style="width: 38px; height: 38px; background: #ffffff; border: 1px solid var(--border-color); border-radius: 8px; display: flex; align-items: center; justify-content: center; color: var(--text-light); flex-shrink: 0;">${AppIcons.package}</div>`;

        let validadePosHint = '';
        if (p.data_validade && (p.status_validade === 'VENCIDO' || p.status_validade === 'VENCENDO_3M')) {
          const dtPt = p.data_validade.split('-').reverse().join('/');
          if (p.status_validade === 'VENCIDO') {
            validadePosHint = ` • <span style="color: var(--danger-red); font-weight: 700;">Vencido</span>`;
          } else {
            validadePosHint = ` • <span style="color: var(--accent-yellow); font-weight: 700;">Val.: ${dtPt}</span>`;
          }
        }

        const precoVendaNum = parseFloat(p.preco_venda) || 0;
        const promoInfo = typeof calculateItemPromoDiscount === 'function'
          ? calculateItemPromoDiscount(p)
          : { descontoUnit: 0, promoNome: null };
        const hasPromo = promoInfo && promoInfo.descontoUnit > 0;
        const precoPromoNum = hasPromo ? Math.max(0, precoVendaNum - promoInfo.descontoUnit) : precoVendaNum;

        const promoPosBadge = hasPromo
          ? `<div style="margin-top: 2px;"><span class="badge-category" style="background: #fef3c7; color: #b45309; font-size: 10px; padding: 1px 6px;" title="${escapeHtml(promoInfo.promoNome || 'Promoção')}">${AppIcons.tag} ${escapeHtml(promoInfo.promoNome || 'Promoção')}</span></div>`
          : '';

        const priceHtml = hasPromo
          ? `<div class="tabular-font" style="font-size: 10.5px; color: var(--text-muted); text-decoration: line-through;">R$ ${precoVendaNum.toFixed(2)}</div><strong class="tabular-font" style="color: #059669; font-size: 13.5px;">R$ ${precoPromoNum.toFixed(2)}</strong>`
          : `<strong class="tabular-font" style="color: #059669; font-size: 13.5px;">R$ ${precoVendaNum.toFixed(2)}</strong>`;

        let prazoPosHint = '';
        if (p.parcelas_prazo >= 1 && p.valor_parcela_prazo > 0) {
          prazoPosHint = `<div class="tabular-font" style="font-size: 10.5px; color: var(--text-muted); font-weight: 600;">ou ${p.parcelas_prazo}x R$ ${parseFloat(p.valor_parcela_prazo).toFixed(2).replace('.', ',')}</div>`;
        }

        div.innerHTML = `
          ${img}
          <div style="flex: 1; min-width: 0;">
            <strong style="display: block; font-size: 13px; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(p.nome)}">${escapeHtml(p.nome)}</strong>
            <div style="font-size: 11px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml(p.id)} • <strong style="color: ${semEstoque ? 'var(--danger-red)' : 'var(--text-main)'};">${p.quantidade_estoque} un</strong>${validadePosHint}
            </div>
            ${promoPosBadge}
          </div>
          <div style="text-align: right; flex-shrink: 0;">
            ${priceHtml}
            ${prazoPosHint}
          </div>
        `;
        resultsContainer.appendChild(div);
      });
      resultsContainer.style.display = 'grid';
    }

    function searchProductsForPos({ immediate = false } = {}) {
      clearTimeout(posDebounceTimeout);
      const searchEl = document.getElementById('posProductSearch');
      const query = (searchEl ? searchEl.value : '').trim();
      const btnClear = document.getElementById('btnClearPosProductSearch');
      if (btnClear) {
        btnClear.style.display = query.length > 0 ? 'inline-flex' : 'none';
      }

      const executeSearch = async () => {
        const reqSeq = ++posSearchRequestSeq;
        try {
          const url = query
            ? `/api/produtos?busca=${encodeURIComponent(query)}&limit=40&ativo=1`
            : '/api/produtos?limit=40&ativo=1';
          const res = await apiRequest(url);
          if (reqSeq !== posSearchRequestSeq) return;
          let items = res.produtos || [];

          if (query && typeof matchesSearchText === 'function') {
            const normQuery = typeof normalizeSearchText === 'function' ? normalizeSearchText(query).trim() : query.toLowerCase();
            items = items
              .filter(p => matchesSearchText(`${p.nome || ''} ${p.id || ''} ${p.categoria_nome || ''}`, query))
              .sort((a, b) => {
                const aIdExact = normalizeSearchText(a.id) === normQuery ? 0 : 1;
                const bIdExact = normalizeSearchText(b.id) === normQuery ? 0 : 1;
                if (aIdExact !== bIdExact) return aIdExact - bIdExact;
                const aStarts = normalizeSearchText(a.nome).startsWith(normQuery) ? 0 : 1;
                const bStarts = normalizeSearchText(b.nome).startsWith(normQuery) ? 0 : 1;
                return aStarts - bStarts;
              });
          }

          renderPosSearchResults(items, query);
        } catch (err) {
          console.error(err);
        }
      };

      if (immediate) {
        executeSearch();
      } else {
        posDebounceTimeout = setTimeout(executeSearch, 120);
      }
    }

    function addItemToPosCart(product) {
      const searchEl = document.getElementById('posProductSearch');
      const hadQuery = Boolean(searchEl && searchEl.value.trim());
      if (searchEl) {
        searchEl.value = '';
        searchEl.focus();
      }
      const btnClearPos = document.getElementById('btnClearPosProductSearch');
      if (btnClearPos) btnClearPos.style.display = 'none';
      if (hadQuery) {
        searchProductsForPos({ immediate: true });
      }

      if (product.quantidade_estoque <= 0) {
        showAlert('dashAlert', `O produto "${product.nome}" está sem estoque disponível!`);
        return;
      }

      const parcelasPrazo = parseInt(product.parcelas_prazo, 10) || null;
      const valorParcelaPrazo = parseFloat(product.valor_parcela_prazo) || null;
      const precoPrazoTotal = (parcelasPrazo && valorParcelaPrazo)
        ? Math.round((parcelasPrazo * valorParcelaPrazo + Number.EPSILON) * 100) / 100
        : null;
      const acrescimoPrazoUnit = precoPrazoTotal !== null
        ? Math.max(0, Math.round(((precoPrazoTotal - (parseFloat(product.preco_venda) || 0)) + Number.EPSILON) * 100) / 100)
        : 0;

      const existing = posCart.find(i => i.produto_id === product.id);
      if (existing) {
        if (existing.quantidade + 1 > product.quantidade_estoque) {
          showAlert('dashAlert', `Limite de estoque atingido para "${product.nome}" (${product.quantidade_estoque} un).`);
          return;
        }
        existing.quantidade += 1;
        existing.categoria_id = product.categoria_id;
        existing.preco = product.preco_venda;
        existing.preco_venda = product.preco_venda;
        existing.estoque_disponivel = product.quantidade_estoque;
        existing.parcelas_prazo = parcelasPrazo;
        existing.valor_parcela_prazo = valorParcelaPrazo;
        existing.preco_prazo_total = precoPrazoTotal;
        existing.acrescimo_prazo_unitario = acrescimoPrazoUnit;
      } else {
        posCart.push({
          produto_id: product.id,
          nome: product.nome,
          categoria_id: product.categoria_id,
          preco: product.preco_venda,
          preco_venda: product.preco_venda,
          parcelas_prazo: parcelasPrazo,
          valor_parcela_prazo: valorParcelaPrazo,
          preco_prazo_total: precoPrazoTotal,
          acrescimo_prazo_unitario: acrescimoPrazoUnit,
          estoque_disponivel: product.quantidade_estoque,
          imagem_path: product.imagem_path,
          quantidade: 1
        });
      }

      renderPosCart();
    }

    function updateCartItemQty(prodId, delta) {
      const item = posCart.find(i => i.produto_id === prodId);
      if (!item) return;

      const newQty = item.quantidade + delta;
      if (newQty <= 0) {
        posCart = posCart.filter(i => i.produto_id !== prodId);
      } else if (newQty > item.estoque_disponivel) {
        showAlert('dashAlert', `Estoque insuficiente! Disponível: ${item.estoque_disponivel} un.`);
        return;
      } else {
        item.quantidade = newQty;
      }

      renderPosCart();
    }

    function removeCartItem(prodId) {
      posCart = posCart.filter(i => i.produto_id !== prodId);
      renderPosCart();
    }

    function getCartTotals() {
      let totalItems = 0;
      let totalBruto = 0;
      let totalDesconto = 0;

      posCart.forEach(item => {
        const { descontoUnit } = calculateItemPromoDiscount(item);
        const subBruto = Math.round((item.preco_venda + Number.EPSILON) * 100) * item.quantidade;
        const itemDesc = Math.round(((descontoUnit || 0) + Number.EPSILON) * 100) * item.quantidade;
        totalItems += item.quantidade;
        totalBruto += subBruto;
        totalDesconto += itemDesc;
      });

      totalBruto /= 100;
      totalDesconto /= 100;
      const baseLiquido = Math.max(0, Math.round((totalBruto - totalDesconto) * 100) / 100);
      return {
        totalItems,
        totalBruto,
        subtotal: totalBruto,
        totalDesconto,
        totalDesc: totalDesconto,
        baseLiquido,
        totalLiquido: baseLiquido
      };
    }

    function getCartTotalLiquido() {
      return getCartTotals().baseLiquido;
    }

    function renderPosCart() {
      const container = document.getElementById('posCartTableBody');
      const countBadge = document.getElementById('posCartCountBadge');
      if (!container) return;
      container.innerHTML = '';

      if (posCart.length === 0) {
        if (countBadge) countBadge.textContent = '0 itens';
        container.innerHTML = `
          <div class="pos-cart-empty">
            <div style="font-size: 32px; margin-bottom: 8px; color: var(--text-light);"><svg class="ui-icon" viewBox="0 0 24 24"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg></div>
            <strong>Carrinho vazio</strong>
            <p style="font-size: 13px; margin-top: 4px;">Clique em um item listado no catálogo acima ou busque pelo nome/código.</p>
          </div>
        `;
        updatePosTotals(0, 0, 0, 0);
        return;
      }

      let totalItems = 0;
      let totalBruto = 0;
      let totalDesconto = 0;

      posCart.forEach(item => {
        const { descontoUnit, promoNome } = calculateItemPromoDiscount(item);
        const subBruto = item.preco_venda * item.quantidade;
        const itemDesc = descontoUnit * item.quantidade;
        const subLiquido = Math.max(0, subBruto - itemDesc);

        totalItems += item.quantidade;
        totalBruto += subBruto;
        totalDesconto += itemDesc;

        const promoBadge = promoNome
          ? `<div><span class="badge-category" style="background: #fef3c7; color: #b45309; font-size: 11px;">${AppIcons.tag} ${escapeHtml(promoNome)} (-R$ ${itemDesc.toFixed(2)})</span></div>`
          : '';

        const prazoInfo = (item.parcelas_prazo >= 1 && item.valor_parcela_prazo > 0)
          ? `<div style="font-size: 10.5px; color: var(--text-muted); font-weight: 600;">A prazo: ${item.parcelas_prazo}x R$ ${parseFloat(item.valor_parcela_prazo).toFixed(2).replace('.', ',')}</div>`
          : '';

        const img = item.imagem_path
          ? `<img src="${escapeHtml(resolveImgSrc(item.imagem_path))}" class="product-img-thumb" style="width: 42px; height: 42px; flex-shrink: 0;">`
          : `<div class="product-img-thumb" style="width: 42px; height: 42px; flex-shrink: 0;">${AppIcons.package}</div>`;

        const card = document.createElement('div');
        card.className = 'pos-cart-item-card';
        card.innerHTML = `
          <div class="pos-cart-item-top">
            ${img}
            <div class="pos-cart-item-info">
              <span class="pos-cart-item-name">${escapeHtml(item.nome)}</span>
              <div class="pos-cart-item-sku">Cód.: ${escapeHtml(item.produto_id)}</div>
            </div>
            <button type="button" class="btn-table-action" data-ui-action="removeCartItem" data-ui-args="${escapeHtml(JSON.stringify([item.produto_id]))}" title="Remover item" style="color: var(--danger-red); padding: 4px 6px; flex-shrink: 0;">${AppIcons.trash}</button>
          </div>
          ${promoBadge}
          ${prazoInfo}
          <div class="pos-cart-item-bottom">
            <div class="pos-cart-item-prices tabular-font">
              <span class="pos-cart-item-unit">
                Unit.: R$ ${parseFloat(item.preco_venda).toFixed(2)}
                ${descontoUnit > 0 ? `<span style="color: #059669; font-weight: 700; margin-left: 4px;">Promo: R$ ${(item.preco_venda - descontoUnit).toFixed(2)}</span>` : ''}
              </span>
              <div style="display: flex; align-items: baseline; gap: 6px;">
                <span class="pos-cart-item-subtotal">R$ ${subLiquido.toFixed(2)}</span>
                ${itemDesc > 0 ? `<span style="font-size: 11px; color: var(--text-muted); text-decoration: line-through;">R$ ${subBruto.toFixed(2)}</span>` : ''}
              </div>
            </div>
            <div style="display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0;">
              <button type="button" class="btn-qty-mini" data-ui-action="updateCartItemQty" data-ui-args="${escapeHtml(JSON.stringify([item.produto_id,-1]))}">-</button>
              <strong class="tabular-font" style="min-width: 22px; text-align: center; font-size: 13.5px;">${item.quantidade}</strong>
              <button type="button" class="btn-qty-mini" data-ui-action="updateCartItemQty" data-ui-args="${escapeHtml(JSON.stringify([item.produto_id,1]))}">+</button>
            </div>
          </div>
        `;
        container.appendChild(card);
      });

      if (countBadge) {
        countBadge.textContent = `${totalItems} ${totalItems === 1 ? 'unidade' : 'unidades'} (${posCart.length} ${posCart.length === 1 ? 'item' : 'itens'})`;
      }

      const totalLiquido = Math.max(0, totalBruto - totalDesconto);
      updatePosTotals(totalItems, totalBruto, totalDesconto, totalLiquido);
    }

    function updatePosTotals(itemsCount, totalBruto, totalDesconto, totalLiquido) {
      document.getElementById('posSummaryTotalItems').textContent = `${itemsCount} un`;
      document.getElementById('posSummarySubtotal').textContent = `R$ ${totalBruto.toFixed(2)}`;
      document.getElementById('posSummaryDiscount').textContent = `- R$ ${totalDesconto.toFixed(2)}`;
      document.getElementById('posGrandTotal').textContent = `R$ ${totalLiquido.toFixed(2)}`;
      document.getElementById('checkoutModalTotal').textContent = `R$ ${totalLiquido.toFixed(2)}`;
    }

    function cancelPosSale() {
      if (posCart.length === 0) return;
      showConfirmModal('Deseja realmente cancelar esta venda e limpar os itens?', AppIcons.trash, () => {
        posCart = [];
        checkoutRequestKey = null;
        renderPosCart();
        showAlert('dashAlert', 'Venda cancelada.', true);
      }, 'Sim, Cancelar', 'btn-modal-cancel');
    }

    // Modal de Checkout / Pagamento & Vendas a Prazo
    let pixModalidade = 'AVISTA';
    let usarPrecoPrazoCheckout = false;

    function getCartPrazoInfo() {
      let hasPrazoItems = false;
      let totalAcrescimoPrazoCents = 0;
      let sugestaoParcelas = 1;
      let totalPrazoItensCents = 0;
      const resumoItens = [];

      for (const item of posCart) {
        const parc = parseInt(item.parcelas_prazo, 10) || 0;
        const valParc = Number(item.valor_parcela_prazo);
        const precoAvista = Number(item.preco_venda ?? item.preco ?? 0);
        const { descontoUnit } = typeof calculateItemPromoDiscount === 'function' ? calculateItemPromoDiscount(item) : { descontoUnit: 0 };
        const precoAvistaEfetivo = Math.max(0, precoAvista - (descontoUnit || 0));
        const qtd = parseInt(item.quantidade, 10) || 1;
        const avistaUnitCents = Math.round((precoAvistaEfetivo + Number.EPSILON) * 100);
        if (parc >= 1 && Number.isFinite(valParc) && valParc > 0) {
          hasPrazoItems = true;
          if (parc > sugestaoParcelas) sugestaoParcelas = parc;
          const totalUnitPrazoCents = Math.round((parc * valParc + Number.EPSILON) * 100);
          const diffUnitCents = Math.max(0, totalUnitPrazoCents - avistaUnitCents);
          totalAcrescimoPrazoCents += diffUnitCents * qtd;
          totalPrazoItensCents += totalUnitPrazoCents * qtd;
          resumoItens.push(`${qtd}x ${item.nome} (${parc}x R$ ${valParc.toFixed(2).replace('.', ',')})`);
        } else {
          totalPrazoItensCents += avistaUnitCents * qtd;
        }
      }

      const { subtotal, totalDesc, baseLiquido } = getCartTotals();
      const totalAcrescimoPrazo = totalAcrescimoPrazoCents / 100;
      const totalPrazoLiquido = Math.max(0, Math.round((baseLiquido + totalAcrescimoPrazo + Number.EPSILON) * 100) / 100);
      const sugestaoValorParcela = sugestaoParcelas > 0
        ? Math.round((totalPrazoLiquido / sugestaoParcelas + Number.EPSILON) * 100) / 100
        : totalPrazoLiquido;

      return {
        hasPrazoItems,
        totalAcrescimoPrazo,
        totalAcrescimoPrazoCents,
        totalPrazoLiquido,
        subtotalAvista: subtotal,
        baseLiquidoAvista: baseLiquido,
        sugestaoParcelas,
        sugestaoValorParcela,
        resumoItens
      };
    }

    function ensureSelectInstallmentOption(selectEl, parcelas) {
      if (!selectEl) return;
      const targetVal = String(Math.max(1, parseInt(parcelas, 10) || 1));
      const exists = Array.from(selectEl.options).some(opt => opt.value === targetVal);
      if (!exists) {
        const opt = document.createElement('option');
        opt.value = targetVal;
        opt.textContent = `${targetVal}x Parcelado`;
        selectEl.appendChild(opt);
      }
      selectEl.value = targetVal;
    }

    function distributeMultiploPrazoSurcharge(totalAcrescimoPrazo, sugestaoParcelas = 1) {
      const acrTotalCents = Math.max(0, Math.round((Number(totalAcrescimoPrazo) + Number.EPSILON) * 100));
      const dCents = Math.max(0, Math.round(((parseFloat(document.getElementById('multiploDinheiro')?.value) || 0) + Number.EPSILON) * 100));
      const pCents = Math.max(0, Math.round(((parseFloat(document.getElementById('multiploPix')?.value) || 0) + Number.EPSILON) * 100));
      const dbCents = Math.max(0, Math.round(((parseFloat(document.getElementById('multiploDebito')?.value) || 0) + Number.EPSILON) * 100));
      const crCents = Math.max(0, Math.round(((parseFloat(document.getElementById('multiploCredito')?.value) || 0) + Number.EPSILON) * 100));

      const cardWeight = dbCents + crCents;
      const storeWeight = dCents + pCents;
      const totalWeight = cardWeight + storeWeight;

      let cardAcrCents = 0;
      let storeAcrCents = 0;

      if (totalWeight > 0) {
        cardAcrCents = Math.round((acrTotalCents * cardWeight) / totalWeight);
        storeAcrCents = acrTotalCents - cardAcrCents;
      } else {
        storeAcrCents = acrTotalCents;
      }

      const inputCartao = document.getElementById('inputAcrescimoMultiploCartao');
      const inputLoja = document.getElementById('inputAcrescimoMultiploLoja');
      const inputLegacy = document.getElementById('inputAcrescimoMultiplo');
      if (inputCartao) inputCartao.value = (cardAcrCents / 100).toFixed(2);
      if (inputLoja) inputLoja.value = (storeAcrCents / 100).toFixed(2);
      if (inputLegacy) inputLegacy.value = '0.00';

      if (sugestaoParcelas > 1) {
        if (crCents > 0) ensureSelectInstallmentOption(document.getElementById('multiploCreditoParcelas'), sugestaoParcelas);
        if (pCents > 0) ensureSelectInstallmentOption(document.getElementById('multiploPixParcelas'), sugestaoParcelas);
      }
    }

    function applyPrazoToPaymentMethod(method, options = {}) {
      const prazoInfo = getCartPrazoInfo();
      const { baseLiquido } = getCartTotals();
      const enable = options.forceEnable !== undefined ? options.forceEnable : (usarPrecoPrazoCheckout || prazoInfo.hasPrazoItems);

      if (method === 'CARTAO_CREDITO') {
        const isPrazo = typeof creditoModalidade !== 'undefined' ? (creditoModalidade === 'PRAZO') : Boolean(enable);
        const selectEl = document.getElementById('selectParcelas');
        const inputValEl = document.getElementById('inputValorParcelaCredito');
        const inputAcrEl = document.getElementById('inputAcrescimoCredito');
        const badgeEl = document.getElementById('badgeAcrescimoCreditoAuto');

        let parc = 1;
        if (isPrazo && prazoInfo.hasPrazoItems) {
          parc = prazoInfo.sugestaoParcelas;
          ensureSelectInstallmentOption(selectEl, parc);
        } else if (isPrazo) {
          parc = Math.max(1, parseInt(selectEl?.value, 10) || 1);
        } else {
          parc = 1;
          if (selectEl) selectEl.value = '1';
        }

        let valParcela = 0;
        let acr = 0;

        if (isPrazo && prazoInfo.hasPrazoItems) {
          valParcela = prazoInfo.sugestaoValorParcela;
          acr = prazoInfo.totalAcrescimoPrazo;
        } else {
          valParcela = parc > 0 ? (baseLiquido / parc) : baseLiquido;
          acr = 0;
        }

        if (inputValEl) inputValEl.value = valParcela.toFixed(2);
        if (inputAcrEl) inputAcrEl.value = acr.toFixed(2);
        if (badgeEl) {
          badgeEl.textContent = acr > 0
            ? `Acréscimo automático: + R$ ${acr.toFixed(2).replace('.', ',')} (Taxa do Cartão)`
            : 'Preço à vista parcelado sem acréscimo.';
        }
      } else if (method === 'PIX' && pixModalidade === 'PRAZO') {
        const selectEl = document.getElementById('selectParcelasPix');
        const inputValEl = document.getElementById('inputValorParcelaPix');
        const inputAcrEl = document.getElementById('inputAcrescimoPix');
        const badgeEl = document.getElementById('badgeAcrescimoPixAuto');

        let parc = 1;
        if (enable && prazoInfo.hasPrazoItems) {
          parc = prazoInfo.sugestaoParcelas;
          ensureSelectInstallmentOption(selectEl, parc);
        } else {
          parc = parseInt(selectEl?.value, 10) || 1;
        }

        let valParcela = 0;
        let acr = 0;

        if (enable && prazoInfo.hasPrazoItems) {
          valParcela = prazoInfo.sugestaoValorParcela;
          acr = prazoInfo.totalAcrescimoPrazo;
        } else {
          valParcela = parc > 0 ? (baseLiquido / parc) : baseLiquido;
          acr = 0;
        }

        if (inputValEl) inputValEl.value = valParcela.toFixed(2);
        if (inputAcrEl) inputAcrEl.value = acr.toFixed(2);
        if (badgeEl) {
          badgeEl.textContent = acr > 0
            ? `Acréscimo automático: + R$ ${acr.toFixed(2).replace('.', ',')} (Receita da Loja)`
            : 'Preço à vista parcelado sem acréscimo.';
        }
      } else if (method === 'CREDITO_LOJA') {
        const selectEl = document.getElementById('selectParcelasCredLoja');
        const inputValEl = document.getElementById('inputValorParcelaCredLoja');
        const inputAcrEl = document.getElementById('inputAcrescimoCredLoja');
        const badgeEl = document.getElementById('badgeAcrescimoCredLojaAuto');

        let parc = 1;
        if (enable && prazoInfo.hasPrazoItems) {
          parc = prazoInfo.sugestaoParcelas;
          ensureSelectInstallmentOption(selectEl, parc);
        } else {
          parc = parseInt(selectEl?.value, 10) || 1;
        }

        let valParcela = 0;
        let acr = 0;

        if (enable && prazoInfo.hasPrazoItems) {
          valParcela = prazoInfo.sugestaoValorParcela;
          acr = prazoInfo.totalAcrescimoPrazo;
        } else {
          valParcela = parc > 0 ? (baseLiquido / parc) : baseLiquido;
          acr = 0;
        }

        if (inputValEl) inputValEl.value = valParcela.toFixed(2);
        if (inputAcrEl) inputAcrEl.value = acr.toFixed(2);
        if (badgeEl) {
          badgeEl.textContent = acr > 0
            ? `Acréscimo automático: + R$ ${acr.toFixed(2).replace('.', ',')} (Receita da Loja)`
            : 'Preço à vista parcelado sem acréscimo.';
        }
      } else if (method === 'MULTIPLO') {
        if (enable && prazoInfo.hasPrazoItems) {
          distributeMultiploPrazoSurcharge(prazoInfo.totalAcrescimoPrazo, prazoInfo.sugestaoParcelas);
        }
      }
    }

    function onParcelasChange(method) {
      const { baseLiquido } = getCartTotals();
      const prazoInfo = getCartPrazoInfo();

      if (method === 'CARTAO_CREDITO') {
        const parc = parseInt(document.getElementById('selectParcelas')?.value, 10) || 1;
        const inputValEl = document.getElementById('inputValorParcelaCredito');
        const inputAcrEl = document.getElementById('inputAcrescimoCredito');
        const badgeEl = document.getElementById('badgeAcrescimoCreditoAuto');

        let valParcela = 0;
        let acr = 0;

        const isPrazoMode = typeof creditoModalidade !== 'undefined' ? (creditoModalidade === 'PRAZO') : Boolean(usarPrecoPrazoCheckout);
        if (isPrazoMode && prazoInfo.hasPrazoItems) {
          const totalPrazo = prazoInfo.totalPrazoLiquido;
          valParcela = parc > 0 ? Math.round((totalPrazo / parc + Number.EPSILON) * 100) / 100 : totalPrazo;
          acr = Math.max(0, Math.round(((parc * valParcela) - baseLiquido + Number.EPSILON) * 100) / 100);
        } else {
          const totalAtual = baseLiquido + (parseFloat(inputAcrEl?.value) || 0);
          valParcela = parc > 0 ? Math.round((totalAtual / parc + Number.EPSILON) * 100) / 100 : totalAtual;
          acr = Math.max(0, Math.round(((parc * valParcela) - baseLiquido + Number.EPSILON) * 100) / 100);
        }

        if (inputValEl) inputValEl.value = valParcela.toFixed(2);
        if (inputAcrEl) inputAcrEl.value = acr.toFixed(2);
        if (badgeEl) {
          badgeEl.textContent = acr > 0
            ? `Acréscimo calculado: + R$ ${acr.toFixed(2).replace('.', ',')} (Taxa do Cartão)`
            : 'Preço à vista parcelado sem acréscimo.';
        }
      } else if (method === 'PIX') {
        const parc = parseInt(document.getElementById('selectParcelasPix')?.value, 10) || 1;
        const inputValEl = document.getElementById('inputValorParcelaPix');
        const inputAcrEl = document.getElementById('inputAcrescimoPix');
        const badgeEl = document.getElementById('badgeAcrescimoPixAuto');

        let valParcela = 0;
        let acr = 0;

        if (pixModalidade === 'PRAZO' && prazoInfo.hasPrazoItems) {
          const totalPrazo = prazoInfo.totalPrazoLiquido;
          valParcela = parc > 0 ? Math.round((totalPrazo / parc + Number.EPSILON) * 100) / 100 : totalPrazo;
          acr = Math.max(0, Math.round(((parc * valParcela) - baseLiquido + Number.EPSILON) * 100) / 100);
        } else {
          const totalAtual = baseLiquido + (parseFloat(inputAcrEl?.value) || 0);
          valParcela = parc > 0 ? Math.round((totalAtual / parc + Number.EPSILON) * 100) / 100 : totalAtual;
          acr = Math.max(0, Math.round(((parc * valParcela) - baseLiquido + Number.EPSILON) * 100) / 100);
        }

        if (inputValEl) inputValEl.value = valParcela.toFixed(2);
        if (inputAcrEl) inputAcrEl.value = acr.toFixed(2);
        if (badgeEl) {
          badgeEl.textContent = acr > 0
            ? `Acréscimo calculado: + R$ ${acr.toFixed(2).replace('.', ',')} (Receita da Loja)`
            : 'Preço à vista parcelado sem acréscimo.';
        }
      } else if (method === 'CREDITO_LOJA') {
        const parc = parseInt(document.getElementById('selectParcelasCredLoja')?.value, 10) || 1;
        const inputValEl = document.getElementById('inputValorParcelaCredLoja');
        const inputAcrEl = document.getElementById('inputAcrescimoCredLoja');
        const badgeEl = document.getElementById('badgeAcrescimoCredLojaAuto');

        let valParcela = 0;
        let acr = 0;

        if (prazoInfo.hasPrazoItems) {
          const totalPrazo = prazoInfo.totalPrazoLiquido;
          valParcela = parc > 0 ? Math.round((totalPrazo / parc + Number.EPSILON) * 100) / 100 : totalPrazo;
          acr = Math.max(0, Math.round(((parc * valParcela) - baseLiquido + Number.EPSILON) * 100) / 100);
        } else {
          const totalAtual = baseLiquido + (parseFloat(inputAcrEl?.value) || 0);
          valParcela = parc > 0 ? Math.round((totalAtual / parc + Number.EPSILON) * 100) / 100 : totalAtual;
          acr = Math.max(0, Math.round(((parc * valParcela) - baseLiquido + Number.EPSILON) * 100) / 100);
        }

        if (inputValEl) inputValEl.value = valParcela.toFixed(2);
        if (inputAcrEl) inputAcrEl.value = acr.toFixed(2);
        if (badgeEl) {
          badgeEl.textContent = acr > 0
            ? `Acréscimo calculado: + R$ ${acr.toFixed(2).replace('.', ',')} (Receita da Loja)`
            : 'Preço à vista parcelado sem acréscimo.';
        }
      }

      updateCheckoutCalculations();
    }
    window.onParcelasChange = onParcelasChange;

    function onValorParcelaInput(method) {
      const { baseLiquido } = getCartTotals();

      if (method === 'CARTAO_CREDITO') {
        const parc = parseInt(document.getElementById('selectParcelas')?.value, 10) || 1;
        const valParcela = Math.max(0, parseFloat(document.getElementById('inputValorParcelaCredito')?.value) || 0);
        const totalInformado = Math.round((parc * valParcela + Number.EPSILON) * 100) / 100;
        const acr = Math.max(0, Math.round((totalInformado - baseLiquido + Number.EPSILON) * 100) / 100);

        const inputAcrEl = document.getElementById('inputAcrescimoCredito');
        if (inputAcrEl) inputAcrEl.value = acr.toFixed(2);
        const badgeEl = document.getElementById('badgeAcrescimoCreditoAuto');
        if (badgeEl) {
          badgeEl.textContent = acr > 0
            ? `Acréscimo automático calculado: + R$ ${acr.toFixed(2).replace('.', ',')} (Taxa do Cartão)`
            : 'Preço à vista parcelado sem acréscimo.';
        }
      } else if (method === 'PIX') {
        const parc = parseInt(document.getElementById('selectParcelasPix')?.value, 10) || 1;
        const valParcela = Math.max(0, parseFloat(document.getElementById('inputValorParcelaPix')?.value) || 0);
        const totalInformado = Math.round((parc * valParcela + Number.EPSILON) * 100) / 100;
        const acr = Math.max(0, Math.round((totalInformado - baseLiquido + Number.EPSILON) * 100) / 100);

        const inputAcrEl = document.getElementById('inputAcrescimoPix');
        if (inputAcrEl) inputAcrEl.value = acr.toFixed(2);
        const badgeEl = document.getElementById('badgeAcrescimoPixAuto');
        if (badgeEl) {
          badgeEl.textContent = acr > 0
            ? `Acréscimo automático calculado: + R$ ${acr.toFixed(2).replace('.', ',')} (Receita da Loja)`
            : 'Preço à vista parcelado sem acréscimo.';
        }
      } else if (method === 'CREDITO_LOJA') {
        const parc = parseInt(document.getElementById('selectParcelasCredLoja')?.value, 10) || 1;
        const valParcela = Math.max(0, parseFloat(document.getElementById('inputValorParcelaCredLoja')?.value) || 0);
        const totalInformado = Math.round((parc * valParcela + Number.EPSILON) * 100) / 100;
        const acr = Math.max(0, Math.round((totalInformado - baseLiquido + Number.EPSILON) * 100) / 100);

        const inputAcrEl = document.getElementById('inputAcrescimoCredLoja');
        if (inputAcrEl) inputAcrEl.value = acr.toFixed(2);
        const badgeEl = document.getElementById('badgeAcrescimoCredLojaAuto');
        if (badgeEl) {
          badgeEl.textContent = acr > 0
            ? `Acréscimo automático calculado: + R$ ${acr.toFixed(2).replace('.', ',')} (Receita da Loja)`
            : 'Preço à vista parcelado sem acréscimo.';
        }
      }

      updateCheckoutCalculations();
    }
    window.onValorParcelaInput = onValorParcelaInput;
