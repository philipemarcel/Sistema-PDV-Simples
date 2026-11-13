    let creditoModalidade = 'AVISTA';

    function setCheckoutPrazoMode(enable, { skipUpdate = false } = {}) {
      const prazoInfo = getCartPrazoInfo();
      usarPrecoPrazoCheckout = Boolean(enable && prazoInfo.hasPrazoItems);

      applyPrazoToPaymentMethod(selectedPayment, { forceEnable: usarPrecoPrazoCheckout });

      if (!skipUpdate) {
        updateCheckoutCalculations();
        if (selectedPayment === 'MULTIPLO' && typeof updateMultiploCalculations === 'function') {
          updateMultiploCalculations();
        }
      }
    }
    window.setCheckoutPrazoMode = setCheckoutPrazoMode;

    function setCreditoModalidade(modo) {
      creditoModalidade = modo;
      const btnAvista = document.getElementById('btnCreditoModoAvista');
      const btnPrazo = document.getElementById('btnCreditoModoPrazo');
      const boxPrazo = document.getElementById('boxCreditoPrazoFields');
      const boxAvista = document.getElementById('boxCreditoAvistaInfo');
      const prazoInfo = getCartPrazoInfo();

      if (modo === 'PRAZO') {
        if (btnPrazo) btnPrazo.classList.add('selected');
        if (btnAvista) btnAvista.classList.remove('selected');
        if (boxPrazo) boxPrazo.classList.remove('hidden');
        if (boxAvista) boxAvista.classList.add('hidden');
        usarPrecoPrazoCheckout = Boolean(prazoInfo.hasPrazoItems);
        applyPrazoToPaymentMethod('CARTAO_CREDITO', { forceEnable: true });
      } else {
        if (btnAvista) btnAvista.classList.add('selected');
        if (btnPrazo) btnPrazo.classList.remove('selected');
        if (boxPrazo) boxPrazo.classList.add('hidden');
        if (boxAvista) boxAvista.classList.remove('hidden');
        usarPrecoPrazoCheckout = false;
        if (document.getElementById('selectParcelas')) document.getElementById('selectParcelas').value = '1';
        if (document.getElementById('inputAcrescimoCredito')) document.getElementById('inputAcrescimoCredito').value = '0.00';
        if (document.getElementById('inputValorParcelaCredito')) {
          const { baseLiquido } = getCheckoutEffectiveTotals();
          document.getElementById('inputValorParcelaCredito').value = baseLiquido.toFixed(2);
        }
      }
      updateCheckoutCalculations();
    }
    window.setCreditoModalidade = setCreditoModalidade;

    function setPixModalidade(modo) {
      pixModalidade = modo;
      const btnAvista = document.getElementById('btnPixModoAvista');
      const btnPrazo = document.getElementById('btnPixModoPrazo');
      const boxPrazo = document.getElementById('boxPixPrazoFields');
      const boxAvista = document.getElementById('boxPixAvistaInfo');
      const prazoInfo = getCartPrazoInfo();

      if (modo === 'PRAZO') {
        if (btnPrazo) btnPrazo.classList.add('selected');
        if (btnAvista) btnAvista.classList.remove('selected');
        if (boxPrazo) boxPrazo.classList.remove('hidden');
        if (boxAvista) boxAvista.classList.add('hidden');
        usarPrecoPrazoCheckout = Boolean(prazoInfo.hasPrazoItems);
        applyPrazoToPaymentMethod('PIX', { forceEnable: true });
      } else {
        if (btnAvista) btnAvista.classList.add('selected');
        if (btnPrazo) btnPrazo.classList.remove('selected');
        if (boxPrazo) boxPrazo.classList.add('hidden');
        if (boxAvista) boxAvista.classList.remove('hidden');
        usarPrecoPrazoCheckout = false;
        if (document.getElementById('selectParcelasPix')) document.getElementById('selectParcelasPix').value = '1';
        if (document.getElementById('inputAcrescimoPix')) document.getElementById('inputAcrescimoPix').value = '0.00';
        if (document.getElementById('inputValorParcelaPix')) {
          const { baseLiquido } = getCheckoutEffectiveTotals();
          document.getElementById('inputValorParcelaPix').value = baseLiquido.toFixed(2);
        }
      }
      updateCheckoutCalculations();
    }
    window.setPixModalidade = setPixModalidade;

    function openCheckoutModal() {
      if (saleSubmitting) return;
      checkoutRequestKey = null;
      usarPrecoPrazoCheckout = false;
      if (typeof clearFormValidation === 'function') {
        clearFormValidation(document.getElementById('checkoutModal'));
      }
      clearCheckoutCliente();
      const clientInput = document.getElementById('checkoutClienteSearch');
      if (clientInput) clientInput.value = '';
      const btnClearClient = document.getElementById('btnClearClienteSearch');
      if (btnClearClient) btnClearClient.style.display = 'none';
      if (posCart.length === 0) {
        showAlert('dashAlert', 'Adicione pelo menos um item ao carrinho para finalizar a venda.');
        return;
      }
      hideAlert('dashAlert');
      hideAlert('checkoutAlert');
      const chkDiscount = document.getElementById('chkEnableCheckoutDiscount');
      const wrapDiscount = document.getElementById('checkoutManualDiscountWrap');
      const inputDiscount = document.getElementById('inputCheckoutDiscount');
      if (chkDiscount) chkDiscount.checked = false;
      if (wrapDiscount) wrapDiscount.classList.add('hidden');
      if (inputDiscount) inputDiscount.value = '';
      document.getElementById('inputValorRecebido').value = '';
      if (document.getElementById('inputAcrescimoCredito')) document.getElementById('inputAcrescimoCredito').value = '0.00';
      if (document.getElementById('inputValorParcelaCredito')) document.getElementById('inputValorParcelaCredito').value = '0.00';
      if (document.getElementById('inputAcrescimoPix')) document.getElementById('inputAcrescimoPix').value = '0.00';
      if (document.getElementById('inputValorParcelaPix')) document.getElementById('inputValorParcelaPix').value = '0.00';
      if (document.getElementById('inputAcrescimoMultiplo')) document.getElementById('inputAcrescimoMultiplo').value = '0.00';
      if (document.getElementById('inputAcrescimoMultiploCartao')) document.getElementById('inputAcrescimoMultiploCartao').value = '0.00';
      if (document.getElementById('inputAcrescimoMultiploLoja')) document.getElementById('inputAcrescimoMultiploLoja').value = '0.00';
      if (document.getElementById('inputAcrescimoCredLoja')) document.getElementById('inputAcrescimoCredLoja').value = '0.00';
      if (document.getElementById('inputValorParcelaCredLoja')) document.getElementById('inputValorParcelaCredLoja').value = '0.00';
      if (document.getElementById('multiploDinheiro')) document.getElementById('multiploDinheiro').value = '0.00';
      if (document.getElementById('multiploDebito')) document.getElementById('multiploDebito').value = '0.00';
      if (document.getElementById('multiploPix')) document.getElementById('multiploPix').value = '0.00';
      if (document.getElementById('multiploCredito')) document.getElementById('multiploCredito').value = '0.00';
      if (document.getElementById('multiploPixParcelas')) document.getElementById('multiploPixParcelas').value = '1';
      if (document.getElementById('multiploCreditoParcelas')) document.getElementById('multiploCreditoParcelas').value = '1';
      if (document.getElementById('selectParcelas')) document.getElementById('selectParcelas').value = '1';
      if (document.getElementById('selectParcelasPix')) document.getElementById('selectParcelasPix').value = '1';
      if (document.getElementById('selectParcelasCredLoja')) document.getElementById('selectParcelasCredLoja').value = '1';
      setPixModalidade('AVISTA');
      setCreditoModalidade('AVISTA');
      selectPaymentMethod('DINHEIRO');
      updateCheckoutCalculations();
      document.getElementById('checkoutModal').classList.remove('hidden');
    }

    function selectPaymentMethod(method) {
      selectedPayment = method;
      document.querySelectorAll('.payment-option-btn').forEach(btn => btn.classList.remove('selected'));

      ['payDetailsDinheiro', 'payDetailsCredito', 'payDetailsPix', 'payDetailsMultiplo', 'payDetailsCredLoja'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
      });

      const prazoInfo = getCartPrazoInfo();

      if (method === 'DINHEIRO') {
        document.getElementById('payBtnDinheiro')?.classList.add('selected');
        document.getElementById('payDetailsDinheiro')?.classList.remove('hidden');
        usarPrecoPrazoCheckout = false;
        document.getElementById('inputValorRecebido')?.focus();
      } else if (method === 'PIX') {
        document.getElementById('payBtnPix')?.classList.add('selected');
        document.getElementById('payDetailsPix')?.classList.remove('hidden');
        if (prazoInfo.hasPrazoItems) {
          setPixModalidade('PRAZO');
        } else {
          setPixModalidade(pixModalidade || 'AVISTA');
        }
      } else if (method === 'CARTAO_DEBITO') {
        document.getElementById('payBtnDebito')?.classList.add('selected');
        usarPrecoPrazoCheckout = false;
      } else if (method === 'CARTAO_CREDITO') {
        document.getElementById('payBtnCredito')?.classList.add('selected');
        document.getElementById('payDetailsCredito')?.classList.remove('hidden');
        if (prazoInfo.hasPrazoItems) {
          setCreditoModalidade('PRAZO');
        } else {
          setCreditoModalidade(creditoModalidade || 'AVISTA');
        }
      } else if (method === 'CREDITO_LOJA') {
        document.getElementById('payBtnCredLoja')?.classList.add('selected');
        document.getElementById('payDetailsCredLoja')?.classList.remove('hidden');
        usarPrecoPrazoCheckout = Boolean(prazoInfo.hasPrazoItems);
        applyPrazoToPaymentMethod('CREDITO_LOJA', { forceEnable: true });
      } else if (method === 'MULTIPLO') {
        document.getElementById('payBtnMultiplo')?.classList.add('selected');
        document.getElementById('payDetailsMultiplo')?.classList.remove('hidden');
        usarPrecoPrazoCheckout = Boolean(prazoInfo.hasPrazoItems);
        if (prazoInfo.hasPrazoItems) {
          distributeMultiploPrazoSurcharge(prazoInfo.totalAcrescimoPrazo, prazoInfo.sugestaoParcelas);
        }
      }

      updateCheckoutCalculations();
      if (method === 'MULTIPLO' && typeof updateMultiploCalculations === 'function') {
        updateMultiploCalculations();
      }
    }

    function getCheckoutManualDiscountCents(maxBaseLiquidoCents = null) {
      const chk = document.getElementById('chkEnableCheckoutDiscount');
      const input = document.getElementById('inputCheckoutDiscount');
      if (!chk || !chk.checked || !input) return 0;
      const rawVal = parseFloat(String(input.value || '').replace(',', '.'));
      if (!Number.isFinite(rawVal) || rawVal <= 0) return 0;
      const cents = Math.round((rawVal + Number.EPSILON) * 100);
      if (maxBaseLiquidoCents !== null) {
        return Math.min(Math.max(0, maxBaseLiquidoCents), cents);
      }
      return cents;
    }

    function getCheckoutEffectiveTotals() {
      const { subtotal, totalDesc: promoDesc, baseLiquido: promoBaseLiquido } = getCartTotals();
      const promoBaseCents = Math.max(0, Math.round((promoBaseLiquido + Number.EPSILON) * 100));
      const promoDescCents = Math.max(0, Math.round((promoDesc + Number.EPSILON) * 100));
      const manualDescCents = getCheckoutManualDiscountCents(promoBaseCents);
      const effectiveBaseCents = Math.max(0, promoBaseCents - manualDescCents);
      const totalDescCents = promoDescCents + manualDescCents;
      return {
        subtotal,
        promoDesc,
        manualDesc: manualDescCents / 100,
        manualDescCents,
        totalDesc: totalDescCents / 100,
        baseLiquido: effectiveBaseCents / 100
      };
    }

    function toggleCheckoutDiscountField() {
      const chk = document.getElementById('chkEnableCheckoutDiscount');
      const wrap = document.getElementById('checkoutManualDiscountWrap');
      const input = document.getElementById('inputCheckoutDiscount');
      const enabled = Boolean(chk && chk.checked);
      if (wrap) wrap.classList.toggle('hidden', !enabled);
      if (input) {
        if (enabled) {
          input.focus();
          input.select();
        } else {
          input.value = '';
        }
      }
      updateCheckoutCalculations();
      if (selectedPayment === 'MULTIPLO' && typeof updateMultiploCalculations === 'function') {
        updateMultiploCalculations();
      }
    }
    window.toggleCheckoutDiscountField = toggleCheckoutDiscountField;

    function handleCheckoutDiscountInput() {
      const input = document.getElementById('inputCheckoutDiscount');
      const { baseLiquido: promoBase } = getCartTotals();
      if (input) {
        const val = parseFloat(input.value);
        if (Number.isFinite(val) && val > promoBase) {
          input.value = promoBase.toFixed(2);
        }
      }
      updateCheckoutCalculations();
      if (selectedPayment === 'MULTIPLO' && typeof updateMultiploCalculations === 'function') {
        updateMultiploCalculations();
      }
    }
    window.handleCheckoutDiscountInput = handleCheckoutDiscountInput;

    function isCheckoutSaleInstallmentOrCredit() {
      if (selectedPayment === 'CREDITO_LOJA') return true;
      if (selectedPayment === 'CARTAO_CREDITO') {
        const p = parseInt(document.getElementById('selectParcelas')?.value || '1', 10) || 1;
        return creditoModalidade === 'PRAZO' || p > 1;
      }
      if (selectedPayment === 'PIX') {
        const p = parseInt(document.getElementById('selectParcelasPix')?.value || '1', 10) || 1;
        return pixModalidade === 'PRAZO' || p > 1;
      }
      if (selectedPayment === 'MULTIPLO') {
        const pAmt = parseFloat(document.getElementById('multiploPix')?.value) || 0;
        const cAmt = parseFloat(document.getElementById('multiploCredito')?.value) || 0;
        const pParc = parseInt(document.getElementById('multiploPixParcelas')?.value || '1', 10) || 1;
        const cParc = parseInt(document.getElementById('multiploCreditoParcelas')?.value || '1', 10) || 1;
        return (pAmt > 0 && pParc > 1) || (cAmt > 0 && cParc > 1);
      }
      return false;
    }

    function updateCheckoutCalculations() {
      const { subtotal, promoDesc, manualDesc, totalDesc, baseLiquido } = getCheckoutEffectiveTotals();
      const prazoInfo = getCartPrazoInfo();

      let acrescimo = 0;
      let acrescimoCartao = 0;
      let acrescimoLoja = 0;
      let parcelas = 1;

      if (selectedPayment === 'CARTAO_CREDITO') {
        if (creditoModalidade === 'PRAZO') {
          parcelas = parseInt(document.getElementById('selectParcelas').value, 10) || 1;
          acrescimoCartao = Math.max(0, parseFloat(document.getElementById('inputAcrescimoCredito').value) || 0);
          acrescimo = acrescimoCartao;
        } else {
          parcelas = 1;
          acrescimoCartao = 0;
          acrescimo = 0;
        }
      } else if (selectedPayment === 'CARTAO_DEBITO') {
        parcelas = 1;
        acrescimoCartao = 0;
        acrescimo = 0;
      } else if (selectedPayment === 'DINHEIRO') {
        parcelas = 1;
        acrescimoLoja = 0;
        acrescimo = 0;
      } else if (selectedPayment === 'PIX') {
        if (pixModalidade === 'PRAZO') {
          parcelas = parseInt(document.getElementById('selectParcelasPix').value, 10) || 1;
          acrescimoLoja = Math.max(0, parseFloat(document.getElementById('inputAcrescimoPix').value) || 0);
          acrescimo = acrescimoLoja;
        } else {
          parcelas = 1;
          acrescimoLoja = 0;
          acrescimo = 0;
        }
      } else if (selectedPayment === 'CREDITO_LOJA') {
        parcelas = parseInt(document.getElementById('selectParcelasCredLoja')?.value || '1', 10) || 1;
        acrescimoLoja = Math.max(0, parseFloat(document.getElementById('inputAcrescimoCredLoja')?.value) || 0);
        acrescimo = acrescimoLoja;
      } else if (selectedPayment === 'MULTIPLO') {
        const mc = Math.max(0, parseFloat(document.getElementById('inputAcrescimoMultiploCartao')?.value) || 0);
        const ml = Math.max(0, parseFloat(document.getElementById('inputAcrescimoMultiploLoja')?.value) || 0);
        const legacy = Math.max(0, parseFloat(document.getElementById('inputAcrescimoMultiplo')?.value) || 0);
        acrescimoCartao = mc;
        acrescimoLoja = ml + legacy;
        acrescimo = mc + ml + legacy;
      }

      const totalFinal = Math.max(0, baseLiquido + acrescimo);

      if (document.getElementById('checkoutModalSubtotal')) {
        document.getElementById('checkoutModalSubtotal').textContent = `R$ ${subtotal.toFixed(2).replace('.', ',')}`;
      }

      const discRow = document.getElementById('checkoutDiscountRow');
      const discLabel = document.getElementById('checkoutDiscountLabel');
      if (discRow) {
        if (totalDesc > 0) {
          discRow.style.display = 'flex';
          if (discLabel) {
            if (promoDesc > 0 && manualDesc > 0) discLabel.textContent = 'Descontos (Promoção + Checkout):';
            else if (manualDesc > 0) discLabel.textContent = 'Desconto Aplicado no Checkout:';
            else discLabel.textContent = 'Descontos Promocionais:';
          }
          document.getElementById('checkoutModalDesconto').textContent = `- R$ ${totalDesc.toFixed(2).replace('.', ',')}`;
        } else {
          discRow.style.display = 'none';
        }
      }

      const acreRow = document.getElementById('checkoutAcrescimoRow');
      if (acreRow) {
        if (acrescimo > 0) {
          acreRow.style.display = 'flex';
          let acreLabel = `+ R$ ${acrescimo.toFixed(2).replace('.', ',')}`;
          if (acrescimoCartao > 0 && acrescimoLoja > 0) {
            acreLabel += ` (Cartão: R$ ${acrescimoCartao.toFixed(2).replace('.', ',')} | Dinheiro/PIX: R$ ${acrescimoLoja.toFixed(2).replace('.', ',')})`;
          } else if (acrescimoCartao > 0) {
            acreLabel += ` (Classificado: Cartão)`;
          } else if (acrescimoLoja > 0) {
            acreLabel += ` (Classificado: Dinheiro/PIX/Loja)`;
          }
          document.getElementById('checkoutModalAcrescimo').textContent = acreLabel;
        } else {
          acreRow.style.display = 'none';
        }
      }

      if (document.getElementById('checkoutModalTotal')) {
        document.getElementById('checkoutModalTotal').textContent = `R$ ${totalFinal.toFixed(2).replace('.', ',')}`;
      }

      // Resumo de parcelamento
      const summaryElem = document.getElementById('checkoutParcelasSummary');
      const valorParcela = parcelas > 0 ? (totalFinal / parcelas) : totalFinal;
      const txtParcela = `${parcelas}x de R$ ${valorParcela.toFixed(2).replace('.', ',')}${acrescimo > 0 ? ` (com acréscimo de R$ ${acrescimo.toFixed(2).replace('.', ',')})` : ''}`;

      if (selectedPayment === 'CARTAO_CREDITO') {
        document.getElementById('parcelaValueText').textContent = txtParcela;
        if (summaryElem) {
          summaryElem.style.display = (creditoModalidade === 'PRAZO' && (parcelas > 1 || acrescimo > 0)) ? 'block' : 'none';
          summaryElem.textContent = txtParcela;
        }
      } else if (selectedPayment === 'PIX') {
        document.getElementById('parcelaValuePixText').textContent = txtParcela;
        if (summaryElem) {
          summaryElem.style.display = (pixModalidade === 'PRAZO' && (parcelas > 1 || acrescimo > 0)) ? 'block' : 'none';
          summaryElem.textContent = txtParcela;
        }
      } else if (selectedPayment === 'CREDITO_LOJA') {
        if (document.getElementById('valorParcelaCredLoja')) {
          document.getElementById('valorParcelaCredLoja').value = `R$ ${valorParcela.toFixed(2).replace('.', ',')} / parcela`;
        }
        const aviso = document.getElementById('credLojaAvisoCliente');
        if (aviso) aviso.style.display = (typeof checkoutClienteId !== 'undefined' && checkoutClienteId) ? 'none' : 'block';
        if (summaryElem) {
          summaryElem.style.display = (parcelas > 1 || acrescimo > 0) ? 'block' : 'none';
          summaryElem.textContent = txtParcela;
        }
      } else if (selectedPayment === 'MULTIPLO' && acrescimo > 0) {
        if (summaryElem) {
          summaryElem.style.display = 'block';
          summaryElem.textContent = `Múltiplos pagamentos (com valor adicional de R$ ${acrescimo.toFixed(2).replace('.', ',')})`;
        }
      } else if (summaryElem) {
        summaryElem.style.display = 'none';
      }

      const reqHint = document.getElementById('checkoutClienteReqHint');
      if (reqHint) {
        const needsClientNow = isCheckoutSaleInstallmentOrCredit() && !checkoutClienteId;
        reqHint.textContent = needsClientNow
          ? '(Obrigatório nesta venda parcelada / a prazo)'
          : '(Obrigatório em Vendas Parceladas / A Prazo)';
        reqHint.style.color = needsClientNow ? '#b45309' : 'var(--text-light)';
        reqHint.style.fontWeight = needsClientNow ? '700' : '500';
      }

      if (selectedPayment === 'DINHEIRO') {
        calculateChange(totalFinal);
      }
    }

    function calculateChange(totalRef = null) {
      const total = totalRef !== null ? totalRef : getCheckoutEffectiveTotals().baseLiquido;
      const recebido = parseFloat(document.getElementById('inputValorRecebido').value) || 0;
      const trocoDisplay = document.getElementById('trocoDisplay');

      if (recebido >= total && total > 0) {
        const troco = recebido - total;
        trocoDisplay.textContent = `Troco a Devolver: R$ ${troco.toFixed(2).replace('.', ',')}`;
        trocoDisplay.style.display = 'block';
      } else {
        trocoDisplay.style.display = 'none';
      }
    }

    function updateInstallmentDisplay() {
      updateCheckoutCalculations();
    }

    let saleSubmitting = false;
    let checkoutRequestKey = null;
    async function submitSale() {
      if (saleSubmitting) return;
      saleSubmitting = true;
      const confirmButton = document.querySelector('#checkoutModal .btn-modal-confirm');
      if (confirmButton) confirmButton.disabled = true;
      try {
      hideAlert('checkoutAlert');

      // Se o usuário digitou uma busca de cliente mas não clicou explicitamente na lista antes de confirmar
      if (!checkoutClienteId) {
        const searchInput = document.getElementById('checkoutClienteSearch');
        const q = searchInput ? searchInput.value.trim() : '';
        if (q.length > 0) {
          try {
            const token = authToken || localStorage.getItem('pdv_token');
            let matchedClients = [];
            if (window.api && typeof window.api.searchClientes === 'function') {
              const sRes = await window.api.searchClientes(q, token);
              if (sRes && sRes.sucesso) matchedClients = sRes.clientes || [];
            } else if (window.api && typeof window.api.getClientes === 'function') {
              const sRes = await window.api.getClientes({ busca: q, ativo: 1 }, token);
              if (sRes && sRes.sucesso) matchedClients = sRes.clientes || [];
            }
            if (typeof mergeAccentFilteredClientes === 'function') {
              matchedClients = await mergeAccentFilteredClientes(matchedClients, q, token);
            }
            if (matchedClients.length > 0) {
              selectCheckoutCliente(matchedClients[0]);
            }
          } catch (e) {
            console.error('Falha ao auto-selecionar cliente buscado:', e);
          }
        }
      }

      const { subtotal, totalDesc, manualDescCents, baseLiquido } = getCheckoutEffectiveTotals();
      const prazoInfo = getCartPrazoInfo();

      let parcelas = 1;
      let acrescimo = 0;
      let acrescimoCartao = 0;
      let acrescimoLoja = 0;
      let pagamentos = [];

      if (selectedPayment === 'CARTAO_CREDITO') {
        if (creditoModalidade === 'PRAZO') {
          parcelas = parseInt(document.getElementById('selectParcelas').value, 10) || 1;
          acrescimoCartao = Math.max(0, parseFloat(document.getElementById('inputAcrescimoCredito').value) || 0);
          acrescimo = acrescimoCartao;
        } else {
          parcelas = 1;
          acrescimoCartao = 0;
          acrescimo = 0;
        }
        pagamentos.push({ forma_pagamento: 'CARTAO_CREDITO', valor: baseLiquido + acrescimo, parcelas });
      } else if (selectedPayment === 'PIX') {
        if (pixModalidade === 'PRAZO') {
          parcelas = parseInt(document.getElementById('selectParcelasPix').value, 10) || 1;
          acrescimoLoja = Math.max(0, parseFloat(document.getElementById('inputAcrescimoPix').value) || 0);
          acrescimo = acrescimoLoja;
        } else {
          parcelas = 1;
          acrescimoLoja = 0;
          acrescimo = 0;
        }
        pagamentos.push({ forma_pagamento: 'PIX', valor: baseLiquido + acrescimo, parcelas });
      } else if (selectedPayment === 'DINHEIRO') {
        parcelas = 1;
        acrescimoLoja = 0;
        acrescimo = 0;
        pagamentos.push({ forma_pagamento: 'DINHEIRO', valor: baseLiquido });
      } else if (selectedPayment === 'CARTAO_DEBITO') {
        parcelas = 1;
        acrescimoCartao = 0;
        acrescimo = 0;
        pagamentos.push({ forma_pagamento: 'CARTAO_DEBITO', valor: baseLiquido });
      } else if (selectedPayment === 'CREDITO_LOJA') {
        parcelas = parseInt(document.getElementById('selectParcelasCredLoja')?.value || '1', 10) || 1;
        acrescimoLoja = Math.max(0, parseFloat(document.getElementById('inputAcrescimoCredLoja')?.value) || 0);
        acrescimo = acrescimoLoja;
        pagamentos.push({ forma_pagamento: 'CREDITO_LOJA', valor: baseLiquido + acrescimo, parcelas });
      } else if (selectedPayment === 'MULTIPLO') {
        const mc = Math.max(0, parseFloat(document.getElementById('inputAcrescimoMultiploCartao')?.value) || 0);
        const ml = Math.max(0, parseFloat(document.getElementById('inputAcrescimoMultiploLoja')?.value) || 0);
        const legacy = Math.max(0, parseFloat(document.getElementById('inputAcrescimoMultiplo')?.value) || 0);
        acrescimoCartao = mc;
        acrescimoLoja = ml + legacy;
        acrescimo = mc + ml + legacy;
        const totalComAcrescimo = baseLiquido + acrescimo;
        const d = parseFloat(document.getElementById('multiploDinheiro')?.value) || 0;
        const p = parseFloat(document.getElementById('multiploPix')?.value) || 0;
        const db = parseFloat(document.getElementById('multiploDebito')?.value) || 0;
        const cr = parseFloat(document.getElementById('multiploCredito')?.value) || 0;
        const somado = d + p + db + cr;
        if (Math.round(somado * 100) !== Math.round(totalComAcrescimo * 100)) {
          showAlert('checkoutAlert', `A soma dos pagamentos (R$ ${somado.toFixed(2).replace('.', ',')}) não corresponde ao total da venda (R$ ${totalComAcrescimo.toFixed(2).replace('.', ',')}).`);
          return;
        }
        if (d > 0) pagamentos.push({ forma_pagamento: 'DINHEIRO', valor: d });
        if (p > 0) {
          const pixParcelas = parseInt(document.getElementById('multiploPixParcelas').value, 10) || 1;
          pagamentos.push({ forma_pagamento: 'PIX', valor: p, parcelas: pixParcelas });
          if (pixParcelas > parcelas) parcelas = pixParcelas;
        }
        if (db > 0) pagamentos.push({ forma_pagamento: 'CARTAO_DEBITO', valor: db });
        if (cr > 0) {
          const credParcelas = parseInt(document.getElementById('multiploCreditoParcelas').value, 10) || 1;
          pagamentos.push({ forma_pagamento: 'CARTAO_CREDITO', valor: cr, parcelas: credParcelas });
          if (credParcelas > parcelas) parcelas = credParcelas;
        }
      }

      const isAPrazo = selectedPayment === 'CREDITO_LOJA' || (selectedPayment === 'PIX' && pixModalidade === 'PRAZO') || pagamentos.some(p => p.forma_pagamento === 'CREDITO_LOJA' || (p.forma_pagamento === 'PIX' && p.parcelas > 1));
      const requiresCliente =
        isAPrazo
        || (selectedPayment === 'CARTAO_CREDITO' && (creditoModalidade === 'PRAZO' || parcelas > 1))
        || parcelas > 1
        || pagamentos.some(p => (Number(p.parcelas) || 1) > 1);
      if (requiresCliente && !checkoutClienteId) {
        const clientInput = document.getElementById('checkoutClienteSearch');
        if (clientInput) {
          setFieldInvalid(clientInput, 'Selecione um cliente no topo do modal para vendas parceladas ou a prazo.');
          clientInput.focus();
        }
        showAlert('checkoutAlert', 'Vendas parceladas ou a prazo exigem um cliente vinculado.');
        return;
      }

      const isCartaoPrazo = selectedPayment === 'CARTAO_CREDITO' && creditoModalidade === 'PRAZO';
      const isPixPrazo = selectedPayment === 'PIX' && pixModalidade === 'PRAZO';
      const isCredLojaPrazo = selectedPayment === 'CREDITO_LOJA';
      const isMultiploPrazo = selectedPayment === 'MULTIPLO' && (parcelas > 1 || acrescimo > 0);
      const isPrazoActive = isCartaoPrazo || isPixPrazo || isCredLojaPrazo || isMultiploPrazo;
      const shouldUsePrazoPrice = isPrazoActive && prazoInfo.hasPrazoItems;

      const itemEntries = posCart.map(i => {
        const { descontoUnit } = calculateItemPromoDiscount(i);
        const unitCents = Math.round(((Number(i.preco_venda ?? i.preco ?? i.preco_unitario ?? 0)) + Number.EPSILON) * 100);
        const grossCents = unitCents * i.quantidade;
        const promoCents = Math.min(grossCents, Math.round(((descontoUnit || 0) + Number.EPSILON) * 100) * i.quantidade);
        return {
          item: i,
          grossCents,
          promoCents,
          roomCents: Math.max(0, grossCents - promoCents),
          extraDiscountCents: 0
        };
      });

      if (manualDescCents > 0) {
        const totalRoomCents = itemEntries.reduce((s, e) => s + e.roomCents, 0);
        const remainingExtra = Math.min(manualDescCents, totalRoomCents);
        const eligible = itemEntries.filter(e => e.roomCents > 0);
        if (eligible.length > 0 && remainingExtra > 0) {
          let distributed = 0;
          eligible.forEach((entry, idx) => {
            if (idx === eligible.length - 1) {
              entry.extraDiscountCents = Math.min(entry.roomCents, remainingExtra - distributed);
            } else {
              const share = Math.min(entry.roomCents, Math.floor((remainingExtra * entry.roomCents) / totalRoomCents));
              entry.extraDiscountCents = share;
              distributed += share;
            }
          });
          let leftover = remainingExtra - eligible.reduce((s, e) => s + e.extraDiscountCents, 0);
          for (const entry of eligible) {
            if (leftover <= 0) break;
            const avail = entry.roomCents - entry.extraDiscountCents;
            if (avail > 0) {
              const add = Math.min(avail, leftover);
              entry.extraDiscountCents += add;
              leftover -= add;
            }
          }
        }
      }

      const total = Math.max(0, Math.round((baseLiquido + acrescimo) * 100) / 100);
      checkoutRequestKey ||= window.crypto.randomUUID();
      const payload = {
        idempotency_key: checkoutRequestKey,
        a_prazo: isPixPrazo || isCredLojaPrazo,
        usar_preco_prazo: shouldUsePrazoPrice,
        itens: itemEntries.map(({ item: i, promoCents, extraDiscountCents }) => ({
          produto_id: i.produto_id,
          quantidade: i.quantidade,
          desconto: (promoCents + extraDiscountCents) / 100,
          usar_preco_prazo: shouldUsePrazoPrice
        })),
        forma_pagamento: selectedPayment,
        parcelas: parcelas,
        acrescimo: acrescimo,
        total_acrescimo: acrescimo,
        acrescimo_cartao: acrescimoCartao,
        acrescimo_loja: acrescimoLoja,
        pagamentos: pagamentos,
        cliente_id: checkoutClienteId || null
      };

      if (selectedPayment === 'DINHEIRO') {
        const inputRecebido = document.getElementById('inputValorRecebido');
        const recebido = parseFloat(inputRecebido.value);
        if (isNaN(recebido) || recebido < total) {
          setFieldInvalid(inputRecebido, `Informe um valor recebido maior ou igual ao total de R$ ${total.toFixed(2).replace('.', ',')}.`);
          inputRecebido.focus();
          return;
        } else {
          setFieldValid(inputRecebido);
        }
        payload.valor_pago = recebido;
      }

      try {
        const res = await apiRequest('/api/vendas', {
          method: 'POST',
          body: payload
        });

        closeModal('checkoutModal');
        const v = res.venda;
        document.getElementById('receiptSaleIdText').textContent = `Comprovante da Venda #${v.venda_id} • Emitido com Sucesso`;

        let descPagamento = v.forma_pagamento;
        if (v.forma_pagamento === 'PIX') descPagamento = v.parcelas > 1 ? `PIX A Prazo (${v.parcelas}x)` : 'PIX À Vista';
        else if (v.forma_pagamento === 'CARTAO_CREDITO') descPagamento = v.parcelas > 1 ? `Cartão Crédito (${v.parcelas}x)` : 'Cartão Crédito (À Vista)';
        else if (v.forma_pagamento === 'MULTIPLO') descPagamento = 'Múltiplos Meios de Pagamento';

        let acrescimoHtml = '';
        if (v.acrescimo_loja > 0) {
          acrescimoHtml += `<div><strong>Acréscimo Loja / Crediário:</strong> <span style="color: #059669; font-weight: 700;">+ R$ ${parseFloat(v.acrescimo_loja).toFixed(2).replace('.', ',')}</span></div>`;
        }
        if (v.acrescimo_cartao > 0) {
          acrescimoHtml += `<div><strong>Taxa da Maquininha (Repassada):</strong> <span style="color: #64748b; font-weight: 700;">+ R$ ${parseFloat(v.acrescimo_cartao).toFixed(2).replace('.', ',')}</span></div>`;
        } else if (v.total_acrescimo > 0 && !v.acrescimo_loja && !v.acrescimo_cartao) {
          acrescimoHtml += `<div><strong>Acréscimo a Prazo:</strong> <span style="color: #0284c7; font-weight: 700;">+ R$ ${parseFloat(v.total_acrescimo).toFixed(2).replace('.', ',')}</span></div>`;
        }

        let totalHtml = `<div><strong>Total Líquido Pago:</strong> <span style="color: #059669; font-weight: 800;">R$ ${v.total_liquido.toFixed(2).replace('.', ',')}</span></div>`;
        if (v.acrescimo_cartao > 0) {
          const liqLoja = v.liquido_loja !== undefined ? v.liquido_loja : (v.total_bruto - v.total_desconto + (v.acrescimo_loja || 0));
          totalHtml = `
            <div><strong>Total Pago pelo Cliente:</strong> <span style="color: #0f172a; font-weight: 800;">R$ ${v.total_liquido.toFixed(2).replace('.', ',')}</span></div>
            <div style="font-size: 13px; color: #065f46; margin-top: 2px;"><strong>Receita Líquida da Loja:</strong> <span style="color: #059669; font-weight: 800;">R$ ${parseFloat(liqLoja).toFixed(2).replace('.', ',')}</span> (sem taxa maquininha)</div>
          `;
        }

        let receiptHtml = `
          <div><strong>Total dos Itens:</strong> R$ ${v.total_bruto.toFixed(2).replace('.', ',')}</div>
          ${v.total_desconto > 0 ? `<div><strong>Descontos Promocionais:</strong> <span style="color: #d97706; font-weight: 700;">- R$ ${v.total_desconto.toFixed(2).replace('.', ',')}</span></div>` : ''}
          ${acrescimoHtml}
          ${totalHtml}
          <div><strong>Forma de Pagamento:</strong> ${descPagamento}</div>
        `;

        if (v.forma_pagamento === 'MULTIPLO') {
          pagamentos.forEach(pg => {
            receiptHtml += `<div style="font-size: 12px; color: var(--text-muted);">• ${pg.forma_pagamento}: R$ ${pg.valor.toFixed(2).replace('.', ',')} ${pg.parcelas > 1 ? '(' + pg.parcelas + 'x)' : ''}</div>`;
          });
        }
        if (v.forma_pagamento === 'DINHEIRO' && v.troco > 0) {
          receiptHtml += `<div><strong>Troco Devolvido:</strong> R$ ${v.troco.toFixed(2).replace('.', ',')}</div>`;
        }
        receiptHtml += `<hr style="margin: 10px 0; border: none; border-top: 1px dashed var(--border-color);">`;
        if (isAPrazo) receiptHtml += `<div style="font-size: 13px; font-weight: bold; color: #92400e; margin-bottom: 6px;">${AppIcons.check} Venda lançada no Crediário do cliente.</div>`;
        receiptHtml += `<div style="font-size: 13px; color: var(--text-muted);">Estoque baixado automaticamente com transação atômica SQLite ACID.</div>`;

        document.getElementById('receiptDetailsBox').innerHTML = receiptHtml;
        document.getElementById('saleReceiptModal').classList.remove('hidden');

        clearCheckoutCliente();
        posCart = [];
        checkoutRequestKey = null;
        renderPosCart();
        if (typeof searchProductsForPos === 'function') {
          searchProductsForPos({ immediate: true });
        }
        loadProductsList();
        if (typeof loadReports === 'function') loadReports(currentReportPeriod, currentReportPage).catch(() => { });
        if (typeof loadClientsList === 'function') loadClientsList().catch(() => { });
        if (typeof loadDashboardMetrics === 'function') loadDashboardMetrics(true).catch(() => { });
      } catch (err) {
        showAlert('checkoutAlert', err.message);
      }
      } finally {
        saleSubmitting = false;
        if (confirmButton) confirmButton.disabled = false;
      }
    }

    function startNewSale() {
      closeModal('saleReceiptModal');
      document.getElementById('posProductSearch').focus();
    }


    // ==========================================
    // CHECKOUT — múltiplos pagamentos e crediário
    // ==========================================
    let checkoutClienteId = null;
    let checkoutClienteTimer = null;


    async function searchClienteForCheckout() {
      clearTimeout(checkoutClienteTimer);
      if (checkoutClienteId) return; // já selecionado
      const searchInput = document.getElementById('checkoutClienteSearch');
      const q = searchInput ? searchInput.value.trim() : '';
      const resultsBox = document.getElementById('checkoutClienteResults');
      const btnClear = document.getElementById('btnClearClienteSearch');

      if (btnClear) {
        btnClear.style.display = q.length > 0 ? 'inline-flex' : 'none';
      }

      if (!q || q.length < 1) {
        if (resultsBox) {
          resultsBox.style.display = 'none';
          resultsBox.innerHTML = '';
        }
        return;
      }

      checkoutClienteTimer = setTimeout(async () => {
        try {
          const token = authToken || localStorage.getItem('pdv_token');
          let clientes = [];
          if (window.api && typeof window.api.searchClientes === 'function') {
            const res = await window.api.searchClientes(q, token);
            if (res && res.sucesso) {
              clientes = res.clientes || [];
            }
          } else if (window.api && typeof window.api.getClientes === 'function') {
            const res = await window.api.getClientes({ busca: q, ativo: 1 }, token);
            if (res && res.sucesso) {
              clientes = res.clientes || [];
            }
          }
          if (typeof mergeAccentFilteredClientes === 'function') {
            clientes = await mergeAccentFilteredClientes(clientes, q, token);
          }

          if (!resultsBox) return;

          if (clientes.length === 0) {
            resultsBox.innerHTML = '<div style="padding: 14px; text-align: center; color: var(--text-muted); font-size: 13px;">Nenhum cliente encontrado.</div>';
            resultsBox.style.display = 'block';
            return;
          }

          resultsBox.innerHTML = '';
          clientes.forEach(c => {
            const div = document.createElement('div');
            div.className = 'pos-result-item';
            div.style.display = 'flex';
            div.style.alignItems = 'center';
            div.style.justifyContent = 'space-between';
            div.style.gap = '12px';
            div.style.padding = '10px 14px';
            div.style.cursor = 'pointer';
            div.onclick = () => selectCheckoutCliente(c);

            const saldo = parseFloat(c.saldo_devedor) || 0;
            const saldoBadge = saldo > 0
              ? `<span style="font-size: 11px; font-weight: 700; color: var(--danger-red); background: var(--danger-red-light); border: 1px solid var(--danger-red-border); padding: 2px 8px; border-radius: var(--radius-pill); white-space: nowrap; font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums;">${AppIcons.alert} Débito: R$ ${saldo.toFixed(2).replace('.', ',')}</span>`
              : `<span style="font-size: 11px; font-weight: 700; color: var(--action-green); background: var(--action-green-light); border: 1px solid var(--action-green-border); padding: 2px 8px; border-radius: var(--radius-pill); white-space: nowrap;">${AppIcons.check} Em dia</span>`;

            const cpfFormatted = formatCpfDisplay(c.cpf);
            const telFormatted = formatTelefoneDisplay(c.telefone);
            const infoParts = [];
            if (cpfFormatted) infoParts.push(`CPF: ${cpfFormatted}`);
            if (telFormatted) infoParts.push(`Tel: ${telFormatted}`);
            if (infoParts.length === 0) infoParts.push(`ID: #${c.id}`);

            div.innerHTML = `
              <div style="display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1;">
                <div style="width: 34px; height: 34px; border-radius: 8px; background: var(--primary-rose-light); color: var(--primary-rose-text); display: flex; align-items: center; justify-content: center; font-size: 16px; font-weight: 700; flex-shrink: 0;">${AppIcons.user}</div>
                <div style="min-width: 0; flex: 1;">
                  <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                    <strong style="font-size: 13.5px; color: var(--text-main);">${escapeClienteHtml(c.nome)}</strong>
                    ${c.apelido ? `<span style="font-size: 11px; background: var(--bg-hover); color: var(--text-muted); padding: 1px 6px; border-radius: 4px; font-weight: 600;">@${escapeClienteHtml(c.apelido)}</span>` : ''}
                  </div>
                  <div style="font-size: 12px; color: var(--text-muted); margin-top: 1px;">
                    ${escapeClienteHtml(infoParts.join(' • '))}
                  </div>
                </div>
              </div>
              <div style="flex-shrink: 0;">
                ${saldoBadge}
              </div>
            `;
            resultsBox.appendChild(div);
          });

          resultsBox.style.display = 'block';
        } catch (err) {
          console.error('Erro na pesquisa de clientes:', err);
        }
      }, 200);
    }

    function handleCheckoutClienteKeydown(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        const resultsBox = document.getElementById('checkoutClienteResults');
        const firstItem = resultsBox ? resultsBox.querySelector('.pos-result-item') : null;
        if (firstItem) {
          firstItem.click();
        }
      }
    }

    function selectCheckoutCliente(c) {
      checkoutClienteId = c.id;
      const searchInput = document.getElementById('checkoutClienteSearch');
      if (searchInput) {
        searchInput.value = '';
        if (typeof setFieldValid === 'function') {
          setFieldValid(searchInput);
        }
      }
      hideAlert('checkoutAlert');
      const btnClear = document.getElementById('btnClearClienteSearch');
      if (btnClear) btnClear.style.display = 'none';
      const resultsBox = document.getElementById('checkoutClienteResults');
      if (resultsBox) {
        resultsBox.style.display = 'none';
        resultsBox.innerHTML = '';
      }

      const nomeEl = document.getElementById('checkoutClienteNome');
      if (nomeEl) nomeEl.textContent = c.nome;

      const tagEl = document.getElementById('checkoutClienteTag');
      if (tagEl) {
        if (c.apelido) {
          tagEl.textContent = `@${c.apelido}`;
          tagEl.style.display = 'inline-block';
        } else {
          tagEl.textContent = `#${c.id}`;
          tagEl.style.display = 'inline-block';
        }
      }

      const infoEl = document.getElementById('checkoutClienteInfo');
      if (infoEl) {
        const parts = [];
        const cpfFormatted = formatCpfDisplay(c.cpf);
        const telFormatted = formatTelefoneDisplay(c.telefone);
        if (cpfFormatted) parts.push(`CPF: ${cpfFormatted}`);
        if (telFormatted) parts.push(`Tel: ${telFormatted}`);
        infoEl.textContent = parts.join(' • ') || 'Sem outros dados cadastrados';
      }

      const saldo = parseFloat(c.saldo_devedor) || 0;
      const saldoEl = document.getElementById('checkoutClienteSaldo');
      if (saldoEl) {
        if (saldo > 0) {
          saldoEl.innerHTML = `<span style="font-size: 11px; font-weight: 700; color: var(--danger-red); background: var(--danger-red-light); border: 1px solid var(--danger-red-border); padding: 2px 8px; border-radius: var(--radius-pill); white-space: nowrap; font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums;">${AppIcons.alert} Débito: R$ ${saldo.toFixed(2).replace('.', ',')}</span>`;
        } else {
          saldoEl.innerHTML = `<span style="font-size: 11px; font-weight: 700; color: var(--action-green); background: var(--action-green-light); border: 1px solid var(--action-green-border); padding: 2px 8px; border-radius: var(--radius-pill); white-space: nowrap;">${AppIcons.check} Em dia</span>`;
        }
      }

      const selCard = document.getElementById('checkoutClienteSelecionado');
      if (selCard) selCard.classList.remove('hidden');

      const aviso = document.getElementById('credLojaAvisoCliente');
      if (aviso) aviso.style.display = 'none';

      updateCheckoutCalculations();
    }

    function clearCheckoutCliente() {
      checkoutClienteId = null;
      const searchInput = document.getElementById('checkoutClienteSearch');
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      const btnClear = document.getElementById('btnClearClienteSearch');
      if (btnClear) btnClear.style.display = 'none';
      const resultsBox = document.getElementById('checkoutClienteResults');
      if (resultsBox) {
        resultsBox.style.display = 'none';
        resultsBox.innerHTML = '';
      }
      const selCard = document.getElementById('checkoutClienteSelecionado');
      if (selCard) selCard.classList.add('hidden');

      const aviso = document.getElementById('credLojaAvisoCliente');
      if (aviso) aviso.style.display = 'block';

      updateCheckoutCalculations();
    }

    function clearCheckoutClienteInput() {
      const input = document.getElementById('checkoutClienteSearch');
      if (input) {
        input.value = '';
        input.focus();
      }
      const btnClear = document.getElementById('btnClearClienteSearch');
      if (btnClear) btnClear.style.display = 'none';
      const resultsBox = document.getElementById('checkoutClienteResults');
      if (resultsBox) {
        resultsBox.style.display = 'none';
        resultsBox.innerHTML = '';
      }
    }

    // Fechar dropdowns de pesquisa ao clicar fora
    document.addEventListener('click', (e) => {
      const clientWrapper = document.getElementById('checkoutClienteSearchWrapper');
      const clientResults = document.getElementById('checkoutClienteResults');
      if (clientResults && clientResults.style.display !== 'none') {
        if (clientWrapper && !clientWrapper.contains(e.target)) {
          clientResults.style.display = 'none';
        }
      }



      const promoWrapper = document.getElementById('promoProductSearchWrapper');
      const promoResults = document.getElementById('promoSearchResults');
      if (promoResults && promoResults.style.display !== 'none') {
        if (promoWrapper && !promoWrapper.contains(e.target) && !promoResults.contains(e.target)) {
          promoResults.style.display = 'none';
        }
      }
    });

    function updateMultiploCalculations() {
      const prazoInfo = typeof getCartPrazoInfo === 'function' ? getCartPrazoInfo() : { hasPrazoItems: false, totalAcrescimoPrazo: 0, sugestaoParcelas: 1 };
      if (usarPrecoPrazoCheckout && prazoInfo.hasPrazoItems && prazoInfo.totalAcrescimoPrazo > 0) {
        distributeMultiploPrazoSurcharge(prazoInfo.totalAcrescimoPrazo, prazoInfo.sugestaoParcelas);
      }
      const mc = Math.max(0, parseFloat(document.getElementById('inputAcrescimoMultiploCartao')?.value) || 0);
      const ml = Math.max(0, parseFloat(document.getElementById('inputAcrescimoMultiploLoja')?.value) || 0);
      const legacy = Math.max(0, parseFloat(document.getElementById('inputAcrescimoMultiplo')?.value) || 0);
      const acrescimo = mc + ml + legacy;
      const { baseLiquido } = getCheckoutEffectiveTotals();
      const total = baseLiquido + acrescimo;
      const d = parseFloat(document.getElementById('multiploDinheiro')?.value) || 0;
      const p = parseFloat(document.getElementById('multiploPix')?.value) || 0;
      const db = parseFloat(document.getElementById('multiploDebito')?.value) || 0;
      const cr = parseFloat(document.getElementById('multiploCredito')?.value) || 0;
      const somado = d + p + db + cr;
      const restante = total - somado;
      const el = document.getElementById('multiploRestante');
      if (el) {
        if (Math.abs(restante) < 0.01) {
          el.innerHTML = `${AppIcons.check} Total distribuído corretamente: R$ ${total.toFixed(2).replace('.', ',')}`;
          el.style.color = '#059669';
        } else if (restante > 0) {
          el.textContent = `Faltam distribuir: R$ ${restante.toFixed(2).replace('.', ',')} (Total: R$ ${total.toFixed(2).replace('.', ',')})`;
          el.style.color = '#dc2626';
        } else {
          el.textContent = `Excede o total em: R$ ${Math.abs(restante).toFixed(2).replace('.', ',')} (Total: R$ ${total.toFixed(2).replace('.', ',')})`;
          el.style.color = '#dc2626';
        }
      }
      if (typeof updateCheckoutCalculations === 'function') {
        updateCheckoutCalculations();
      }
    }
