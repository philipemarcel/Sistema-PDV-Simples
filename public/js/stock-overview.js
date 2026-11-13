    // ==========================================
    // VISÃO GERAL DO ESTOQUE & PANORAMA POR CATEGORIAS
    // ==========================================
    let vgStockData = {
      totais: {},
      categorias: [],
      produtos: []
    };
    let vgSelectedCategoryId = 'ALL';

    async function abrirModalVisaoGeralEstoque(categoriaInicial = 'ALL') {
      vgSelectedCategoryId = categoriaInicial;
      const modal = document.getElementById('modalVisaoGeralEstoque');
      if (!modal) return;

      const searchInput = document.getElementById('searchVisaoGeralInput');
      if (searchInput) searchInput.value = '';

      const nivelSelect = document.getElementById('filterVisaoGeralNivelSelect');
      if (nivelSelect) nivelSelect.value = 'todos';

      const sortSelect = document.getElementById('sortVisaoGeralSelect');
      if (sortSelect) sortSelect.value = 'recentes';

      modal.classList.remove('hidden');
      await carregarDadosVisaoGeralEstoque();
    }

    function fecharModalVisaoGeralEstoque() {
      const modal = document.getElementById('modalVisaoGeralEstoque');
      if (modal) modal.classList.add('hidden');
    }

    async function carregarDadosVisaoGeralEstoque() {
      const loading = document.getElementById('vgLoadingState');
      const content = document.getElementById('vgContentContainer');

      if (loading) loading.style.display = 'flex';
      if (content) content.style.display = 'none';

      try {
        const res = await apiRequest('/api/produtos/visao-geral-estoque');
        const dados = res.dados || {};
        vgStockData = {
          totais: dados.totais || {},
          categorias: dados.categorias || [],
          produtos: dados.produtos || []
        };

        renderizarKpisVisaoGeralEstoque();
        renderizarCardsCategoriasVg();
        renderizarTabelaProdutosVg();
      } catch (err) {
        console.error('Erro ao carregar dados da visão geral do estoque:', err);
        showAlert('dashAlert', 'Erro ao carregar visão geral do estoque: ' + err.message);
      } finally {
        if (loading) loading.style.display = 'none';
        if (content) content.style.display = 'flex';
      }
    }

    function renderizarKpisVisaoGeralEstoque() {
      const t = vgStockData.totais || {};
      const totalPecas = t.total_unidades || 0;
      const totalSkus = t.total_produtos || 0;
      const totalCats = vgStockData.categorias ? vgStockData.categorias.length : 0;
      const alertasCriticos = (t.total_esgotados || 0) + (t.total_estoque_baixo || 0);

      const elPecas = document.getElementById('kpiVgTotalPecas');
      const elSkus = document.getElementById('kpiVgTotalSkus');
      const elCats = document.getElementById('kpiVgTotalCategorias');
      const elAlertas = document.getElementById('kpiVgAlertas');

      if (elPecas) elPecas.textContent = `${totalPecas}`;
      if (elSkus) elSkus.textContent = `${totalSkus} itens`;
      if (elCats) elCats.textContent = `${totalCats} departamentos`;
      if (elAlertas) elAlertas.textContent = `${alertasCriticos} itens`;
    }

    function renderizarCardsCategoriasVg() {
      const container = document.getElementById('vgCategoriesContainer');
      if (!container) return;

      const totalPecasGeral = vgStockData.totais?.total_unidades || 0;
      const totalProdutosGeral = vgStockData.totais?.total_produtos || 0;

      let html = '';

      // Card 'Todas as Categorias'
      const isAllActive = (vgSelectedCategoryId === 'ALL' || !vgSelectedCategoryId);
      html += `
        <div class="vg-cat-card ${isAllActive ? 'active' : ''}" onclick="selecionarCategoriaVisaoGeral('ALL')">
          <div class="vg-cat-header">
            <span class="vg-cat-title">${AppIcons.package} Todas as Categorias</span>
            <span class="vg-cat-qty-badge" aria-label="${totalPecasGeral} unidades">${totalPecasGeral}</span>
          </div>
          <div class="vg-cat-subtext">
            <span>${totalProdutosGeral} variedade(s) de produtos</span>
            <span>100%</span>
          </div>
          <div class="vg-progress-bar-wrap">
            <div class="vg-progress-bar-fill" style="width: 100%;"></div>
          </div>
        </div>
      `;

      // Cards por Categoria cadastrada
      (vgStockData.categorias || []).forEach(cat => {
        const isActive = String(vgSelectedCategoryId) === String(cat.categoria_id);
        const qtdUn = cat.total_unidades || 0;
        const qtdSkus = cat.total_produtos || 0;
        const pct = totalPecasGeral > 0 ? Math.round((qtdUn / totalPecasGeral) * 100) : 0;

        html += `
          <div class="vg-cat-card ${isActive ? 'active' : ''}" onclick="selecionarCategoriaVisaoGeral('${cat.categoria_id}')">
            <div class="vg-cat-header">
              <span class="vg-cat-title" title="${escapeHtml(cat.categoria_nome)}">${AppIcons.folder} ${escapeHtml(cat.categoria_nome)}</span>
              <span class="vg-cat-qty-badge" aria-label="${qtdUn} unidades">${qtdUn}</span>
            </div>
            <div class="vg-cat-subtext">
              <span>${qtdSkus} item(ns)</span>
              <span>${pct}% do estoque</span>
            </div>
            <div class="vg-progress-bar-wrap">
              <div class="vg-progress-bar-fill" style="width: ${Math.min(100, Math.max(0, pct))}%;"></div>
            </div>
          </div>
        `;
      });

      // Se houver produtos sem categoria vinculada
      const uncategorizedProds = (vgStockData.produtos || []).filter(p => !p.categoria_id);
      if (uncategorizedProds.length > 0) {
        const qtdUn = uncategorizedProds.reduce((acc, p) => acc + (p.quantidade_estoque || 0), 0);
        const isActive = vgSelectedCategoryId === 'SEM_CATEGORIA';
        const pct = totalPecasGeral > 0 ? Math.round((qtdUn / totalPecasGeral) * 100) : 0;

        html += `
          <div class="vg-cat-card ${isActive ? 'active' : ''}" onclick="selecionarCategoriaVisaoGeral('SEM_CATEGORIA')">
            <div class="vg-cat-header">
              <span class="vg-cat-title">${AppIcons.folder} Sem Categoria Definida</span>
              <span class="vg-cat-qty-badge" aria-label="${qtdUn} unidades">${qtdUn}</span>
            </div>
            <div class="vg-cat-subtext">
              <span>${uncategorizedProds.length} item(ns)</span>
              <span>${pct}% do estoque</span>
            </div>
            <div class="vg-progress-bar-wrap">
              <div class="vg-progress-bar-fill" style="width: ${Math.min(100, Math.max(0, pct))}%;"></div>
            </div>
          </div>
        `;
      }

      container.innerHTML = html;
    }

    function selecionarCategoriaVisaoGeral(catId) {
      vgSelectedCategoryId = catId;
      renderizarCardsCategoriasVg();
      renderizarTabelaProdutosVg();
    }

    function formatProductValidityBadge(p) {
      const val = p && p.data_validade ? String(p.data_validade).trim() : '';
      if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        return `<span style="color: var(--text-muted); font-size: 12px;">—</span>`;
      }

      const [ano, mes, dia] = val.split('-');
      const dataFormatada = `${dia}/${mes}/${ano}`;
      const statusVal = p.status_validade || 'EM_DIA';
      const dias = typeof p.dias_para_vencer === 'number' ? p.dias_para_vencer : null;

      if (statusVal === 'VENCIDO') {
        const subLabel = dias !== null && dias < 0 ? `Vencido há ${Math.abs(dias)}d` : 'Vencido';
        return `
          <div style="display: inline-flex; flex-direction: column; align-items: center; gap: 2px;" title="Produto vencido em ${dataFormatada}">
            <span class="tabular-font" style="display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 6px; font-size: 11.5px; font-weight: 700; background: var(--danger-red-light); color: var(--danger-red); border: 1px solid var(--danger-red-border);">
              ${AppIcons.exclamation} ${dataFormatada}
            </span>
            <span style="font-size: 10px; font-weight: 700; color: var(--danger-red); text-transform: uppercase; letter-spacing: 0.03em;">${subLabel}</span>
          </div>
        `;
      }

      if (statusVal === 'VENCENDO_3M') {
        let subLabel = 'Vence em ≤ 3m';
        if (dias === 0) subLabel = 'Vence hoje';
        else if (dias === 1) subLabel = 'Vence amanhã';
        else if (dias !== null && dias > 1) subLabel = `Vence em ${dias}d`;

        return `
          <div style="display: inline-flex; flex-direction: column; align-items: center; gap: 2px;" title="Produto vencendo em até 3 meses (${dataFormatada})">
            <span class="tabular-font" style="display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 6px; font-size: 11.5px; font-weight: 700; background: var(--accent-yellow-light); color: var(--accent-yellow); border: 1px solid var(--accent-yellow-border);">
              ${AppIcons.exclamation} ${dataFormatada}
            </span>
            <span style="font-size: 10px; font-weight: 700; color: var(--accent-yellow); text-transform: uppercase; letter-spacing: 0.03em;">${subLabel}</span>
          </div>
        `;
      }

      return `
        <span class="tabular-font" style="display: inline-block; padding: 3px 8px; border-radius: 6px; font-size: 11.5px; font-weight: 600; background: var(--action-green-light); color: var(--action-green); border: 1px solid var(--action-green-border);" title="Validade em dia (${dataFormatada})">
          ${dataFormatada}
        </span>
      `;
    }

    function formatProductPrazoBadge(p) {
      if (!p) return '';
      const parcelas = parseInt(p.parcelas_prazo, 10) || 0;
      const valorParcela = parseFloat(p.valor_parcela_prazo) || 0;
      if (parcelas < 1 || valorParcela <= 0) return '';

      const totalPrazo = p.preco_prazo_total !== undefined && p.preco_prazo_total !== null
        ? parseFloat(p.preco_prazo_total)
        : Math.round((parcelas * valorParcela + Number.EPSILON) * 100) / 100;
      const precoVista = parseFloat(p.preco_venda) || 0;
      const acrescimo = p.acrescimo_prazo_unitario !== undefined && p.acrescimo_prazo_unitario !== null
        ? parseFloat(p.acrescimo_prazo_unitario)
        : Math.max(0, Math.round(((totalPrazo - precoVista) + Number.EPSILON) * 100) / 100);

      const acrText = acrescimo > 0 ? ` (+R$ ${acrescimo.toFixed(2).replace('.', ',')})` : '';
      return `
        <div class="tabular-font" style="font-size: 11px; color: var(--text-muted); font-weight: 600; margin-top: 2px;" title="A prazo: ${parcelas}x de R$ ${valorParcela.toFixed(2).replace('.', ',')} = R$ ${totalPrazo.toFixed(2).replace('.', ',')}${acrText}">
          ou ${parcelas}x de R$ ${valorParcela.toFixed(2).replace('.', ',')}
        </div>
      `;
    }

    function updateProductPrazoPreview(prefix = 'new') {
      const precoInput = document.getElementById(prefix === 'new' ? 'newProdPreco' : 'editProdPreco');
      const parcelasInput = document.getElementById(prefix === 'new' ? 'newProdParcelasPrazo' : 'editProdParcelasPrazo');
      const valorParcelaInput = document.getElementById(prefix === 'new' ? 'newProdValorParcelaPrazo' : 'editProdValorParcelaPrazo');
      const previewEl = document.getElementById(prefix === 'new' ? 'newProdPrazoPreview' : 'editProdPrazoPreview');
      if (!previewEl) return;

      const precoVista = parseFloat(precoInput?.value) || 0;
      const parcelas = parseInt(parcelasInput?.value, 10) || 0;
      const valorParcela = parseFloat(valorParcelaInput?.value) || 0;

      if (parcelas >= 1 && valorParcela > 0) {
        const totalPrazo = Math.round((parcelas * valorParcela + Number.EPSILON) * 100) / 100;
        const acrescimo = Math.max(0, Math.round(((totalPrazo - precoVista) + Number.EPSILON) * 100) / 100);
        previewEl.style.color = 'var(--action-green)';
        previewEl.innerHTML = `Total a Prazo: <strong>R$ ${totalPrazo.toFixed(2).replace('.', ',')}</strong> (${parcelas}x de R$ ${valorParcela.toFixed(2).replace('.', ',')}) • Acréscimo: <strong>+R$ ${acrescimo.toFixed(2).replace('.', ',')}</strong> (classificado automaticamente no checkout)`;
      } else {
        previewEl.style.color = 'var(--text-muted)';
        previewEl.textContent = 'Opcional: ex. à vista R$ 200,00 e a prazo 4x de R$ 60,00 (total R$ 240,00).';
      }
    }

    function clearProductPrazoFields(prefix = 'new') {
      const parcelasInput = document.getElementById(prefix === 'new' ? 'newProdParcelasPrazo' : 'editProdParcelasPrazo');
      const valorParcelaInput = document.getElementById(prefix === 'new' ? 'newProdValorParcelaPrazo' : 'editProdValorParcelaPrazo');
      if (parcelasInput) parcelasInput.value = '';
      if (valorParcelaInput) valorParcelaInput.value = '';
      updateProductPrazoPreview(prefix);
    }

    function toggleQuickValidityFilter() {
      const sel = document.getElementById('filterValidadeSelect');
      if (!sel) return;
      if (sel.value === 'ALERTA_3M') {
        sel.value = '';
      } else {
        sel.value = 'ALERTA_3M';
      }
      loadProductsList();
    }

    function renderizarTabelaProdutosVg() {
      const tbody = document.getElementById('vgProductsTableBody');
      const footerSummary = document.getElementById('vgFooterSummary');
      if (!tbody) return;

      const searchRaw = (document.getElementById('searchVisaoGeralInput')?.value || '').trim();
      const searchVal = typeof normalizeSearchText === 'function'
        ? normalizeSearchText(searchRaw).trim()
        : searchRaw.toLowerCase();
      const nivelVal = document.getElementById('filterVisaoGeralNivelSelect')?.value || 'todos';
      const sortVal = document.getElementById('sortVisaoGeralSelect')?.value || 'recentes';

      let filtrados = (vgStockData.produtos || []).slice();

      // 1. Filtro por Categoria Selecionada
      if (vgSelectedCategoryId === 'SEM_CATEGORIA') {
        filtrados = filtrados.filter(p => !p.categoria_id);
      } else if (vgSelectedCategoryId !== 'ALL' && vgSelectedCategoryId) {
        filtrados = filtrados.filter(p => String(p.categoria_id) === String(vgSelectedCategoryId));
      }

      // 2. Filtro por Busca de Texto (Nome, Código ou Categoria - sem distinguir acentos/maiúsculas)
      if (searchVal) {
        filtrados = filtrados.filter(p => {
          const matchFn = typeof matchesSearchText === 'function'
            ? (txt) => matchesSearchText(txt, searchVal)
            : (txt) => String(txt || '').toLowerCase().includes(searchVal);
          const nomeMatch = p.nome && matchFn(p.nome);
          const idMatch = p.id && matchFn(p.id);
          const catMatch = p.categoria_nome && matchFn(p.categoria_nome);
          return nomeMatch || idMatch || catMatch;
        });
      }

      // 3. Filtro por Nível de Estoque / Validade
      if (nivelVal === 'com_estoque') {
        filtrados = filtrados.filter(p => (p.quantidade_estoque || 0) > 0);
      } else if (nivelVal === 'baixo_estoque') {
        filtrados = filtrados.filter(p => (p.quantidade_estoque || 0) > 0 && (p.quantidade_estoque || 0) <= 5);
      } else if (nivelVal === 'esgotado') {
        filtrados = filtrados.filter(p => (p.quantidade_estoque || 0) <= 0);
      } else if (nivelVal === 'validade_alerta') {
        filtrados = filtrados.filter(p => p.status_validade === 'VENCIDO' || p.status_validade === 'VENCENDO_3M');
      } else if (nivelVal === 'validade_vencido') {
        filtrados = filtrados.filter(p => p.status_validade === 'VENCIDO');
      }

      // 4. Ordenação
      if (sortVal === 'menor_estoque') {
        filtrados.sort((a, b) => (a.quantidade_estoque || 0) - (b.quantidade_estoque || 0));
      } else if (sortVal === 'maior_estoque') {
        filtrados.sort((a, b) => (b.quantidade_estoque || 0) - (a.quantidade_estoque || 0));
      } else if (sortVal === 'validade_proxima') {
        filtrados.sort((a, b) => {
          const va = a.data_validade || '9999-12-31';
          const vb = b.data_validade || '9999-12-31';
          return va.localeCompare(vb);
        });
      } else if (sortVal === 'nome_asc') {
        filtrados.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
      } else if (sortVal === 'maior_preco') {
        filtrados.sort((a, b) => (parseFloat(b.preco_venda) || 0) - (parseFloat(a.preco_venda) || 0));
      }

      tbody.innerHTML = '';

      if (filtrados.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="8" style="text-align: center; color: var(--text-muted); padding: 36px 16px;">
              <div style="font-size: 28px; margin-bottom: 8px;">${AppIcons.search}</div>
              <strong style="color: var(--text-main);">Nenhum produto encontrado com os filtros selecionados.</strong>
              <p style="font-size: 12.5px; margin-top: 4px; color: var(--text-muted);">Tente alterar a categoria ou o termo de pesquisa acima.</p>
            </td>
          </tr>
        `;
        if (footerSummary) {
          footerSummary.textContent = 'Exibindo 0 produtos com os filtros aplicados.';
        }
        return;
      }

      let totalPecasFiltradas = 0;

      filtrados.forEach(p => {
        const tr = document.createElement('tr');
        const estoque = p.quantidade_estoque !== undefined ? p.quantidade_estoque : 0;
        totalPecasFiltradas += estoque;

        let stockBadge = '';
        if (estoque <= 0) {
          stockBadge = `<span class="badge-stock badge-stock-low" aria-label="Esgotado: 0 unidades">${AppIcons.exclamation} 0</span>`;
        } else if (estoque <= 5) {
          stockBadge = `<span class="badge-stock badge-stock-low" style="background: var(--accent-yellow-light); color: var(--accent-yellow); border-color: var(--accent-yellow-border);" aria-label="Estoque baixo: ${estoque} unidades">${AppIcons.exclamation} ${estoque}</span>`;
        } else {
          stockBadge = `<span class="badge-stock badge-stock-ok" aria-label="${estoque} unidades">${estoque}</span>`;
        }

        const imgThumb = p.imagem_path
          ? `<img src="${escapeHtml(resolveImgSrc(p.imagem_path))}" class="product-img-thumb" alt="${escapeHtml(p.nome)}">`
          : `<div class="product-img-thumb">${AppIcons.package}</div>`;

        const precoVenda = parseFloat(p.preco_venda) || 0;
        const validadeCell = formatProductValidityBadge(p);

        tr.innerHTML = `
          <td style="text-align: center;">${imgThumb}</td>
          <td><code class="tabular-font" style="background: #faf6f2; color: var(--text-main); border: 1px solid var(--border-color); padding: 2px 6px; border-radius: 6px; font-weight: 700; font-size: 11.5px;">${escapeHtml(String(p.id))}</code></td>
          <td title="${escapeHtml(p.nome)}">
            <strong style="max-width: 280px; display: inline-block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: middle;">${escapeHtml(p.nome)}</strong>
          </td>
          <td>
            <span class="badge-category" style="cursor: pointer;" onclick="selecionarCategoriaVisaoGeral('${p.categoria_id || 'SEM_CATEGORIA'}')" title="Clique para filtrar apenas esta categoria">${escapeHtml(p.categoria_nome || 'Sem categoria')}</span>
          </td>
          <td style="text-align: center;">${stockBadge}</td>
          <td style="text-align: center;">${validadeCell}</td>
          <td style="text-align: right;">
            <strong class="tabular-font" style="color: var(--action-green);">R$ ${precoVenda.toFixed(2).replace('.', ',')}</strong>
            ${formatProductPrazoBadge(p)}
          </td>
          <td style="text-align: right;">
            <div style="display: inline-flex; gap: 4px;">
              <button class="btn-table-action" data-ui-action="abrirMovimentacaoEstoqueDeVg" data-ui-args="${escapeHtml(JSON.stringify([p.id]))}" title="Movimentar Estoque (Entrada/Saída)">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
              </button>
              <button class="btn-table-action" data-ui-action="abrirEdicaoProdutoDeVg" data-ui-args="${escapeHtml(JSON.stringify([p.id]))}" title="Editar Produto">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
              </button>
            </div>
          </td>
        `;
        tbody.appendChild(tr);
      });

      if (footerSummary) {
        let catNomeAtual = 'Todas as categorias';
        if (vgSelectedCategoryId === 'SEM_CATEGORIA') {
          catNomeAtual = 'Sem Categoria Definida';
        } else if (vgSelectedCategoryId !== 'ALL' && vgSelectedCategoryId) {
          const cFound = vgStockData.categorias?.find(c => String(c.categoria_id) === String(vgSelectedCategoryId));
          if (cFound) catNomeAtual = cFound.categoria_nome;
        }
        footerSummary.textContent = `Exibindo ${filtrados.length} produto(s) (${catNomeAtual}) • Total acumulado: ${totalPecasFiltradas} unidade(s) física(s) no recorte.`;
      }
    }

    function abrirMovimentacaoEstoqueDeVg(prodId) {
      const prod = vgStockData.produtos?.find(x => String(x.id) === String(prodId));
      const prodNome = prod ? prod.nome : '';
      fecharModalVisaoGeralEstoque();
      openStockModal(prodId, prodNome);
    }

    function abrirEdicaoProdutoDeVg(prodId) {
      fecharModalVisaoGeralEstoque();
      openEditProductModal(prodId);
    }

    function aplicarFiltroVisaoGeralNaTelaPrincipal() {
      const select = document.getElementById('filterCategorySelect');
      if (select) {
        if (vgSelectedCategoryId === 'ALL' || !vgSelectedCategoryId || vgSelectedCategoryId === 'SEM_CATEGORIA') {
          select.value = '';
        } else {
          select.value = vgSelectedCategoryId;
        }
      }
      fecharModalVisaoGeralEstoque();
      loadProductsList();
    }
