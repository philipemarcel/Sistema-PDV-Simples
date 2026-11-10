    // Estado do Carrinho da Frente de Caixa (Módulo 3)
    let posCart = [];
    let selectedPayment = 'DINHEIRO';


    // ==========================================
    // FRENTE DE CAIXA (Módulo 3 - Vendas & Checkout)
    // ==========================================
    function searchProductsForPos() {
      clearTimeout(posDebounceTimeout);
      const query = document.getElementById('posProductSearch').value.trim();
      const resultsContainer = document.getElementById('posSearchResults');
      const btnClear = document.getElementById('btnClearPosProductSearch');
      if (btnClear) {
        btnClear.style.display = query.length > 0 ? 'inline-flex' : 'none';
      }

      if (!query || query.length < 1) {
        resultsContainer.style.display = 'none';
        return;
      }

      posDebounceTimeout = setTimeout(async () => {
        try {
          const res = await apiRequest(`/api/produtos?busca=${encodeURIComponent(query)}&limit=10&ativo=1`);
          const items = res.produtos || [];

          if (items.length === 0) {
            resultsContainer.innerHTML = '<div style="padding: 14px; text-align: center; color: var(--text-muted); font-size: 13px;">Nenhum produto encontrado.</div>';
            resultsContainer.style.display = 'block';
            return;
          }

          resultsContainer.innerHTML = '';
          items.forEach(p => {
            const div = document.createElement('div');
            div.className = 'pos-result-item';
            div.onclick = () => addItemToPosCart(p);

            const img = p.imagem_path
              ? `<img src="${escapeHtml(resolveImgSrc(p.imagem_path))}" style="width: 36px; height: 36px; border-radius: 6px; object-fit: cover;">`
              : `<div style="width: 36px; height: 36px; background: #faf8f8; border-radius: 6px; display: flex; align-items: center; justify-content: center; color: var(--text-light);">${AppIcons.package}</div>`;

            let validadePosHint = '';
            if (p.data_validade && (p.status_validade === 'VENCIDO' || p.status_validade === 'VENCENDO_3M')) {
              const dtPt = p.data_validade.split('-').reverse().join('/');
              if (p.status_validade === 'VENCIDO') {
                validadePosHint = ` • <span style="color: var(--danger-red); font-weight: 700;">Vencido (${dtPt})</span>`;
              } else {
                validadePosHint = ` • <span style="color: var(--accent-yellow); font-weight: 700;">Val.: ${dtPt}</span>`;
              }
            }

            let prazoPosHint = '';
            if (p.parcelas_prazo >= 1 && p.valor_parcela_prazo > 0) {
              const totP = p.preco_prazo_total || (p.parcelas_prazo * p.valor_parcela_prazo);
              prazoPosHint = `<div class="tabular-font" style="font-size: 11px; color: var(--text-muted); font-weight: 600;">ou ${p.parcelas_prazo}x de R$ ${parseFloat(p.valor_parcela_prazo).toFixed(2).replace('.', ',')} (R$ ${parseFloat(totP).toFixed(2).replace('.', ',')})</div>`;
            }

            div.innerHTML = `
              ${img}
              <div style="flex: 1;">
                <strong style="font-size: 14px; color: #0f172a;">${escapeHtml(p.nome)}</strong>
                <div style="font-size: 12px; color: var(--text-muted);">Cód.: ${escapeHtml(p.id)} • Estoque: <strong>${p.quantidade_estoque} un</strong>${validadePosHint}</div>
              </div>
              <div style="text-align: right;">
                <strong class="tabular-font" style="color: #059669; font-size: 15px;">R$ ${parseFloat(p.preco_venda).toFixed(2)}</strong>
                ${prazoPosHint}
              </div>
            `;
            resultsContainer.appendChild(div);
          });
          resultsContainer.style.display = 'block';
        } catch (err) {
          console.error(err);
        }
      }, 200);
    }

    function addItemToPosCart(product) {
      document.getElementById('posSearchResults').style.display = 'none';
      document.getElementById('posProductSearch').value = '';
      const btnClearPos = document.getElementById('btnClearPosProductSearch');
      if (btnClearPos) btnClearPos.style.display = 'none';
      document.getElementById('posProductSearch').focus();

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
      const tbody = document.getElementById('posCartTableBody');
      tbody.innerHTML = '';

      if (posCart.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="6" style="text-align: center; color: var(--text-muted); padding: 48px 20px;">
              <div style="font-size: 36px; margin-bottom: 8px; color: var(--text-light);"><svg class="ui-icon" viewBox="0 0 24 24"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg></div>
              <strong>Carrinho vazio</strong>
              <p style="font-size: 13px; margin-top: 4px;">Busque produtos pelo campo acima ou digite o código de barras.</p>
            </td>
          </tr>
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
          ? `<div style="margin-top: 4px;"><span class="badge-category" style="background: #fef3c7; color: #b45309; font-size: 11px;">${AppIcons.tag} ${promoNome} (-R$ ${itemDesc.toFixed(2)})</span></div>`
          : '';

        const img = item.imagem_path
          ? `<img src="${escapeHtml(resolveImgSrc(item.imagem_path))}" class="product-img-thumb" style="width: 38px; height: 38px;">`
          : `<div class="product-img-thumb" style="width: 38px; height: 38px;">${AppIcons.package}</div>`;

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${img}</td>
          <td>
            <strong>${escapeHtml(item.nome)}</strong>
            <div style="font-size: 11px; color: var(--text-muted);">Cód.: ${escapeHtml(item.produto_id)}</div>
            ${promoBadge}
          </td>
          <td style="text-align: right;" class="tabular-font">
            <div>R$ ${parseFloat(item.preco_venda).toFixed(2)}</div>
            ${descontoUnit > 0 ? `<div style="font-size: 11px; color: #059669; font-weight: 700;">Promo: R$ ${(item.preco_venda - descontoUnit).toFixed(2)}</div>` : ''}
            ${item.parcelas_prazo >= 1 && item.valor_parcela_prazo > 0 ? `<div style="font-size: 10.5px; color: var(--text-muted); font-weight: 600;">A prazo: ${item.parcelas_prazo}x R$ ${parseFloat(item.valor_parcela_prazo).toFixed(2).replace('.', ',')}</div>` : ''}
          </td>
          <td style="text-align: center;">
            <div style="display: inline-flex; align-items: center; gap: 8px;">
              <button type="button" class="btn-qty-mini" data-ui-action="updateCartItemQty" data-ui-args="${escapeHtml(JSON.stringify([item.produto_id,-1]))}">-</button>
              <strong style="min-width: 20px; text-align: center;">${item.quantidade}</strong>
              <button type="button" class="btn-qty-mini" data-ui-action="updateCartItemQty" data-ui-args="${escapeHtml(JSON.stringify([item.produto_id,1]))}">+</button>
            </div>
          </td>
          <td style="text-align: right;">
            <strong style="color: #059669;">R$ ${subLiquido.toFixed(2)}</strong>
            ${itemDesc > 0 ? `<div style="font-size: 11px; color: var(--text-muted); text-decoration: line-through;">R$ ${subBruto.toFixed(2)}</div>` : ''}
          </td>
          <td style="text-align: right;">
            <button class="btn-table-action" data-ui-action="removeCartItem" data-ui-args="${escapeHtml(JSON.stringify([item.produto_id]))}" style="color: var(--danger-red); padding: 4px 8px;">${AppIcons.trash}</button>
          </td>
        `;
        tbody.appendChild(tr);
      });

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
