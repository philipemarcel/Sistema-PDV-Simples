    // ==========================================
    // GESTÃO DE PROMOÇÕES & DESCONTOS (Módulo 4)
    // ==========================================
    async function loadPromotions() {
      try {
        const res = await apiRequest('/api/promocoes');
        activePromosList = res.promocoes || [];
        renderPromotionsTable(activePromosList);
      } catch (err) {
        console.error('Falha ao carregar promoções:', err.message);
      }
    }

    function renderPromotionsTable(promos = []) {
      const tbody = document.getElementById('promotionsTableBody');
      if (!tbody) return;
      tbody.innerHTML = '';

      if (promos.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="7" style="text-align: center; color: var(--text-muted); padding: 36px;">
              Nenhuma promoção cadastrada. Clique em "+ Nova Promoção" para criar regras de desconto automático.
            </td>
          </tr>
        `;
        return;
      }

      const now = new Date();
      const parsePromoDt = typeof parsePromotionDate === 'function'
        ? parsePromotionDate
        : ((val) => (val ? new Date(val) : null));

      promos.forEach(p => {
        const startDt = parsePromoDt(p.data_inicio, false);
        const endDt = parsePromoDt(p.data_fim, true);
        let statusBadge = '<span class="badge-status-concluida">Ativa</span>';
        if (!p.ativo) {
          statusBadge = '<span class="badge-status-estornada">Inativa</span>';
        } else if (startDt && startDt > now) {
          statusBadge = '<span class="badge-category" style="background: var(--primary-rose-light); color: var(--primary-rose-text); border: 1px solid rgba(158, 82, 70, 0.35);">Agendada</span>';
        } else if (endDt && endDt < now) {
          statusBadge = '<span class="badge-status-estornada">Expirada</span>';
        }

        const regraDesconto = p.tipo_desconto === 'PORCENTAGEM'
          ? `<strong class="tabular-font" style="color: var(--action-green);">${p.valor_desconto}% OFF</strong>`
          : `<strong class="tabular-font" style="color: var(--action-green);">- R$ ${parseFloat(p.valor_desconto).toFixed(2).replace('.', ',')}</strong>`;

        let vigencia = 'Permanente';
        if (startDt || endDt) {
          const ini = startDt ? startDt.toLocaleDateString('pt-BR') : 'Início';
          const fim = endDt ? endDt.toLocaleDateString('pt-BR') : 'Sem prazo';
          vigencia = `${ini} até ${fim}`;
        }

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${escapeHtml(p.nome)}</strong></td>
          <td><span class="badge-category">${p.tipo_alvo}</span></td>
          <td><strong>${escapeHtml(p.alvo_nome || p.alvo_id)}</strong></td>
          <td style="text-align: right;">${regraDesconto}</td>
          <td><span style="font-size: 12px; color: var(--text-muted);">${vigencia}</span></td>
          <td style="text-align: center;">${statusBadge}</td>
          <td style="text-align: right; white-space: nowrap;">
            <button class="btn-table-action" onclick="openEditPromotionModal(${p.id})" title="Editar promoção">
              <svg class="ui-icon" viewBox="0 0 24 24"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg> <span>Editar</span>
            </button>
            <button class="btn-table-action" onclick="deletePromotion(${p.id})" style="color: var(--danger-red);" title="Excluir promoção">
              <svg class="ui-icon" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>
            </button>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }

    function formatForDateTimeLocal(dateStr) {
      if (!dateStr) return '';
      const d = typeof parsePromotionDate === 'function'
        ? parsePromotionDate(dateStr, false)
        : new Date(dateStr);
      if (!d || isNaN(d.getTime())) {
        if (typeof dateStr === 'string' && dateStr.includes('T')) return dateStr.slice(0, 16);
        return '';
      }
      const pad = n => String(n).padStart(2, '0');
      const year = d.getFullYear();
      const month = pad(d.getMonth() + 1);
      const day = pad(d.getDate());
      const hours = pad(d.getHours());
      const minutes = pad(d.getMinutes());
      return `${year}-${month}-${day}T${hours}:${minutes}`;
    }

    let promoAvailableProducts = [];
    let selectedPromoProducts = new Map();
    let promoSearchDebounceTimeout = null;

    function renderSelectedPromotionProductsTable() {
      const tbody = document.getElementById('promoSelectedProductsTableBody');
      const countEl = document.getElementById('promoSelectedCount');
      const footerEl = document.getElementById('promoSelectedTableFooter');
      const footerSummary = document.getElementById('promoTableFooterSummary');
      const hiddenInput = document.getElementById('promoAlvoId');

      const count = selectedPromoProducts.size;
      if (countEl) {
        countEl.textContent = `${count} ${count === 1 ? 'produto selecionado' : 'produtos selecionados'}`;
      }

      if (hiddenInput && document.getElementById('promoTipoAlvo')?.value === 'PRODUTO') {
        hiddenInput.value = Array.from(selectedPromoProducts.keys()).join(',');
      }

      if (!tbody) return;

      if (count === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="4" style="text-align: center; color: var(--text-muted); padding: 32px 16px;">
              <div style="font-size: 26px; margin-bottom: 6px; color: var(--text-light);">${AppIcons.tag}</div>
              <strong style="color: var(--text-main); font-size: 13.5px;">Nenhum produto selecionado</strong>
              <p style="font-size: 12px; margin-top: 3px; color: var(--text-muted);">Busque os produtos no campo acima para adicioná-los à promoção.</p>
            </td>
          </tr>
        `;
        if (footerEl) footerEl.style.display = 'none';
        return;
      }

      if (footerEl) {
        footerEl.style.display = 'flex';
        if (footerSummary) footerSummary.textContent = `Total: ${count} produto(s) participante(s)`;
      }

      tbody.innerHTML = '';
      selectedPromoProducts.forEach(p => {
        const img = p.imagem_path
          ? `<img src="${escapeHtml(resolveImgSrc(p.imagem_path))}" style="width: 32px; height: 32px; border-radius: 6px; object-fit: cover;">`
          : `<div style="width: 32px; height: 32px; background: #faf8f8; border: 1px solid var(--border-color); border-radius: 6px; display: flex; align-items: center; justify-content: center; color: var(--text-light);">${AppIcons.package}</div>`;

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td style="width: 44px; padding: 8px 10px;">${img}</td>
          <td style="padding: 8px 10px;">
            <strong style="font-size: 13px; color: #0f172a; display: block;">${escapeDashHtml(p.nome)}</strong>
            <span style="font-size: 11px; color: var(--text-muted);">Cód.: ${escapeHtml(p.id)}</span>
          </td>
          <td style="text-align: right; padding: 8px 10px; font-weight: 700; color: #059669; font-size: 13px;">
            R$ ${parseFloat(p.preco_venda || 0).toFixed(2)}
          </td>
          <td style="width: 44px; text-align: center; padding: 8px 10px;">
            <button type="button" class="btn-table-action" data-ui-action="removePromotionProduct" data-ui-args="${escapeHtml(JSON.stringify([p.id]))}" style="color: var(--danger-red); padding: 4px 6px;" title="Remover produto da promoção">
              ${AppIcons.trash}
            </button>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }

    function searchProductsForPromotion() {
      clearTimeout(promoSearchDebounceTimeout);
      const input = document.getElementById('promoProductSearch');
      const resultsContainer = document.getElementById('promoSearchResults');
      const btnClear = document.getElementById('btnClearPromoProductSearch');
      if (!input || !resultsContainer) return;

      const query = input.value.trim();
      if (btnClear) {
        btnClear.style.display = query.length > 0 ? 'inline-flex' : 'none';
      }

      if (!query || query.length < 1) {
        resultsContainer.style.display = 'none';
        resultsContainer.innerHTML = '';
        return;
      }

      promoSearchDebounceTimeout = setTimeout(async () => {
        try {
          const res = await apiRequest(`/api/produtos?busca=${encodeURIComponent(query)}&limit=30&ativo=1`);
          let items = res.produtos || [];
          if (typeof matchesSearchText === 'function') {
            const normQuery = typeof normalizeSearchText === 'function' ? normalizeSearchText(query).trim() : query.toLowerCase();
            items = items
              .filter(p => matchesSearchText(`${p.nome || ''} ${p.id || ''} ${p.categoria_nome || ''}`, query))
              .sort((a, b) => {
                const aStarts = normalizeSearchText(a.nome).startsWith(normQuery) ? 0 : 1;
                const bStarts = normalizeSearchText(b.nome).startsWith(normQuery) ? 0 : 1;
                return aStarts - bStarts;
              })
              .slice(0, 10);
          }

          if (items.length === 0) {
            resultsContainer.innerHTML = '<div style="padding: 12px; text-align: center; color: var(--text-muted); font-size: 12.5px;">Nenhum produto encontrado.</div>';
            resultsContainer.style.display = 'block';
            return;
          }

          resultsContainer.innerHTML = '';
          items.forEach(p => {
            const isAlreadyAdded = selectedPromoProducts.has(String(p.id));
            const div = document.createElement('div');
            div.className = 'pos-result-item';
            div.style.padding = '10px 14px';

            const img = p.imagem_path
              ? `<img src="${escapeHtml(resolveImgSrc(p.imagem_path))}" style="width: 32px; height: 32px; border-radius: 6px; object-fit: cover;">`
              : `<div style="width: 32px; height: 32px; background: #faf8f8; border-radius: 6px; display: flex; align-items: center; justify-content: center; color: var(--text-light);">${AppIcons.package}</div>`;

            let actionBadge = `<strong style="color: #059669; font-size: 13.5px;">R$ ${parseFloat(p.preco_venda).toFixed(2)}</strong>`;
            if (isAlreadyAdded) {
              actionBadge = `<span style="font-size: 11px; font-weight: 700; color: #065f46; background: #ecfdf5; border: 1px solid #a7f3d0; padding: 2px 7px; border-radius: 4px;">Adicionado</span>`;
            }

            div.innerHTML = `
              ${img}
              <div style="flex: 1; min-width: 0;">
                <strong style="font-size: 13px; color: #0f172a; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeDashHtml(p.nome)}</strong>
                <div style="font-size: 11px; color: var(--text-muted);">Cód.: ${escapeHtml(p.id)} • R$ ${parseFloat(p.preco_venda).toFixed(2)}</div>
              </div>
              <div style="text-align: right; flex-shrink: 0;">
                ${actionBadge}
              </div>
            `;

            div.onclick = () => {
              addPromotionProduct(p);
            };

            resultsContainer.appendChild(div);
          });
          resultsContainer.style.display = 'block';
        } catch (err) {
          console.error('Erro na busca de produtos para promoção:', err);
        }
      }, 180);
    }

    function addPromotionProduct(product) {
      selectedPromoProducts.set(String(product.id), {
        id: product.id,
        nome: product.nome,
        preco_venda: product.preco_venda,
        imagem_path: product.imagem_path
      });

      const input = document.getElementById('promoProductSearch');
      if (input) {
        input.value = '';
        input.focus();
      }
      const btnClear = document.getElementById('btnClearPromoProductSearch');
      if (btnClear) btnClear.style.display = 'none';
      const resultsContainer = document.getElementById('promoSearchResults');
      if (resultsContainer) {
        resultsContainer.style.display = 'none';
        resultsContainer.innerHTML = '';
      }

      renderSelectedPromotionProductsTable();
    }

    function removePromotionProduct(productId) {
      selectedPromoProducts.delete(String(productId));
      renderSelectedPromotionProductsTable();
    }

    function clearPromotionProductSelection() {
      selectedPromoProducts.clear();
      renderSelectedPromotionProductsTable();
    }

    function clearPromoProductSearch() {
      const input = document.getElementById('promoProductSearch');
      if (input) {
        input.value = '';
        input.focus();
      }
      const btn = document.getElementById('btnClearPromoProductSearch');
      if (btn) btn.style.display = 'none';
      const results = document.getElementById('promoSearchResults');
      if (results) {
        results.style.display = 'none';
        results.innerHTML = '';
      }
    }

    async function onPromotionTargetTypeChange() {
      const tipo = document.getElementById('promoTipoAlvo').value;
      const catContainer = document.getElementById('promoAlvoCategoriaContainer');
      const prodContainer = document.getElementById('promoAlvoProdutoContainer');
      const catSelect = document.getElementById('promoAlvoCategoria');
      const hiddenInput = document.getElementById('promoAlvoId');

      if (tipo === 'CATEGORIA') {
        if (catContainer) catContainer.style.display = 'block';
        if (prodContainer) prodContainer.style.display = 'none';

        if ((!Array.isArray(categoriesList) || categoriesList.length === 0) && typeof loadCategories === 'function') {
          await loadCategories();
        }

        if (catSelect) {
          const previousVal = catSelect.value;
          catSelect.innerHTML = '';
          categoriesList.forEach(c => {
            catSelect.innerHTML += `<option value="${c.id}">${escapeDashHtml(c.nome)}</option>`;
          });
          if (previousVal && Array.from(catSelect.options).some(o => o.value === previousVal)) {
            catSelect.value = previousVal;
          }
          if (hiddenInput) {
            hiddenInput.value = catSelect.value || '';
          }
          catSelect.onchange = () => {
            if (hiddenInput) hiddenInput.value = catSelect.value;
          };
        }
      } else {
        if (catContainer) catContainer.style.display = 'none';
        if (prodContainer) prodContainer.style.display = 'flex';

        clearPromoProductSearch();
        renderSelectedPromotionProductsTable();
      }
    }

    async function openNewPromotionModal() {
      hideAlert('newPromoAlert');
      document.getElementById('newPromotionForm').reset();
      document.getElementById('editPromoId').value = '';
      document.getElementById('modalPromotionTitle').textContent = 'Cadastrar Promoção / Desconto';
      document.getElementById('modalPromotionSubtitle').textContent = 'Defina regras dinâmicas que reduzem o preço na Frente de Caixa.';
      document.getElementById('btnSalvarPromoText').textContent = 'Salvar Promoção';
      document.getElementById('promoAtivoGroup').style.display = 'none';
      document.getElementById('promoTipoAlvo').value = 'PRODUTO';
      selectedPromoProducts.clear();
      clearPromoProductSearch();

      await onPromotionTargetTypeChange();
      document.getElementById('newPromotionModal').classList.remove('hidden');
    }

    async function openEditPromotionModal(id) {
      hideAlert('newPromoAlert');
      document.getElementById('newPromotionForm').reset();
      document.getElementById('editPromoId').value = id;
      document.getElementById('modalPromotionTitle').textContent = 'Editar Promoção / Desconto';
      document.getElementById('modalPromotionSubtitle').textContent = 'Atualize as regras, alvos, descontos e vigência da promoção.';
      document.getElementById('btnSalvarPromoText').textContent = 'Salvar Alterações';
      document.getElementById('promoAtivoGroup').style.display = 'block';

      try {
        let p = null;
        try {
          const res = await apiRequest(`/api/promocoes/${id}`);
          p = res.promocao || res.dados || res;
        } catch (fetchErr) {
          console.warn('Falha na rota direta de promoção, buscando lista ativa:', fetchErr);
          p = activePromosList.find(x => String(x.id) === String(id));
        }

        if (!p || (!p.nome && !p.id)) {
          p = activePromosList.find(x => String(x.id) === String(id));
        }
        if (!p) throw new Error('Dados da promoção não encontrados.');

        document.getElementById('promoNome').value = p.nome || '';
        const tipoAlvo = p.tipo_alvo || 'PRODUTO';
        document.getElementById('promoTipoAlvo').value = tipoAlvo;

        selectedPromoProducts.clear();
        clearPromoProductSearch();

        if (tipoAlvo === 'PRODUTO' && p.alvo_id) {
          const ids = String(p.alvo_id).split(',').map(s => s.trim()).filter(Boolean);
          if (promoAvailableProducts.length === 0) {
            try {
              const prodRes = await apiRequest('/api/produtos?limit=500');
              promoAvailableProducts = prodRes.produtos || [];
            } catch (err) {
              console.error('Erro ao carregar produtos para preenchimento da promoção:', err);
            }
          }
          ids.forEach(prodId => {
            const found = promoAvailableProducts.find(pr => String(pr.id) === String(prodId));
            if (found) {
              selectedPromoProducts.set(String(prodId), found);
            } else {
              selectedPromoProducts.set(String(prodId), { id: prodId, nome: `Produto #${prodId}`, preco_venda: 0 });
            }
          });
        }

        await onPromotionTargetTypeChange();

        if (tipoAlvo === 'CATEGORIA') {
          const catSelect = document.getElementById('promoAlvoCategoria');
          const cleanCatId = String(p.alvo_id ?? '').split(',')[0].trim();
          if (catSelect) catSelect.value = cleanCatId;
          document.getElementById('promoAlvoId').value = cleanCatId;
        } else {
          renderSelectedPromotionProductsTable();
          document.getElementById('promoAlvoId').value = Array.from(selectedPromoProducts.keys()).join(',');
        }

        document.getElementById('promoTipoDesconto').value = p.tipo_desconto || 'PORCENTAGEM';
        document.getElementById('promoValorDesconto').value = p.valor_desconto !== undefined ? p.valor_desconto : '';
        document.getElementById('promoDataInicio').value = formatForDateTimeLocal(p.data_inicio);
        document.getElementById('promoDataFim').value = formatForDateTimeLocal(p.data_fim);
        document.getElementById('promoAtivo').value = (p.ativo === 0 || p.ativo === false) ? '0' : '1';

        document.getElementById('newPromotionModal').classList.remove('hidden');
      } catch (err) {
        console.error('Erro ao abrir edição de promoção:', err);
        showAlert('dashAlert', `Falha ao carregar dados da promoção: ${err.message}`);
      }
    }

    document.getElementById('newPromotionForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert('newPromoAlert');

      const editId = document.getElementById('editPromoId').value;
      const nome = document.getElementById('promoNome').value.trim();
      const tipo_alvo = document.getElementById('promoTipoAlvo').value;
      let alvo_id = '';

      if (tipo_alvo === 'PRODUTO') {
        if (selectedPromoProducts.size === 0) {
          showAlert('newPromoAlert', 'Selecione pelo menos um produto para participar da promoção.');
          return;
        }
        alvo_id = Array.from(selectedPromoProducts.keys()).join(',');
      } else {
        const catSelect = document.getElementById('promoAlvoCategoria');
        alvo_id = catSelect ? catSelect.value : document.getElementById('promoAlvoId').value;
        if (!alvo_id) {
          showAlert('newPromoAlert', 'Selecione uma categoria válida para a promoção.');
          return;
        }
      }

      const tipo_desconto = document.getElementById('promoTipoDesconto').value;
      const valor_desconto = parseFloat(document.getElementById('promoValorDesconto').value);
      if (isNaN(valor_desconto) || valor_desconto <= 0 || (tipo_desconto === 'PORCENTAGEM' && valor_desconto > 100)) {
        showAlert('newPromoAlert', 'Informe um desconto positivo; percentuais não podem exceder 100%.');
        return;
      }
      const data_inicio = document.getElementById('promoDataInicio').value || null;
      const data_fim = document.getElementById('promoDataFim').value || null;
      if (data_inicio && data_fim) {
        const parsePromoDt = typeof parsePromotionDate === 'function'
          ? parsePromotionDate
          : ((val) => new Date(val));
        const dIni = parsePromoDt(data_inicio, false);
        const dFim = parsePromoDt(data_fim, true);
        if (dIni && dFim && dIni > dFim) {
          showAlert('newPromoAlert', 'A data de término da promoção deve ser posterior à data de início.');
          return;
        }
      }
      const ativo = parseInt(document.getElementById('promoAtivo').value || '1', 10);

      try {
        if (editId) {
          await apiRequest(`/api/promocoes/${editId}`, {
            method: 'PUT',
            body: {
              nome,
              tipo_alvo,
              alvo_id,
              tipo_desconto,
              valor_desconto,
              data_inicio,
              data_fim,
              ativo
            }
          });
          closeModal('newPromotionModal');
          if (typeof showToast === 'function') {
            showToast(`Promoção "${nome}" atualizada com sucesso!`, 'success');
          } else {
            showAlert('dashAlert', `Promoção "${nome}" atualizada com sucesso!`, true);
          }
        } else {
          await apiRequest('/api/promocoes', {
            method: 'POST',
            body: {
              nome,
              tipo_alvo,
              alvo_id,
              tipo_desconto,
              valor_desconto,
              data_inicio,
              data_fim
            }
          });
          closeModal('newPromotionModal');
          if (typeof showToast === 'function') {
            showToast(`Promoção "${nome}" cadastrada com sucesso!`, 'success');
          } else {
            showAlert('dashAlert', `Promoção "${nome}" cadastrada com sucesso!`, true);
          }
        }
        await loadPromotions();
        await fetchActivePromotions();
      } catch (err) {
        showAlert('newPromoAlert', err.message);
      }
    });

    async function deletePromotion(id) {
      showConfirmModal('Deseja realmente excluir esta promoção?', AppIcons.trash, async () => {
        try {
          const res = await apiRequest(`/api/promocoes/${id}`, { method: 'DELETE' });
          showAlert('dashAlert', res.mensagem || 'Promoção excluída com sucesso.', true);
          loadPromotions();
          fetchActivePromotions();
        } catch (err) {
          showAlert('dashAlert', err.message);
        }
      }, 'Sim, Excluir', 'btn-modal-cancel');
    }
