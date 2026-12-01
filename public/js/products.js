    // ==========================================
    // PRODUTOS & ESTOQUE (ACID + WEBP)
    // ==========================================
    function filterProductsDebounced() {
      clearTimeout(searchDebounceTimeout);
      searchDebounceTimeout = setTimeout(loadProductsList, 300);
    }

    async function loadProductsList() {
      const busca = document.getElementById('searchProductInput').value.trim();
      const categoria_id = document.getElementById('filterCategorySelect').value;
      const status = document.getElementById('filterStatusSelect')?.value;
      const validade = document.getElementById('filterValidadeSelect')?.value;

      let url = '/api/produtos?limit=50';
      if (busca) url += `&busca=${encodeURIComponent(busca)}`;
      if (categoria_id) url += `&categoria_id=${encodeURIComponent(categoria_id)}`;
      if (status !== undefined && status !== null && status !== '') {
        url += `&ativo=${encodeURIComponent(status)}`;
      }
      if (validade) {
        url += `&validade=${encodeURIComponent(validade)}`;
      }

      try {
        const res = await apiRequest(url);
        const produtos = res.produtos || [];
        const statProdEl = document.getElementById('statTotalProducts');
        if (statProdEl) statProdEl.textContent = res.paginacao?.total || produtos.length;

        // Atualiza Banner de Alerta de Validade (3 Meses / Vencidos)
        const alertBanner = document.getElementById('stockValidityAlertBanner');
        const alertTitle = document.getElementById('stockValidityAlertTitle');
        const alertText = document.getElementById('stockValidityAlertText');
        const alertBtn = document.getElementById('btnFilterValidityAlertQuick');
        if (alertBanner) {
          const av = res.alertas_validade;
          const qtdVencidos = av ? Number(av.vencidos_count || 0) : 0;
          const qtdVencendo3m = av ? Number(av.vencendo_3_meses_count || 0) : 0;
          const totalEmAlerta = qtdVencidos + qtdVencendo3m;

          if (totalEmAlerta > 0) {
            alertBanner.classList.remove('hidden');
            if (qtdVencidos > 0) {
              alertBanner.style.background = 'var(--danger-red-light)';
              alertBanner.style.borderColor = 'var(--danger-red-border)';
              const iconBox = document.getElementById('stockValidityAlertIconBox');
              if (iconBox) {
                iconBox.style.background = 'rgba(199, 84, 96, 0.16)';
                iconBox.style.color = 'var(--danger-red)';
              }
            } else {
              alertBanner.style.background = 'var(--accent-yellow-light)';
              alertBanner.style.borderColor = 'var(--accent-yellow-border)';
              const iconBox = document.getElementById('stockValidityAlertIconBox');
              if (iconBox) {
                iconBox.style.background = 'rgba(196, 127, 42, 0.16)';
                iconBox.style.color = 'var(--accent-yellow)';
              }
            }

            if (alertTitle) {
              alertTitle.textContent = qtdVencidos > 0
                ? 'Atenção: Produtos Vencidos ou Vencendo em até 3 Meses'
                : 'Alerta Preventivo: Produtos Vencendo em até 3 Meses';
            }
            if (alertText) {
              const partes = [];
              if (qtdVencidos > 0) partes.push(`<strong>${qtdVencidos} produto(s) vencido(s)</strong>`);
              if (qtdVencendo3m > 0) partes.push(`<strong>${qtdVencendo3m} produto(s) vencendo nos próximos 3 meses</strong>`);
              alertText.innerHTML = `Foram identificados ${partes.join(' e ')} no catálogo ativo.`;
            }
            if (alertBtn) {
              alertBtn.innerHTML = validade === 'ALERTA_3M'
                ? '<span>Mostrar Todos os Produtos</span>'
                : '<span>Filtrar Itens em Alerta</span>';
            }
          } else {
            alertBanner.classList.add('hidden');
          }
        }

        // Renderiza painel de métricas de custo exclusivo para ADMIN
        const isAdmin = currentUser && currentUser.cargo === 'ADMIN';
        const stockMetricsRow = document.getElementById('stockMetricsRow');
        if (isAdmin && res.metricas_estoque) {
          const m = res.metricas_estoque;
          document.getElementById('kpiStockTotalCusto').textContent = `R$ ${m.custo_total_estoque.toFixed(2).replace('.', ',')}`;
          document.getElementById('kpiStockTotalVenda').textContent = `R$ ${m.valor_venda_estoque.toFixed(2).replace('.', ',')}`;
          document.getElementById('kpiStockLucroProjetado').textContent = `R$ ${m.lucro_projetado.toFixed(2).replace('.', ',')}`;
          document.getElementById('kpiStockMargemSubtext').textContent = `Margem média projetada: ${m.margem_projetada_pct}%`;
          document.getElementById('kpiStockItensComCusto').textContent = `${m.itens_com_custo} / ${m.total_itens}`;
          if (stockMetricsRow) stockMetricsRow.classList.remove('hidden');
        } else if (stockMetricsRow) {
          stockMetricsRow.classList.add('hidden');
        }

        renderProductsTable(produtos);
      } catch (err) {
        console.error('Erro ao listar produtos:', err.message);
      }
    }

    let lastLoadedProductsList = null;

    function refreshProductsTableWithPromos() {
      if (Array.isArray(lastLoadedProductsList)) {
        renderProductsTable(lastLoadedProductsList);
      }
    }

    function renderProductsTable(produtos) {
      lastLoadedProductsList = Array.isArray(produtos) ? produtos : [];
      const tbody = document.getElementById('productsTableBody');
      const thead = document.getElementById('productsTableHead');
      tbody.innerHTML = '';

      const isAdmin = currentUser && currentUser.cargo === 'ADMIN';

      if (thead) {
        if (isAdmin) {
          thead.innerHTML = `
            <tr>
              <th style="width: 60px;">Foto</th>
              <th>Cód.</th>
              <th>Produto</th>
              <th>Categoria</th>
              <th style="text-align: center;">Estoque</th>
              <th style="width: 145px; text-align: center;">Validade</th>
              <th style="width: 120px; text-align: center;">Status</th>
              <th style="text-align: right;">Preço Custo</th>
              <th style="text-align: right;">Preço Venda</th>
              <th style="text-align: right;">Margem Est.</th>
              <th style="text-align: center;">Ações</th>
            </tr>
          `;
        } else {
          thead.innerHTML = `
            <tr>
              <th style="width: 60px;">Foto</th>
              <th>Cód.</th>
              <th>Produto</th>
              <th>Categoria</th>
              <th style="text-align: center;">Estoque</th>
              <th style="width: 145px; text-align: center;">Validade</th>
              <th style="width: 120px; text-align: center;">Status</th>
              <th style="text-align: right;">Preço de Venda</th>
              <th style="text-align: center;">Ações</th>
            </tr>
          `;
        }
      }

      const colSpan = isAdmin ? 11 : 9;
      if (produtos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${colSpan}" style="text-align: center; color: var(--text-muted); padding: 36px;">Nenhum produto cadastrado ou encontrado na busca.</td></tr>`;
        return;
      }

      produtos.forEach(p => {
        const tr = document.createElement('tr');
        const isAtivo = (p.ativo === 1 || p.ativo === '1' || p.ativo === true);
        const statusBadge = isAtivo
          ? `<span style="display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: var(--radius-pill); font-size: 11.5px; font-weight: 700; background: var(--action-green-light); color: var(--action-green); border: 1px solid var(--action-green-border);"><span style="width: 7px; height: 7px; border-radius: 50%; background: var(--action-green);"></span> Ativo</span>`
          : `<span style="display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: var(--radius-pill); font-size: 11.5px; font-weight: 700; background: var(--danger-red-light); color: var(--danger-red); border: 1px solid var(--danger-red-border);"><span style="width: 7px; height: 7px; border-radius: 50%; background: var(--danger-red);"></span> Inativo</span>`;

        if (!isAtivo) {
          tr.style.opacity = '0.82';
          tr.style.background = 'rgba(199, 84, 96, 0.06)';
        }

        const imgThumb = p.imagem_path
          ? `<img src="${escapeHtml(resolveImgSrc(p.imagem_path))}" class="product-img-thumb" alt="${escapeHtml(p.nome)}">`
          : `<div class="product-img-thumb">${AppIcons.package}</div>`;

        const stockBadge = p.quantidade_estoque <= 5
          ? `<span class="badge-stock badge-stock-low" aria-label="Estoque baixo: ${p.quantidade_estoque} unidades">${AppIcons.exclamation} ${p.quantidade_estoque}</span>`
          : `<span class="badge-stock badge-stock-ok" aria-label="${p.quantidade_estoque} unidades">${p.quantidade_estoque}</span>`;

        const validadeBadge = formatProductValidityBadge(p);

        const promoInfo = typeof calculateItemPromoDiscount === 'function'
          ? calculateItemPromoDiscount(p)
          : { descontoUnit: 0, promoNome: null };
        const hasPromo = promoInfo && promoInfo.descontoUnit > 0;
        const vendaVal = parseFloat(p.preco_venda) || 0;
        const precoPromoVal = hasPromo ? Math.max(0, vendaVal - promoInfo.descontoUnit) : vendaVal;
        const promoPriceBadge = hasPromo
          ? `<div class="tabular-font" style="font-size: 11px; color: #b45309; font-weight: 700; margin-top: 2px;" title="${escapeHtml(promoInfo.promoNome || 'Promoção')}">${AppIcons.tag} Promo: R$ ${precoPromoVal.toFixed(2).replace('.', ',')}</div>`
          : '';

        let priceColumns = '';
        if (isAdmin) {
          const custo = p.preco_custo !== undefined ? parseFloat(p.preco_custo) : 0;
          const venda = vendaVal;
          let margemBadge = '';
          if (custo > 0 && venda > 0) {
            const lucro = venda - custo;
            const margemPct = ((lucro / venda) * 100).toFixed(1);
            if (lucro >= 0) {
              margemBadge = `<span class="tabular-font" style="display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; background: var(--action-green-light); color: var(--action-green); border: 1px solid var(--action-green-border);">+${margemPct}%</span>`;
            } else {
              margemBadge = `<span class="tabular-font" style="display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; background: var(--danger-red-light); color: var(--danger-red); border: 1px solid var(--danger-red-border);">${margemPct}%</span>`;
            }
          } else {
            margemBadge = `<span style="color: var(--text-muted); font-size: 12px;">--</span>`;
          }

          const custoStr = custo > 0 ? `R$ ${custo.toFixed(2).replace('.', ',')}` : `<span style="color: var(--text-muted);">Não def.</span>`;
          priceColumns = `
            <td style="text-align: right;"><strong class="tabular-font" style="color: var(--text-muted);">${custoStr}</strong></td>
            <td style="text-align: right;">
              <strong class="tabular-font" style="color: var(--action-green);${hasPromo ? ' text-decoration: line-through; opacity: 0.65; font-size: 12px;' : ''}">R$ ${venda.toFixed(2).replace('.', ',')}</strong>
              ${promoPriceBadge}
              ${formatProductPrazoBadge(p)}
            </td>
            <td style="text-align: right;">${margemBadge}</td>
          `;
        } else {
          priceColumns = `
            <td style="text-align: right;">
              <strong class="tabular-font" style="color: var(--action-green);${hasPromo ? ' text-decoration: line-through; opacity: 0.65; font-size: 12px;' : ''}">R$ ${vendaVal.toFixed(2).replace('.', ',')}</strong>
              ${promoPriceBadge}
              ${formatProductPrazoBadge(p)}
            </td>
          `;
        }

        tr.innerHTML = `
          <td>${imgThumb}</td>
          <td><code class="tabular-font" style="background: #faf6f2; color: var(--text-main); border: 1px solid var(--border-color); padding: 3px 7px; border-radius: 6px; font-weight: 700;">${escapeHtml(p.id)}</code></td>
          <td title="${escapeHtml(p.nome)}"><strong style="max-width: 260px; display: inline-block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: middle;">${escapeHtml(p.nome)}</strong></td>
          <td><span class="badge-category">${escapeHtml(p.categoria_nome || 'Geral')}</span></td>
          <td style="text-align: center;">${stockBadge}</td>
          <td style="text-align: center;">${validadeBadge}</td>
          <td style="text-align: center;">${statusBadge}</td>
          ${priceColumns}
          <td style="text-align: right;">
            <div style="display: inline-flex; gap: 6px;">
              <button class="btn-table-action" data-ui-action="openEditProductModal" data-ui-args="${escapeHtml(JSON.stringify([p.id]))}">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
              </button>
              <button class="btn-table-action" data-ui-action="openStockModal" data-ui-args="${escapeHtml(JSON.stringify([p.id,p.nome]))}">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
                <span></span>
              </button>
              <button class="btn-table-action" data-ui-action="deleteProduct" data-ui-args="${escapeHtml(JSON.stringify([p.id,p.nome]))}" style="color: var(--danger-red);">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>
              </button>
            </div>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }

    function openNewProductModal() {
      hideAlert('newProductAlert');
      document.getElementById('newProductForm').reset();
      updateProductPrazoPreview('new');
      window.newProductSelectedBase64 = null;
      document.getElementById('previewImgElem').classList.add('hidden');
      document.getElementById('previewPlaceholder').classList.remove('hidden');
      document.getElementById('newProductModal').classList.remove('hidden');
    }

    function previewSelectedImage(input) {
      if (input.files && input.files[0]) {
        const file = input.files[0];
        if (file.size > 10 * 1024 * 1024) {
          showMessageModal('Arquivo excede o limite máximo permitido de 10MB.');
          input.value = '';
          return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
          window.newProductSelectedBase64 = { base64Data: e.target.result, filename: file.name };
          const img = document.getElementById('previewImgElem');
          img.src = e.target.result;
          img.classList.remove('hidden');
          document.getElementById('previewPlaceholder').classList.add('hidden');
        };
        reader.readAsDataURL(file);
      }
    }

    document.getElementById('newProductForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert('newProductAlert');

      const id = document.getElementById('newProdId').value.trim();
      const nome = document.getElementById('newProdNome').value.trim();
      const categoria_id = document.getElementById('newProdCategoria').value;
      const quantidade_estoque = document.getElementById('newProdEstoque').value;
      const preco_custo = document.getElementById('newProdPrecoCusto').value || 0;
      const preco_venda = document.getElementById('newProdPreco').value;
      const parcelas_prazo_raw = document.getElementById('newProdParcelasPrazo')?.value?.trim() || '';
      const valor_parcela_prazo_raw = document.getElementById('newProdValorParcelaPrazo')?.value?.trim() || '';
      const parcelas_prazo = parcelas_prazo_raw ? Number(parcelas_prazo_raw) : null;
      const valor_parcela_prazo = valor_parcela_prazo_raw ? Number(valor_parcela_prazo_raw) : null;
      const data_validade = document.getElementById('newProdValidade')?.value || null;
      const ativo = document.getElementById('newProdAtivo') ? (document.getElementById('newProdAtivo').value === '1' ? 1 : 0) : 1;

      if (!id) {
        showAlert('newProductAlert', 'O código de barras do item é obrigatório.');
        return;
      }

      if ((parcelas_prazo && !valor_parcela_prazo) || (!parcelas_prazo && valor_parcela_prazo)) {
        showAlert('newProductAlert', 'Para configurar o valor a prazo, informe tanto a quantidade de parcelas quanto o valor da parcela (ou deixe ambos em branco).');
        return;
      }

      let imagem_path = null;
      let imgPayload = window.newProductSelectedBase64;

      if (!imgPayload) {
        const fileInput = document.getElementById('newProdImgInput');
        if (fileInput.files && fileInput.files[0]) {
          const file = fileInput.files[0];
          const base64Data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          imgPayload = { base64Data, filename: file.name };
        }
      }

      if (imgPayload && window.api && window.api.uploadImagem) {
        try {
          const uploadRes = await window.api.uploadImagem(imgPayload, authToken || localStorage.getItem('pdv_token'));
          if (uploadRes && uploadRes.sucesso) {
            imagem_path = uploadRes.url;
          } else {
            throw new Error(uploadRes?.erro || 'Erro ao processar imagem.');
          }
        } catch (imgErr) {
          showAlert('newProductAlert', `Falha ao salvar imagem do produto: ${imgErr.message}`);
          return;
        }
      }

      try {
        await apiRequest('/api/produtos', {
          method: 'POST',
          body: {
            id,
            nome,
            categoria_id: Number(categoria_id),
            quantidade_estoque: Number(quantidade_estoque) || 0,
            preco_custo: Number(preco_custo) || 0,
            preco_venda: Number(preco_venda),
            parcelas_prazo,
            valor_parcela_prazo,
            data_validade,
            imagem_path,
            ativo
          }
        });
        closeModal('newProductModal');
        showAlert('dashAlert', 'Produto cadastrado com sucesso!', true);
        loadProductsList();
      } catch (err) {
        showAlert('newProductAlert', err.message);
      }
    });

    function openStockModal(prodId, prodNome) {
      hideAlert('stockModalAlert');
      document.getElementById('stockMovementForm').reset();
      document.getElementById('stockProdId').value = prodId;
      document.getElementById('stockModalSubtitle').textContent = `Produto: ${prodNome} (Código: ${prodId})`;
      document.getElementById('stockModal').classList.remove('hidden');
    }

    document.getElementById('stockMovementForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert('stockModalAlert');
      const prodId = document.getElementById('stockProdId').value;
      const tipo = document.getElementById('stockTipo').value;
      const quantidade = document.getElementById('stockQtd').value;
      const motivo = document.getElementById('stockMotivo').value.trim();

      try {
        const res = await apiRequest(`/api/produtos/${prodId}/movimentar`, {
          method: 'POST',
          body: { tipo, quantidade, motivo }
        });
        closeModal('stockModal');
        showAlert('dashAlert', `${res.mensagem} Novo estoque: ${res.movimentacao.quantidade_nova} un.`, true);
        loadProductsList();
      } catch (err) {
        showAlert('stockModalAlert', err.message);
      }
    });

    async function deleteProduct(id, nome) {
      showConfirmModal(`Deseja realmente excluir o produto "${nome}"?`, AppIcons.trash, async () => {
        try {
          await apiRequest(`/api/produtos/${id}`, { method: 'DELETE' });
          showAlert('dashAlert', 'Produto excluído com sucesso!', true);
          loadProductsList();
        } catch (err) {
          showAlert('dashAlert', 'Erro ao excluir produto: ' + err.message);
        }
      }, 'Sim, Excluir', 'btn-modal-cancel');
    }


    // ==========================================
    // EDIÇÃO DE PRODUTOS (Módulo 2 - Manutenção)
    // ==========================================
    async function openEditProductModal(productId) {
      hideAlert('editProductAlert');
      document.getElementById('editProductForm').reset();
      document.getElementById('editProdId').value = productId;
      window.editProductSelectedBase64 = null;
      document.getElementById('editPreviewImgElem').classList.add('hidden');
      document.getElementById('editPreviewPlaceholder').classList.remove('hidden');

      const catSelect = document.getElementById('editProdCategoria');
      catSelect.innerHTML = '';
      categoriesList.forEach(c => {
        catSelect.innerHTML += `<option value="${c.id}">${escapeHtml(c.nome)}</option>`;
      });

      try {
        const res = await apiRequest(`/api/produtos/${productId}`);
        const p = res.produto;
        document.getElementById('editProductSubtitle').textContent = `Editando Cód.: ${p.id}`;
        document.getElementById('editProdNome').value = p.nome;
        document.getElementById('editProdCategoria').value = p.categoria_id;
        document.getElementById('editProdPrecoCusto').value = p.preco_custo !== undefined ? p.preco_custo : 0;
        document.getElementById('editProdPreco').value = p.preco_venda;
        const editParcPrazo = document.getElementById('editProdParcelasPrazo');
        const editValParcPrazo = document.getElementById('editProdValorParcelaPrazo');
        if (editParcPrazo) editParcPrazo.value = p.parcelas_prazo || '';
        if (editValParcPrazo) editValParcPrazo.value = p.valor_parcela_prazo || '';
        updateProductPrazoPreview('edit');
        const editValInput = document.getElementById('editProdValidade');
        if (editValInput) editValInput.value = p.data_validade || '';
        document.getElementById('editProdAtivo').value = (p.ativo === 1 || p.ativo === '1' || p.ativo === true) ? '1' : '0';

        if (p.imagem_path) {
          const img = document.getElementById('editPreviewImgElem');
          img.src = resolveImgSrc(p.imagem_path);
          img.classList.remove('hidden');
          document.getElementById('editPreviewPlaceholder').classList.add('hidden');
        }

        document.getElementById('editProductModal').classList.remove('hidden');
      } catch (err) {
        showAlert('dashAlert', `Erro ao carregar produto: ${err.message}`);
      }
    }

    function previewSelectedEditImage(input) {
      if (input.files && input.files[0]) {
        const file = input.files[0];
        if (file.size > 10 * 1024 * 1024) {
          showMessageModal('Arquivo excede o limite máximo permitido de 10MB.');
          input.value = '';
          return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
          window.editProductSelectedBase64 = { base64Data: e.target.result, filename: file.name };
          const img = document.getElementById('editPreviewImgElem');
          img.src = e.target.result;
          img.classList.remove('hidden');
          document.getElementById('editPreviewPlaceholder').classList.add('hidden');
        };
        reader.readAsDataURL(file);
      }
    }

    document.getElementById('editProductForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert('editProductAlert');

      const prodId = document.getElementById('editProdId').value;
      const nome = document.getElementById('editProdNome').value.trim();
      const categoria_id = document.getElementById('editProdCategoria').value;
      const preco_custo = document.getElementById('editProdPrecoCusto').value || 0;
      const preco_venda = document.getElementById('editProdPreco').value;
      const parcelas_prazo_raw = document.getElementById('editProdParcelasPrazo')?.value?.trim() || '';
      const valor_parcela_prazo_raw = document.getElementById('editProdValorParcelaPrazo')?.value?.trim() || '';
      const parcelas_prazo = parcelas_prazo_raw ? Number(parcelas_prazo_raw) : null;
      const valor_parcela_prazo = valor_parcela_prazo_raw ? Number(valor_parcela_prazo_raw) : null;
      const data_validade = document.getElementById('editProdValidade')?.value || null;
      const ativoVal = document.getElementById('editProdAtivo')?.value;
      const ativo = (ativoVal === '1' || ativoVal === 'true' || ativoVal === 1) ? 1 : 0;

      if ((parcelas_prazo && !valor_parcela_prazo) || (!parcelas_prazo && valor_parcela_prazo)) {
        showAlert('editProductAlert', 'Para configurar o valor a prazo, informe tanto a quantidade de parcelas quanto o valor da parcela (ou deixe ambos em branco).');
        return;
      }

      let imagem_path = undefined;
      let imgPayload = window.editProductSelectedBase64;

      if (!imgPayload) {
        const fileInput = document.getElementById('editProdImgInput');
        if (fileInput.files[0]) {
          const file = fileInput.files[0];
          const base64Data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          imgPayload = { base64Data, filename: file.name };
        }
      }

      if (imgPayload && window.api && window.api.uploadImagem) {
        try {
          const uploadRes = await window.api.uploadImagem(imgPayload, authToken || localStorage.getItem('pdv_token'));
          if (uploadRes && uploadRes.sucesso) {
            imagem_path = uploadRes.url;
          } else {
            throw new Error(uploadRes?.erro || 'Erro ao processar imagem.');
          }
        } catch (imgErr) {
          showAlert('editProductAlert', `Falha ao salvar imagem do produto: ${imgErr.message}`);
          return;
        }
      }

      try {
        const payload = {
          nome,
          categoria_id: Number(categoria_id),
          preco_custo: Number(preco_custo) || 0,
          preco_venda: Number(preco_venda),
          parcelas_prazo,
          valor_parcela_prazo,
          data_validade,
          ativo
        };
        if (imagem_path !== undefined) payload.imagem_path = imagem_path;

        await apiRequest(`/api/produtos/${prodId}`, {
          method: 'PUT',
          body: payload
        });
        closeModal('editProductModal');
        showAlert('dashAlert', `Produto atualizado com sucesso!`, true);
        loadProductsList();
      } catch (err) {
        showAlert('editProductAlert', err.message);
      }
    });

    /* ==========================================
       [INATIVO TEMPORARIAMENTE] IMPRESSÃO TÉRMICA DE CUPOM (80mm / 58mm)
    function printSaleThermal(venda) {
      const printArea = document.getElementById('thermalPrintArea');
      if (!printArea) return;

      const dataStr = parseSqliteDate(venda.criado_em).toLocaleString('pt-BR');
      let itemsLines = '';
      (venda.itens || []).forEach(it => {
        const desc = it.desconto_aplicado > 0 ? ` (Desc: -R$ ${parseFloat(it.desconto_aplicado).toFixed(2)})` : '';
        itemsLines += `
          <div style="display: flex; justify-content: space-between; margin-bottom: 2px;">
            <span>${it.quantidade}x ${it.nome.substring(0, 18)}${desc}</span>
            <span>R$ ${parseFloat(it.subtotal).toFixed(2)}</span>
          </div>
        `;
      });

      let estornoNotice = '';
      if (venda.status === 'ESTORNADA') {
        estornoNotice = `
          <div style="text-align: center; border: 1px solid #000; padding: 4px; margin: 8px 0; font-weight: bold;">
            *** VENDA ESTORNADA / CANCELADA ***<br>
            Motivo: ${venda.estorno?.motivo || 'Cancelamento'}
          </div>
        `;
      }

      printArea.innerHTML = `
        <div style="text-align: center; margin-bottom: 8px;">
          <h2 style="font-size: 16px; margin: 0; font-weight: 800;">${getStorePrintName()}</h2>
          <p style="margin: 2px 0; font-size: 10px;">CUPOM NÃO-FISCAL • TERMINAL DE VENDAS</p>
          <p style="margin: 2px 0; font-size: 10px;">Data: ${dataStr} • Venda #${venda.id}</p>
          <p style="margin: 2px 0; font-size: 10px;">Operador: ${venda.operador_nome || 'Caixa'}</p>
        </div>
        ${estornoNotice}
        <div style="border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 6px 0; margin-bottom: 6px;">
          <div style="display: flex; justify-content: space-between; font-weight: bold; margin-bottom: 4px;">
            <span>QTD ITEM</span>
            <span>TOTAL</span>
          </div>
          ${itemsLines}
        </div>
        <div style="font-size: 11px; line-height: 1.5; margin-bottom: 8px;">
          <div style="display: flex; justify-content: space-between;">
            <span>Subtotal Bruto:</span>
            <span>R$ ${parseFloat(venda.total_bruto).toFixed(2)}</span>
          </div>
          ${venda.total_desconto > 0 ? `
          <div style="display: flex; justify-content: space-between;">
            <span>Descontos:</span>
            <span>- R$ ${parseFloat(venda.total_desconto).toFixed(2)}</span>
          </div>` : ''}
          ${venda.total_acrescimo > 0 ? `
          <div style="display: flex; justify-content: space-between;">
            <span>Acréscimo a Prazo:</span>
            <span>+ R$ ${parseFloat(venda.total_acrescimo).toFixed(2)}</span>
          </div>` : ''}
          <div style="display: flex; justify-content: space-between; font-size: 14px; font-weight: bold; border-top: 1px solid #000; margin-top: 4px; padding-top: 4px;">
            <span>TOTAL LÍQUIDO:</span>
            <span>R$ ${parseFloat(venda.total_liquido).toFixed(2)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; margin-top: 4px;">
            <span>Forma Pagto:</span>
            <span>${venda.forma_pagamento}${venda.parcelas > 1 ? ` (${venda.parcelas}x)` : ''}</span>
          </div>
          ${(venda.forma_pagamento === 'MULTIPLO' && Array.isArray(venda.pagamentos) && venda.pagamentos.length > 0) ? `
            <div style="font-size: 10px; margin-left: 6px; border-left: 2px solid #000; padding-left: 6px; margin-top: 2px;">
              ${venda.pagamentos.map(p => {
                let l = p.forma_pagamento;
                if (p.forma_pagamento === 'DINHEIRO') l = 'Dinheiro';
                else if (p.forma_pagamento === 'PIX') l = 'PIX';
                else if (p.forma_pagamento === 'CARTAO_DEBITO') l = 'Débito';
                else if (p.forma_pagamento === 'CARTAO_CREDITO') l = 'Crédito';
                else if (p.forma_pagamento === 'CREDITO_LOJA') l = 'Crediário';
                const parc = p.parcelas && p.parcelas > 1 ? ` (${p.parcelas}x)` : '';
                return `<div>• ${l}${parc}: R$ ${parseFloat(p.valor).toFixed(2)}</div>`;
              }).join('')}
            </div>
          ` : ''}
          ${venda.troco > 0 ? `
          <div style="display: flex; justify-content: space-between;">
            <span>Troco Devolvido:</span>
            <span>R$ ${parseFloat(venda.troco).toFixed(2)}</span>
          </div>` : ''}
        </div>
        <div style="text-align: center; border-top: 1px dashed #000; padding-top: 8px; font-size: 10px;">
          <p style="margin: 2px 0;">Obrigado pela preferência!</p>
          <p style="margin: 2px 0;">${getStoreReceiptFooter()}</p>
          <div style="margin-top: 6px; letter-spacing: 4px; font-family: monospace; font-size: 14px;">|||| | ||||| || |||||| |</div>
        </div>
      `;

      window.print();
    }

    async function printCurrentSaleReceipt() {
      try {
        const res = await apiRequest('/api/relatorios/vendas?limit=1');
        if (res.vendas && res.vendas[0]) {
          const fullVenda = await apiRequest(`/api/vendas/${res.vendas[0].id}`);
          printSaleThermal(fullVenda.venda);
        } else {
          showMessageModal('Nenhuma venda registrada para impressão.');
        }
      } catch (e) {
        showMessageModal('Erro ao imprimir cupom: ' + e.message);
      }
    }

    async function printDetailsCurrentReceipt() {
      const title = document.getElementById('saleDetailsModalTitle').textContent;
      const match = title.match(/#(\d+)/);
      if (match && match[1]) {
        try {
          const res = await apiRequest(`/api/vendas/${match[1]}`);
          printSaleThermal(res.venda);
        } catch (e) {
          showMessageModal('Erro ao imprimir cupom: ' + e.message);
        }
      }
    }
    ========================================== */
