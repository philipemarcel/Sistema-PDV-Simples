    // ==========================================
    // MÓDULO 4: RELATÓRIOS AVANÇADOS & DASHBOARD
    // ==========================================
    let currentReportPeriod = 'hoje';
    let currentReportPage = 1;
    let customDataInicio = null;
    let customDataFim = null;
    let lastReportData = null;
    let activePromosList = [];

    async function fetchActivePromotions() {
      try {
        const res = await apiRequest('/api/promocoes');
        activePromosList = res.promocoes || [];
      } catch (err) {
        console.error('Falha ao sincronizar promoções ativas:', err);
      }
    }

    function calculateItemPromoDiscount(item) {
      if (!activePromosList || activePromosList.length === 0) return { descontoUnit: 0, promoNome: null };

      const now = new Date();
      let bestDiscount = 0;
      let appliedName = null;

      for (const p of activePromosList) {
        if (!p.ativo) continue;
        if (p.data_inicio && new Date(p.data_inicio) > now) continue;
        if (p.data_fim && new Date(p.data_fim) < now) continue;

        let matches = false;
        if (p.tipo_alvo === 'PRODUTO') {
          const ids = String(p.alvo_id).split(',').map(s => s.trim()).filter(Boolean);
          if (ids.includes(String(item.produto_id))) {
            matches = true;
          }
        } else if (p.tipo_alvo === 'CATEGORIA' && item.categoria_id && String(p.alvo_id) === String(item.categoria_id)) {
          matches = true;
        }

        if (matches) {
          let desc = 0;
          if (p.tipo_desconto === 'PORCENTAGEM') {
            desc = (item.preco_venda * p.valor_desconto) / 100;
          } else {
            desc = Math.min(item.preco_venda, p.valor_desconto);
          }
          if (desc > bestDiscount) {
            bestDiscount = desc;
            appliedName = p.nome;
          }
        }
      }
      return { descontoUnit: bestDiscount, promoNome: appliedName };
    }

    function setReportPeriod(periodo) {
      currentReportPeriod = periodo;
      customDataInicio = null;
      customDataFim = null;
      document.getElementById('repDataInicio').value = '';
      document.getElementById('repDataFim').value = '';
      currentReportPage = 1;

      document.getElementById('pillPeriodoHoje').classList.toggle('active', periodo === 'hoje');
      document.getElementById('pillPeriodoSemana').classList.toggle('active', periodo === 'semana');
      document.getElementById('pillPeriodoMes').classList.toggle('active', periodo === 'mes');

      loadReports(periodo, 1);
    }

    function applyCustomDateFilter() {
      const dInicio = document.getElementById('repDataInicio').value;
      const dFim = document.getElementById('repDataFim').value;
      if (!dInicio || !dFim) {
        showMessageModal('Selecione ambas as datas de início e fim para filtrar.');
        return;
      }
      if (dInicio > dFim) {
        showMessageModal('A data de início não pode ser posterior à data de fim.');
        return;
      }
      customDataInicio = dInicio;
      customDataFim = dFim;
      document.getElementById('pillPeriodoHoje').classList.remove('active');
      document.getElementById('pillPeriodoSemana').classList.remove('active');
      document.getElementById('pillPeriodoMes').classList.remove('active');

      currentReportPage = 1;
      loadReports(null, 1);
    }

    async function loadReports(periodo = 'hoje', page = 1) {
      currentReportPage = page;
      let url = `/api/relatorios/vendas?page=${page}&limit=50`;
      if (customDataInicio && customDataFim) {
        url += `&data_inicio=${customDataInicio}&data_fim=${customDataFim}`;
      } else {
        url += `&periodo=${periodo || currentReportPeriod}`;
      }

      try {
        const res = await apiRequest(url);
        lastReportData = res;

        // Atualiza Resumo de Fluxo de Estoque (Entradas & Saídas)
        loadStockFlowSummaryForReports(periodo, customDataInicio, customDataFim);

        // 1. Atualiza Fita de Conciliação e KPIs
        const m = res.metricas || {};
        let costNotice = document.getElementById('historicalCostNotice');
        if (!costNotice) {
          costNotice = document.createElement('div'); costNotice.id = 'historicalCostNotice';
          costNotice.className = 'alert hidden';
          document.getElementById('tabRelatoriosSection')?.prepend(costNotice);
        }
        costNotice.textContent = m.itens_custo_historico_estimado ? 'Este período inclui custos estimados de vendas antigas. O custo original desses itens não foi registrado.' : '';
        costNotice.classList.toggle('hidden',!m.itens_custo_historico_estimado);
        const totalBruto = m.total_bruto || 0;
        const totalDesc = m.total_desconto || 0;
        const totalAcr = m.total_acrescimo || 0;
        const totalAcrCartao = m.total_acrescimo_cartao || 0;
        const totalAcrLoja = m.total_acrescimo_loja || 0;
        const totalLiquido = m.total_liquido_real || 0;
        const totalEstornado = m.total_estornado || 0;
        const qtdVendas = m.quantidade_vendas || 0;
        const qtdEstornos = m.quantidade_estornos || 0;
        const qtdAcr = (res.detalhamento_total_bruto?.vendas_com_acrescimo || []).length;

        // Fita de Conciliação Financeira Dinâmica
        if (document.getElementById('stripTotalBruto')) {
          document.getElementById('stripTotalBruto').textContent = `R$ ${totalBruto.toFixed(2)}`;
          document.getElementById('stripTotalDescontos').textContent = `R$ ${totalDesc.toFixed(2)}`;
          document.getElementById('stripTotalAcrLoja').textContent = `+ R$ ${totalAcrLoja.toFixed(2)}`;
          document.getElementById('stripTotalLiquido').textContent = `R$ ${totalLiquido.toFixed(2)}`;
          document.getElementById('stripTotalTaxaCartao').textContent = `R$ ${totalAcrCartao.toFixed(2)}`;
        }

        // Card 1: Faturamento Líquido Real (Hero Metric)
        document.getElementById('repKpiFaturamentoLiquido').textContent = `R$ ${totalLiquido.toFixed(2)}`;
        document.getElementById('repKpiVendasCount').textContent = `${qtdVendas} ${qtdVendas === 1 ? 'venda concluída' : 'vendas concluídas'}`;

        const badgeTaxaCartao = document.getElementById('repKpiTaxaCartaoBadge');
        if (badgeTaxaCartao) {
          if (totalAcrCartao > 0) {
            badgeTaxaCartao.textContent = `Exclui R$ ${totalAcrCartao.toFixed(2)} de taxa maquininha`;
            badgeTaxaCartao.style.display = 'inline-flex';
          } else {
            badgeTaxaCartao.style.display = 'none';
          }
        }

        const badgeLiquido = document.getElementById('repKpiAcrescimoLiquidoBadge');
        if (badgeLiquido) {
          if (totalAcrLoja > 0) {
            badgeLiquido.textContent = `+ R$ ${totalAcrLoja.toFixed(2)} juros/prazo da loja`;
            badgeLiquido.style.display = 'inline-flex';
          } else {
            badgeLiquido.style.display = 'none';
          }
        }

        // Card 2: Total Bruto Faturado
        document.getElementById('repKpiTotalBruto').textContent = `R$ ${totalBruto.toFixed(2)}`;
        const descCountElem = document.getElementById('repKpiDescontosCount');
        if (descCountElem) {
          if (totalDesc > 0) {
            descCountElem.textContent = `Descontos: - R$ ${totalDesc.toFixed(2)}`;
            descCountElem.className = 'kpi-chip kpi-chip-amber';
          } else {
            descCountElem.textContent = `Sem descontos aplicados`;
            descCountElem.className = 'kpi-chip kpi-chip-gray';
          }
        }
        if (document.getElementById('repKpiAcrescimosSubtext')) {
          document.getElementById('repKpiAcrescimosSubtext').style.display = 'none';
        }

        // Card 3: Taxas & Acréscimos
        if (document.getElementById('repKpiTotalAcrescimo')) {
          document.getElementById('repKpiTotalAcrescimo').textContent = totalAcr > 0 ? `+ R$ ${totalAcr.toFixed(2)}` : `R$ 0,00`;
        }
        const subLoja = document.getElementById('repKpiAcrescimoLojaSubtext');
        const subCartao = document.getElementById('repKpiTaxaCartaoSubtext');
        const countAcrElem = document.getElementById('repKpiAcrescimosCount');

        if (totalAcrLoja > 0 || totalAcrCartao > 0) {
          if (subLoja) {
            subLoja.textContent = `Loja: + R$ ${totalAcrLoja.toFixed(2)}`;
            subLoja.style.display = totalAcrLoja > 0 ? 'inline-flex' : 'none';
          }
          if (subCartao) {
            subCartao.textContent = `Maquininha: R$ ${totalAcrCartao.toFixed(2)}`;
            subCartao.style.display = totalAcrCartao > 0 ? 'inline-flex' : 'none';
          }
          if (countAcrElem) {
            countAcrElem.textContent = `(${qtdAcr} venda${qtdAcr === 1 ? '' : 's'})`;
            countAcrElem.style.display = 'inline-flex';
          }
        } else {
          if (subLoja) subLoja.style.display = 'none';
          if (subCartao) subCartao.style.display = 'none';
          if (countAcrElem) {
            countAcrElem.textContent = 'Nenhum acréscimo';
            countAcrElem.style.display = 'inline-flex';
          }
        }

        // Card 4: Total Estornado
        document.getElementById('repKpiTotalEstornado').textContent = `R$ ${totalEstornado.toFixed(2)}`;
        const estCountElem = document.getElementById('repKpiEstornosCount');
        if (estCountElem) {
          if (qtdEstornos > 0) {
            estCountElem.textContent = `${qtdEstornos} ${qtdEstornos === 1 ? 'estorno auditado' : 'estornos auditados'}`;
            estCountElem.className = 'kpi-chip kpi-chip-red';
          } else {
            estCountElem.textContent = 'Nenhum estorno no período';
            estCountElem.className = 'kpi-chip kpi-chip-gray';
          }
        }

        // Card 5: Método Predominante
        const formatFriendlyPaymentMethod = (method) => {
          if (!method) return 'Sem Vendas';
          const map = {
            'CARTAO_CREDITO': 'Cartão de Crédito',
            'CARTAO_DEBITO': 'Cartão de Débito',
            'PIX': 'PIX',
            'DINHEIRO': 'Dinheiro',
            'CREDITO_LOJA': 'Crediário / Carnê',
            'MULTIPLO': 'Múltiplos Meios'
          };
          return map[method] || method;
        };

        const metodo = m.metodo_predominante;
        if (metodo && metodo.quantidade > 0) {
          document.getElementById('repKpiMetodoPredominante').textContent = formatFriendlyPaymentMethod(metodo.forma_pagamento);
          document.getElementById('repKpiMetodoDetalhe').textContent = `${metodo.quantidade} venda(s) • R$ ${metodo.valor_total.toFixed(2)}`;
        } else {
          document.getElementById('repKpiMetodoPredominante').textContent = 'Sem Vendas';
          document.getElementById('repKpiMetodoDetalhe').textContent = 'Nenhuma transação';
        }

        // Salva dados em memória para atualização em tempo real quando o usuário mudar o tema/cores
        window.lastLoadedReportsData = {
          graficos: res.graficos,
          metricas: m,
          vendas: res.vendas,
          paginacao: res.paginacao
        };

        // 2. Gráfico 1: Timeline de Vendas
        renderTimelineSvg(res.graficos?.timeline || []);

        // 3. Gráfico 2: Saída por Categorias e detalhamento
        const saidasCat = res.graficos?.saidas_por_categoria || [];
        renderCategoryCharts(saidasCat, m.total_liquido_real || 0);

        // 4. Tabela Geral de Vendas Paginada
        renderSalesTable(res.vendas || []);

        // 5. Paginação (50 por página)
        const pag = res.paginacao || { page: 1, total: 0, total_pages: 1 };
        document.getElementById('salesPaginationText').textContent =
          `Exibindo página ${pag.page} de ${pag.total_pages} (Total: ${pag.total} vendas registradas)`;
        document.getElementById('btnPrevSalesPage').disabled = (pag.page <= 1);
        document.getElementById('btnNextSalesPage').disabled = (pag.page >= pag.total_pages);

      } catch (err) {
        console.error('Erro ao carregar relatório:', err.message);
        showAlert('dashAlert', `Falha ao carregar relatórios: ${err.message}`);
      }
    }

    function changeReportPage(delta) {
      const newPage = currentReportPage + delta;
      if (newPage < 1) return;
      if (lastReportData && lastReportData.paginacao && newPage > lastReportData.paginacao.total_pages) return;
      loadReports(currentReportPeriod, newPage);
    }

    function renderTimelineSvg(data = []) {
      const container = document.getElementById('timelineChartContainer');
      if (!container) return;

      if (!data || data.length === 0) {
        container.innerHTML = `
          <div class="empty-report-box">
            <div class="empty-report-icon">${AppIcons.reports}</div>
            <div class="empty-report-title">Sem vendas registradas neste período</div>
            <div class="empty-report-desc">As movimentações do caixa e o gráfico de faturamento serão exibidos aqui assim que novas vendas forem concluídas.</div>
          </div>
        `;
        return;
      }

      const themePrimary = window.currentCustomization?.colors?.primary || '#d1998c';
      const themeHover = window.currentCustomization?.colors?.primaryHover || themePrimary;

      const rawMax = Math.max(...data.map(d => Number(d.total_valor) || 0), 10);
      const maxVal = Math.ceil(rawMax * 1.15);
      const svgWidth = 620;
      const svgHeight = 220;
      const padLeft = 56;
      const padRight = 24;
      const padTop = 24;
      const padBottom = 36;
      const plotWidth = svgWidth - padLeft - padRight;
      const plotHeight = svgHeight - padTop - padBottom;
      const baselineY = padTop + plotHeight;

      // 1. Linhas de Grade de Apoio e Rótulos Y
      const gridLevels = [0, maxVal * 0.33, maxVal * 0.66, maxVal];
      let gridLinesHtml = '';
      gridLevels.forEach((val, idx) => {
        const y = baselineY - (val / maxVal) * plotHeight;
        const isBottom = idx === 0;
        const dashAttr = isBottom ? '' : 'stroke-dasharray="3,3"';
        const displayVal = val >= 1000 ? `R$ ${(val / 1000).toFixed(1)}k` : `R$ ${Math.round(val)}`;
        gridLinesHtml += `
          <line x1="${padLeft}" y1="${y}" x2="${svgWidth - padRight}" y2="${y}" stroke="#f1e6e8" stroke-width="1" ${dashAttr} />
          <text x="${padLeft - 8}" y="${y + 3.5}" text-anchor="end" font-size="10" font-weight="700" fill="#9e858f">${displayVal}</text>
        `;
      });

      const count = data.length;

      // Se temos apenas 1 ponto de dado
      if (count === 1) {
        const item = data[0];
        const x = padLeft + plotWidth / 2;
        const barHeight = Math.max(8, (Number(item.total_valor || 0) / maxVal) * plotHeight);
        const y = baselineY - barHeight;

        container.innerHTML = `
          <svg viewBox="0 0 ${svgWidth} ${svgHeight}" preserveAspectRatio="none" style="width: 100%; height: 100%;">
            <defs>
              <linearGradient id="singleColGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${themePrimary}" stop-opacity="0.85"/>
                <stop offset="100%" stop-color="${themePrimary}" stop-opacity="0.15"/>
              </linearGradient>
            </defs>
            ${gridLinesHtml}
            <line x1="${x}" y1="${baselineY}" x2="${x}" y2="${y}" stroke="${themePrimary}" stroke-width="2" stroke-dasharray="4,4" />
            <rect x="${x - 18}" y="${y}" width="36" height="${barHeight}" rx="6" fill="url(#singleColGrad)" />
            <circle cx="${x}" cy="${y}" r="6" fill="#ffffff" stroke="${themePrimary}" stroke-width="3">
              <title>${item.tempo_label}: R$ ${Number(item.total_valor).toFixed(2)} (${item.total_vendas} venda(s))</title>
            </circle>
            <text x="${x}" y="${baselineY + 18}" text-anchor="middle" font-size="11" font-weight="700" fill="#725b65">${item.tempo_label}</text>
          </svg>
        `;
        return;
      }

      // Múltiplos pontos
      const points = data.map((item, idx) => {
        const x = padLeft + (idx / (count - 1)) * plotWidth;
        const val = Number(item.total_valor) || 0;
        const y = baselineY - (val / maxVal) * plotHeight;
        return { x, y, item, val };
      });

      // Cálculo de curva suave Monotone / Spline Bezier
      let curvePath = `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = i > 0 ? points[i - 1] : points[i];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = i < points.length - 2 ? points[i + 2] : p2;

        const cp1x = p1.x + (p2.x - p0.x) / 6;
        let cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        let cp2y = p2.y - (p3.y - p1.y) / 6;

        cp1y = Math.max(padTop, Math.min(baselineY, cp1y));
        cp2y = Math.max(padTop, Math.min(baselineY, cp2y));

        curvePath += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
      }

      const areaPath = `${curvePath} L ${points[points.length - 1].x.toFixed(1)},${baselineY} L ${points[0].x.toFixed(1)},${baselineY} Z`;

      let dotsHtml = '';
      let xLabelsHtml = '';
      const stepLabel = count > 14 ? Math.ceil(count / 7) : (count > 8 ? 2 : 1);

      points.forEach((pt, idx) => {
        const isHoverLast = idx === points.length - 1;
        const circleRadius = isHoverLast ? 5.5 : 4.5;
        const circleFill = isHoverLast ? themePrimary : '#ffffff';
        const circleStroke = isHoverLast ? '#ffffff' : themePrimary;

        dotsHtml += `
          <g class="chart-point-group" style="cursor: pointer;">
            <title>${pt.item.tempo_label}: R$ ${pt.val.toFixed(2)} (${pt.item.total_vendas} venda(s))</title>
            <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${circleRadius}" fill="${circleFill}" stroke="${circleStroke}" stroke-width="2.5" />
          </g>
        `;

        if (idx % stepLabel === 0 || idx === points.length - 1) {
          xLabelsHtml += `
            <text x="${pt.x.toFixed(1)}" y="${baselineY + 18}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#725b65">${pt.item.tempo_label}</text>
          `;
        }
      });

      container.innerHTML = `
        <svg viewBox="0 0 ${svgWidth} ${svgHeight}" preserveAspectRatio="none" style="width: 100%; height: 100%;">
          <defs>
            <linearGradient id="timelineAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${themePrimary}" stop-opacity="0.38" />
              <stop offset="100%" stop-color="${themePrimary}" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          ${gridLinesHtml}
          <path d="${areaPath}" fill="url(#timelineAreaGrad)" />
          <path d="${curvePath}" fill="none" stroke="${themePrimary}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
          ${dotsHtml}
          ${xLabelsHtml}
        </svg>
      `;
    }

    function renderCategoryCharts(categories = [], totalLiquido = 0) {
      const barsContainer = document.getElementById('categoryBarsContainer');
      const detailedGrid = document.getElementById('categoryDetailedGrid');
      document.getElementById('repTotalCategoriasCount').textContent = `${categories.length} departamento(s)`;

      if (!barsContainer || !detailedGrid) return;

      if (!categories || categories.length === 0) {
        barsContainer.innerHTML = `
          <div class="empty-report-box" style="min-height: 180px;">
            <div class="empty-report-icon">${AppIcons.tag}</div>
            <div class="empty-report-title">Nenhuma saída por departamento</div>
            <div class="empty-report-desc">A participação percentual e faturamento por categoria aparecerão aqui quando houver vendas no período.</div>
          </div>
        `;
        detailedGrid.innerHTML = `
          <div class="empty-report-box" style="grid-column: 1 / -1; min-height: 140px; padding: 28px 16px;">
            <div class="empty-report-icon">${AppIcons.package}</div>
            <div class="empty-report-title">Nenhum demonstrativo consolidado</div>
            <div class="empty-report-desc">Não foram registradas saídas de produtos no período selecionado.</div>
          </div>
        `;
        return;
      }

      const themePrimary = window.currentCustomization?.colors?.primary || '#d1998c';
      const themeHover = window.currentCustomization?.colors?.primaryHover || themePrimary;
      const themeText = window.currentCustomization?.colors?.primaryText || themePrimary;

      const palette = [
        { bg: `linear-gradient(90deg, ${themePrimary}, ${themeHover})`, text: themeText },
        { bg: `linear-gradient(90deg, ${themeHover}, ${hexToRgba(themePrimary, 0.45)})`, text: themeText },
        { bg: 'linear-gradient(90deg, #10b981, #34d399)', text: '#059669' },
        { bg: 'linear-gradient(90deg, #8b5cf6, #a78bfa)', text: '#7c3aed' },
        { bg: 'linear-gradient(90deg, #f59e0b, #fbbf24)', text: '#d97706' }
      ];

      // 1. Barras horizontais no Gráfico de Participação
      barsContainer.innerHTML = '';
      categories.forEach((cat, idx) => {
        const color = palette[idx % palette.length];
        const pct = totalLiquido > 0 ? Math.min(100, (cat.faturamento_categoria / totalLiquido) * 100).toFixed(1) : 0;

        const itemEl = document.createElement('div');
        itemEl.className = 'category-bar-item';
        itemEl.innerHTML = `
          <div class="category-bar-header">
            ${AppIcons.tag} ${escapeHtml(cat.categoria_nome)} <strong style="color: var(--text-muted); font-size: 12px;">(${cat.total_itens} un saídas)</strong></span>
            <span style="color: ${color.text}; font-weight: 800;">R$ ${cat.faturamento_categoria.toFixed(2)} (${pct}%)</span>
          </div>
          <div class="category-bar-track">
            <div class="category-bar-fill" style="width: ${pct}%; background: ${color.bg};"></div>
          </div>
        `;
        barsContainer.appendChild(itemEl);
      });

      // 2. Demonstrativo Geral de Saídas por Categoria & Top Produtos
      detailedGrid.innerHTML = '';
      categories.forEach((cat, idx) => {
        const color = palette[idx % palette.length];
        const ticketMedioCat = cat.total_itens > 0 ? (cat.faturamento_categoria / cat.total_itens).toFixed(2) : '0.00';

        let topItemsHtml = '';
        if (cat.principais_produtos && cat.principais_produtos.length > 0) {
          cat.principais_produtos.forEach((prod, pIdx) => {
            topItemsHtml += `
              <div class="category-top-item-row">
                <div>
                  <strong style="color: #0f172a;">${pIdx + 1}. ${escapeHtml(prod.produto_nome)}</strong>
                  <div style="font-size: 11px; color: var(--text-muted);">Código: ${escapeHtml(prod.produto_id)}</div>
                </div>
                <div style="text-align: right;">
                  <strong style="color: #059669;">${prod.quantidade_vendida} un</strong>
                  <div style="font-size: 11px; color: var(--text-muted);">R$ ${prod.valor_arrecadado.toFixed(2)}</div>
                </div>
              </div>
            `;
          });
        } else {
          topItemsHtml = '<div style="font-size: 12px; color: var(--text-muted); padding: 8px 0;">Nenhum produto com saída consolidada.</div>';
        }

        const card = document.createElement('div');
        card.className = 'category-card';
        card.innerHTML = `
          <div class="category-card-top">
            <h4>${AppIcons.tag} ${escapeHtml(cat.categoria_nome)}</h4>
            <span class="badge-category" style="background: #f1f5f9; font-weight: 800;">${cat.total_itens} un no geral</span>
          </div>

          <div class="category-card-metrics">
            <div class="category-mini-metric">
              <span>Total Faturado</span>
              <strong style="color: ${color.text};">R$ ${cat.faturamento_categoria.toFixed(2)}</strong>
            </div>
            <div class="category-mini-metric">
              <span>Preço Médio / Un</span>
              <strong>R$ ${ticketMedioCat}</strong>
            </div>
          </div>

          <div class="category-top-products">
            <h5>Principais Saídas da Categoria</h5>
            ${topItemsHtml}
          </div>
        `;
        detailedGrid.appendChild(card);
      });
    }

    function renderSalesTable(sales = []) {
      const tbody = document.getElementById('salesTableBody');
      if (!tbody) return;
      tbody.innerHTML = '';

      if (sales.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="9" style="text-align: center; color: var(--text-muted); padding: 40px 20px;">
              <div class="empty-report-icon" style="margin: 0 auto 10px auto;">${AppIcons.receipt}</div>
              <div class="empty-report-title">Nenhuma venda encontrada</div>
              <div class="empty-report-desc" style="margin: 0 auto;">Não há registros de saídas ou movimentações para o período e filtros selecionados.</div>
            </td>
          </tr>
        `;
        return;
      }

      sales.forEach(v => {
        const isEstornada = v.status === 'ESTORNADA';
        const dataFormatada = parseSqliteDate(v.criado_em).toLocaleString('pt-BR');

        let actionButtons = `
          <button class="btn-table-action" onclick="openSaleDetails(${v.id})" title="Ver Comprovante Completo">
            <svg class="ui-icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg></button>
        `;

        if (!isEstornada && currentUser && currentUser.cargo === 'ADMIN') {
          actionButtons += `
            <button class="btn-table-action" onclick="openRefundModal(${v.id}, ${v.total_liquido}, '${v.forma_pagamento}')" style="color: var(--danger-red); border-color: #fecaca; background: #fff;" title="Estornar com Sudo Mode">
              <svg class="ui-icon" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg> Estornar
            </button>
          `;
        }

        const parcelasText = v.parcelas > 1 ? ` (${v.parcelas}x)` : '';

        let formaPagamentoCellHtml = '';
        if (v.forma_pagamento === 'MULTIPLO') {
          let itensDetalheHtml = '';
          if (Array.isArray(v.pagamentos) && v.pagamentos.length > 0) {
            const itensList = v.pagamentos.map(p => {
              let label = p.forma_pagamento;
              let icon = AppIcons.card;
              if (p.forma_pagamento === 'DINHEIRO') { label = 'Dinheiro'; icon = AppIcons.cash; }
              else if (p.forma_pagamento === 'PIX') { label = 'PIX'; icon = AppIcons.pix; }
              else if (p.forma_pagamento === 'CARTAO_DEBITO') { label = 'Débito'; icon = AppIcons.card; }
              else if (p.forma_pagamento === 'CARTAO_CREDITO') { label = 'Crédito'; icon = AppIcons.card; }
              else if (p.forma_pagamento === 'CREDITO_LOJA') { label = 'Crediário'; icon = AppIcons.receipt; }
              const pParc = p.parcelas && p.parcelas > 1 ? ` (${p.parcelas}x)` : '';
              return `
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 11px; margin-bottom: 2px;">
                  <span>${icon} ${label}${pParc}:</span>
                  <strong style="color: #0f172a; font-family: 'JetBrains Mono', monospace;">R$ ${parseFloat(p.valor).toFixed(2)}</strong>
                </div>
              `;
            }).join('');

            itensDetalheHtml = `
              <div style="margin-top: 6px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; box-shadow: 0 1px 2px rgba(0,0,0,0.03); min-width: 170px;">
                ${itensList}
              </div>
            `;
          }
          formaPagamentoCellHtml = `
            <div style="display: flex; flex-direction: column; align-items: flex-start;">
              <span class="badge-payment" style="background: #fdf4ff; color: #9333ea; border: 1px solid #f0abfc; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg> MÚLTIPLO${parcelasText}
              </span>
              ${itensDetalheHtml}
            </div>
          `;
        } else {
          let badgeStyle = 'background: #f8fafc; color: #334155; border: 1px solid #e2e8f0;';
          let badgeIcon = AppIcons.card;
          let labelText = v.forma_pagamento;

          if (v.forma_pagamento === 'DINHEIRO') {
            badgeStyle = 'background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0;';
            badgeIcon = AppIcons.cash;
            labelText = 'Dinheiro';
          } else if (v.forma_pagamento === 'PIX') {
            badgeStyle = 'background: #f0fdfa; color: #0f766e; border: 1px solid #99f6e4;';
            badgeIcon = AppIcons.pix;
            labelText = 'PIX';
          } else if (v.forma_pagamento === 'CARTAO_CREDITO' || v.forma_pagamento === 'CREDITO') {
            badgeStyle = 'background: #f0f9ff; color: #0369a1; border: 1px solid #bae6fd;';
            badgeIcon = AppIcons.card;
            labelText = 'Crédito';
          } else if (v.forma_pagamento === 'CARTAO_DEBITO' || v.forma_pagamento === 'DEBITO') {
            badgeStyle = 'background: #eef2ff; color: #4338ca; border: 1px solid #c7d2fe;';
            badgeIcon = AppIcons.card;
            labelText = 'Débito';
          } else if (v.forma_pagamento === 'CREDITO_LOJA') {
            badgeStyle = 'background: #fefce8; color: #854d0e; border: 1px solid #fef08a;';
            badgeIcon = AppIcons.receipt;
            labelText = 'Crediário';
          }

          formaPagamentoCellHtml = `<span class="badge-payment" style="${badgeStyle}">${badgeIcon} ${labelText}${parcelasText}</span>`;
        }

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td class="price-tabular"><strong style="color: var(--primary-rose-text);">#${v.id}</strong></td>
          <td><span style="font-size: 12.5px; color: var(--text-muted);">${dataFormatada}</span></td>
          <td>
            <strong>${escapeHtml(v.operador_nome || 'Caixa')}</strong>
            ${v.cliente_nome ? `<br><span style="font-size: 11px; color: var(--primary-rose-text); font-weight: 600; display: inline-flex; align-items: center; gap: 3px;" title="Cliente: ${escapeHtml(v.cliente_nome)}"><svg class="ui-icon" style="width: 12px; height: 12px;" viewBox="0 0 24 24"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> ${escapeHtml(v.cliente_nome)}</span>` : ''}
          </td>
          <td>${formaPagamentoCellHtml}</td>
          <td class="price-tabular">R$ ${parseFloat(v.total_bruto).toFixed(2)}</td>
          <td class="price-tabular" style="color: ${v.total_desconto > 0 ? 'var(--danger-red)' : 'var(--text-muted)'}; font-weight: ${v.total_desconto > 0 ? '700' : '500'};">
            ${v.total_desconto > 0 ? `- R$ ${parseFloat(v.total_desconto).toFixed(2)}` : 'R$ 0,00'}
          </td>
          <td class="price-tabular" style="color: ${v.total_acrescimo > 0 ? '#059669' : 'var(--text-muted)'}; font-weight: ${v.total_acrescimo > 0 ? '700' : '500'};">
            ${(() => {
            if ((v.total_acrescimo || 0) <= 0) return 'R$ 0,00';
            const acCartao = parseFloat(v.acrescimo_cartao || 0);
            const acLoja = parseFloat(v.acrescimo_loja || 0);
            if (acCartao > 0 && acLoja > 0) {
              return `+ R$ ${parseFloat(v.total_acrescimo).toFixed(2)}<br><span style="font-size: 10px; color: #059669; font-weight: 600;">Loja: +${acLoja.toFixed(2)}</span><br><span style="font-size: 10px; color: #64748b; font-weight: 600;">Cartão: +${acCartao.toFixed(2)}</span>`;
            } else if (acCartao > 0) {
              return `+ R$ ${acCartao.toFixed(2)}<br><span style="font-size: 10px; color: #64748b; font-weight: 600;">(Taxa Cartão)</span>`;
            } else if (acLoja > 0) {
              return `+ R$ ${acLoja.toFixed(2)}<br><span style="font-size: 10px; color: #059669; font-weight: 600;">(Acrésc. Loja)</span>`;
            }
            return `+ R$ ${parseFloat(v.total_acrescimo).toFixed(2)}`;
          })()}
          </td>
          <td class="price-tabular">
            ${(() => {
            const acCartao = parseFloat(v.acrescimo_cartao || 0);
            const liqLoja = v.liquido_loja !== undefined ? v.liquido_loja : (v.total_bruto - v.total_desconto + (v.acrescimo_loja || 0));
            if (acCartao > 0) {
              return `
                  <strong style="color: ${isEstornada ? '#dc2626; text-decoration: line-through;' : '#059669'}; font-size: 14px;" title="Receita Líquida Real da Loja: R$ ${parseFloat(liqLoja).toFixed(2)}">R$ ${parseFloat(liqLoja).toFixed(2)}</strong>
                  <br><span style="font-size: 10.5px; color: #64748b;" title="Valor total transacionado pago pelo cliente">(Pago: R$ ${parseFloat(v.total_liquido).toFixed(2)})</span>
                  ${isEstornada ? `<br><span style="font-size: 10px; color: #dc2626; font-weight: 700; background: #fee2e2; padding: 1px 5px; border-radius: 4px; border: 1px solid #fca5a5;">ESTORNADA</span>` : ''}
                `;
            }
            return `
                <strong style="color: ${isEstornada ? '#dc2626; text-decoration: line-through;' : '#059669'}; font-size: 14px;">R$ ${parseFloat(v.total_liquido).toFixed(2)}</strong>
                ${isEstornada ? `<br><span style="font-size: 10px; color: #dc2626; font-weight: 700; background: #fee2e2; padding: 1px 5px; border-radius: 4px; border: 1px solid #fca5a5;">ESTORNADA</span>` : ''}
              `;
          })()}
          </td>
          <td style="text-align: right;">
            <div style="display: inline-flex; gap: 6px;">
              ${actionButtons}
            </div>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }

    // Modal de Estorno (Sudo Mode)
    function openRefundModal(vendaId, valorLiquido, formaPagamento) {
      hideAlert('refundAlert');
      document.getElementById('sudoRefundForm').reset();
      document.getElementById('refundSaleId').value = vendaId;
      document.getElementById('refundSaleIdLabel').textContent = `#${vendaId}`;
      document.getElementById('refundSaleValueLabel').textContent = `R$ ${parseFloat(valorLiquido).toFixed(2)} (${formaPagamento})`;
      document.getElementById('sudoRefundModal').classList.remove('hidden');
    }

    document.getElementById('sudoRefundForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert('refundAlert');
      const vendaId = document.getElementById('refundSaleId').value;
      const motivo = document.getElementById('refundMotivo').value.trim();
      const senhaAdminAtual = document.getElementById('refundAdminPassword').value;

      try {
        const res = await apiRequest(`/api/vendas/${vendaId}/estorno`, {
          method: 'POST',
          body: { motivo, senhaAdminAtual }
        });
        closeModal('sudoRefundModal');
        showAlert('dashAlert', `Venda #${vendaId} estornada com sucesso! Itens devolvidos ao estoque.`, true);
        loadReports(currentReportPeriod, currentReportPage);
        loadProductsList();
        if (typeof loadDashboardMetrics === 'function') loadDashboardMetrics(true).catch(() => { });
      } catch (err) {
        showAlert('refundAlert', err.message);
      }
    });

    // Detalhes da Venda
    async function openSaleDetails(vendaId) {
      try {
        const res = await apiRequest(`/api/vendas/${vendaId}`);
        const v = res.venda;
        if (!v) return;

        document.getElementById('saleDetailsModalTitle').textContent = `Comprovante da Venda #${v.id}`;
        document.getElementById('saleDetailsModalSubtitle').textContent = `Emitido em ${parseSqliteDate(v.criado_em).toLocaleString('pt-BR')}`;

        let refundAlertHtml = '';
        if (v.status === 'ESTORNADA' && v.estorno) {
          refundAlertHtml = `
            <div style="background: #fef2f2; border: 1.5px solid #fecaca; border-radius: 12px; padding: 14px; margin-bottom: 18px; color: #991b1b; font-size: 13px;">
              <svg class="ui-icon" viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg> <strong>Venda Estornada:</strong> Reembolso de <strong>R$ ${v.estorno.valor_estornado.toFixed(2)}</strong> realizado por <strong>${escapeHtml(v.estorno.admin_nome || 'Admin')}</strong> em ${parseSqliteDate(v.estorno.criado_em).toLocaleString('pt-BR')}.
              <div style="margin-top: 4px;"><em>Motivo: "${escapeHtml(v.estorno.motivo)}"</em></div>
            </div>
          `;
        }

        let itemsHtml = '';
        (v.itens || []).forEach(it => {
          const nomeItem = it.nome || it.produto_nome || 'Produto';
          const thumb = it.imagem_path
            ? `<img src="${escapeHtml(resolveImgSrc(it.imagem_path))}" style="width: 32px; height: 32px; border-radius: 6px; object-fit: cover; border: 1px solid var(--border-color);" alt="${escapeHtml(nomeItem)}">`
            : `<span style="font-size: 16px; color: var(--text-light);">${AppIcons.package}</span>`;

          itemsHtml += `
            <tr style="border-bottom: 1px solid var(--border-color);">
              <td style="padding: 10px 12px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                  ${thumb}
                  <div>
                    <strong style="color: #0f172a;">${escapeHtml(nomeItem)}</strong><br>
                    <span style="font-size: 11px; color: var(--text-muted);">Cód.: ${escapeHtml(it.produto_id)}</span>
                  </div>
                </div>
              </td>
              <td style="padding: 10px 12px; text-align: center; font-weight: 600;">${it.quantidade} un</td>
              <td style="padding: 10px 12px;">R$ ${parseFloat(it.preco_unitario).toFixed(2)}</td>
              <td style="padding: 10px 12px; color: #d97706;">- R$ ${parseFloat(it.desconto_aplicado || 0).toFixed(2)}</td>
              <td style="padding: 10px 12px; text-align: right;"><strong style="color: #059669;">R$ ${parseFloat(it.subtotal).toFixed(2)}</strong></td>
            </tr>
          `;
        });

        let descPagamentoModal = v.forma_pagamento;
        if (v.forma_pagamento === 'PIX') {
          descPagamentoModal = v.parcelas > 1 || v.pagamentos?.some(p => p.a_prazo === 1) ? `PIX A Prazo (${v.parcelas}x)` : 'PIX À Vista';
        } else if (v.forma_pagamento === 'CARTAO_CREDITO') {
          descPagamentoModal = v.parcelas > 1 ? `Cartão Crédito (${v.parcelas}x)` : 'Cartão Crédito (À Vista)';
        } else if (v.forma_pagamento === 'CARTAO_DEBITO') {
          descPagamentoModal = 'Cartão de Débito';
        } else if (v.forma_pagamento === 'DINHEIRO') {
          descPagamentoModal = 'Dinheiro em Espécie';
        } else if (v.forma_pagamento === 'CREDITO_LOJA') {
          descPagamentoModal = `Crediário da Loja (${v.parcelas}x)`;
        } else if (v.forma_pagamento === 'MULTIPLO') {
          descPagamentoModal = `${AppIcons.multiplo} Múltiplos Pagamentos${v.parcelas > 1 ? ` (${v.parcelas}x)` : ''}`;
        }

        let multiploDetalhesModalHtml = '';
        if (v.forma_pagamento === 'MULTIPLO' && Array.isArray(v.pagamentos) && v.pagamentos.length > 0) {
          const rowsPagto = v.pagamentos.map(p => {
            let label = p.forma_pagamento;
            let icon = AppIcons.card;
            if (p.forma_pagamento === 'DINHEIRO') { label = 'Dinheiro em Espécie'; icon = AppIcons.cash; }
            else if (p.forma_pagamento === 'PIX') { label = p.a_prazo === 1 ? 'PIX a prazo' : 'PIX'; icon = AppIcons.pix; }
            else if (p.forma_pagamento === 'CARTAO_DEBITO') { label = 'Cartão de Débito'; icon = AppIcons.card; }
            else if (p.forma_pagamento === 'CARTAO_CREDITO') { label = 'Cartão de Crédito'; icon = AppIcons.card; }
            else if (p.forma_pagamento === 'CREDITO_LOJA') { label = 'Crediário / Carnê'; icon = AppIcons.receipt; }
            const pParc = p.parcelas && p.parcelas > 1 ? ` (${p.parcelas}x)` : '';
            return `
              <div style="display: flex; justify-content: space-between; align-items: center; background: #ffffff; border: 1px solid var(--border-color); padding: 7px 12px; border-radius: 8px;">
                <span>${icon} <strong>${label}</strong>${pParc}</span>
                <strong style="color: #059669; font-size: 13px;">R$ ${parseFloat(p.valor).toFixed(2)}</strong>
              </div>
            `;
          }).join('');

          multiploDetalhesModalHtml = `
            <div style="margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--border-color);">
              <div style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-bottom: 6px;">
                Detalhamento dos Valores e Métodos Utilizados:
              </div>
              <div style="display: flex; flex-direction: column; gap: 5px;">
                ${rowsPagto}
              </div>
            </div>
          `;
        }

        const apelidoClienteFmt = v.cliente_apelido ? ` <span style="color: var(--text-muted); font-size: 11px;">(@${v.cliente_apelido})</span>` : '';
        const cpfClienteFmt = v.cliente_cpf ? `CPF: ${v.cliente_cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')}` : '';
        const telClienteFmt = v.cliente_telefone ? `Tel: ${v.cliente_telefone}` : '';
        const metaClienteFmt = [cpfClienteFmt, telClienteFmt].filter(Boolean).join(' • ');

        const detailsHtml = `
          ${refundAlertHtml}
          <div style="background: #f8fafc; border: 1px solid var(--border-color); border-radius: 12px; padding: 16px; margin-bottom: 18px; font-size: 13px; line-height: 1.8;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid var(--border-color);">
              <span style="color: var(--text-muted); display: inline-flex; align-items: center; gap: 5px;">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> Cliente:
              </span>
              <div style="text-align: right;">
                ${v.cliente_nome
            ? `<strong style="color: #0f172a; font-size: 14px;">${escapeHtml(v.cliente_nome)}</strong>${apelidoClienteFmt}${metaClienteFmt ? `<div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">${metaClienteFmt}</div>` : ''}`
            : '<span style="color: var(--text-muted); font-style: italic;">Consumidor Final (Não identificado)</span>'}
              </div>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="color: var(--text-muted);">Operador Responsável:</span>
              <strong>${escapeHtml(v.operador_nome || 'Operador')}</strong>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="color: var(--text-muted);">Forma de Pagamento:</span>
              <strong>${descPagamentoModal}</strong>
            </div>
            ${multiploDetalhesModalHtml}
            ${v.troco > 0 ? `<div style="display: flex; justify-content: space-between;"><span style="color: var(--text-muted);">Troco Devolvido:</span><strong>R$ ${v.troco.toFixed(2)}</strong></div>` : ''}
            <div style="display: flex; justify-content: space-between; border-top: 1px dashed var(--border-color); margin-top: 8px; padding-top: 8px;">
              <span style="color: var(--text-muted);">Total Bruto:</span>
              <span>R$ ${parseFloat(v.total_bruto).toFixed(2)}</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="color: var(--text-muted);">Descontos Promocionais:</span>
              <span style="color: #d97706;">- R$ ${parseFloat(v.total_desconto).toFixed(2)}</span>
            </div>
            ${(() => {
            let acrHtml = '';
            const acLoja = parseFloat(v.acrescimo_loja || 0);
            const acCartao = parseFloat(v.acrescimo_cartao || 0);
            if (acLoja > 0) {
              acrHtml += `<div style="display: flex; justify-content: space-between;"><span style="color: var(--text-muted);">Acréscimo Loja / Crediário:</span><span style="color: #059669; font-weight: 700;">+ R$ ${acLoja.toFixed(2)}</span></div>`;
            }
            if (acCartao > 0) {
              acrHtml += `<div style="display: flex; justify-content: space-between;"><span style="color: var(--text-muted);">Taxa de Cartão Repassada (Maquininha):</span><span style="color: #64748b; font-weight: 700;">+ R$ ${acCartao.toFixed(2)}</span></div>`;
            } else if (v.total_acrescimo > 0 && acLoja === 0 && acCartao === 0) {
              acrHtml += `<div style="display: flex; justify-content: space-between;"><span style="color: var(--text-muted);">Acréscimo a Prazo:</span><span style="color: #0284c7; font-weight: 700;">+ R$ ${parseFloat(v.total_acrescimo).toFixed(2)}</span></div>`;
            }
            return acrHtml;
          })()}
            ${(() => {
            const acCartao = parseFloat(v.acrescimo_cartao || 0);
            const liqLoja = v.liquido_loja !== undefined ? v.liquido_loja : (v.total_bruto - v.total_desconto + (v.acrescimo_loja || 0));
            if (acCartao > 0) {
              return `
                  <div style="display: flex; justify-content: space-between; font-size: 14px; margin-top: 4px; border-top: 1px dashed var(--border-color); padding-top: 4px;">
                    <span style="color: var(--text-muted);">Total Pago pelo Cliente:</span>
                    <strong style="color: #0f172a;">R$ ${parseFloat(v.total_liquido).toFixed(2)}</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between; font-size: 15px; margin-top: 2px;">
                    <span style="color: #065f46; font-weight: 600;">Receita Líquida da Loja:</span>
                    <strong style="color: #059669;">R$ ${parseFloat(liqLoja).toFixed(2)}</strong>
                  </div>
                `;
            }
            return `
                <div style="display: flex; justify-content: space-between; font-size: 16px; margin-top: 4px; border-top: 1px dashed var(--border-color); padding-top: 4px;">
                  <strong>Total Líquido:</strong>
                  <strong style="color: #059669;">R$ ${parseFloat(v.total_liquido).toFixed(2)}</strong>
                </div>
              `;
          })()}
          </div>

          <h5 style="font-size: 13px; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-bottom: 10px;">Itens da Venda</h5>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
            <thead>
              <tr style="background: #f1f5f9; text-transform: uppercase; font-size: 11px; color: var(--text-muted);">
                <th style="padding: 8px 12px; text-align: left;">Item</th>
                <th style="padding: 8px 12px; text-align: center;">Qtd</th>
                <th style="padding: 8px 12px; text-align: left;">Unitário</th>
                <th style="padding: 8px 12px; text-align: left;">Desconto</th>
                <th style="padding: 8px 12px; text-align: right;">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>
        `;

        document.getElementById('saleDetailsContent').innerHTML = detailsHtml;
        document.getElementById('saleDetailsModal').classList.remove('hidden');
      } catch (err) {
        showMessageModal('Erro ao carregar detalhes da venda: ' + err.message);
      }
    }

    // ==========================================
    // MODAIS DE DRILL-DOWN DOS INDICADORES DE RELATÓRIO
    // ==========================================
    // ==========================================
    // MODAIS DE DRILL-DOWN DOS INDICADORES DE RELATÓRIO
    // ==========================================

    // --- MODAL DE RECEITA LÍQUIDA REAL (CMV & MARGENS) ---
    let currentCvTab = 'produtos';
    let currentCvSearch = '';

    function switchCvTab(tab) {
      currentCvTab = tab;
      const btnProd = document.getElementById('btnCvTabProdutos');
      const btnCat = document.getElementById('btnCvTabCategorias');
      const btnPag = document.getElementById('btnCvTabPagamentos');
      const viewProd = document.getElementById('cvViewProdutos');
      const viewCat = document.getElementById('cvViewCategorias');
      const viewPag = document.getElementById('cvViewPagamentos');
      const searchWrap = document.getElementById('cvSearchWrap');

      if (btnProd) {
        btnProd.style.background = tab === 'produtos' ? '#ecfdf5' : '';
        btnProd.style.borderColor = tab === 'produtos' ? '#a7f3d0' : '';
        btnProd.style.color = tab === 'produtos' ? '#065f46' : '';
        btnProd.style.fontWeight = tab === 'produtos' ? '700' : '500';
      }
      if (btnCat) {
        btnCat.style.background = tab === 'categorias' ? '#ecfdf5' : '';
        btnCat.style.borderColor = tab === 'categorias' ? '#a7f3d0' : '';
        btnCat.style.color = tab === 'categorias' ? '#065f46' : '';
        btnCat.style.fontWeight = tab === 'categorias' ? '700' : '500';
      }
      if (btnPag) {
        btnPag.style.background = tab === 'pagamentos' ? '#ecfdf5' : '';
        btnPag.style.borderColor = tab === 'pagamentos' ? '#a7f3d0' : '';
        btnPag.style.color = tab === 'pagamentos' ? '#065f46' : '';
        btnPag.style.fontWeight = tab === 'pagamentos' ? '700' : '500';
      }

      if (viewProd) viewProd.classList.toggle('hidden', tab !== 'produtos');
      if (viewCat) viewCat.classList.toggle('hidden', tab !== 'categorias');
      if (viewPag) viewPag.classList.toggle('hidden', tab !== 'pagamentos');
      if (searchWrap) searchWrap.style.display = tab === 'produtos' ? 'flex' : 'none';
    }

    function filterCvProducts(query) {
      currentCvSearch = (query || '').toLowerCase().trim();
      renderCvProductsTable();
    }

    function renderCvProductsTable() {
      if (!lastReportData || !lastReportData.detalhamento_custo_venda) return;
      const cv = lastReportData.detalhamento_custo_venda;
      const tbody = document.getElementById('cvModalTableBody');
      if (!tbody) return;

      let produtos = cv.produtos || [];
      if (currentCvSearch) {
        produtos = produtos.filter(p =>
          (p.produto_nome && p.produto_nome.toLowerCase().includes(currentCvSearch)) ||
          (p.produto_id && String(p.produto_id).toLowerCase().includes(currentCvSearch)) ||
          (p.categoria_nome && p.categoria_nome.toLowerCase().includes(currentCvSearch))
        );
      }

      if (produtos.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="8" style="padding: 30px; text-align: center; color: var(--text-muted);">
              ${currentCvSearch ? 'Nenhum produto encontrado para a busca.' : 'Nenhum produto vendido no período selecionado.'}
            </td>
          </tr>
        `;
        return;
      }

      let html = '';
      produtos.forEach(p => {
        const thumb = p.imagem_path
          ? `<img src="${escapeHtml(resolveImgSrc(p.imagem_path))}" style="width: 32px; height: 32px; border-radius: 6px; object-fit: cover; border: 1px solid var(--border-color);" alt="${escapeHtml(p.produto_nome)}">`
          : `<span style="font-size: 18px; color: var(--text-light);">${AppIcons.package}</span>`;

        const lucroColor = p.lucro_bruto_real >= 0 ? '#059669' : '#dc2626';
        const margemBadgeBg = p.margem_lucro_pct >= 20 ? '#ecfdf5' : (p.margem_lucro_pct > 0 ? '#fffbeb' : '#fef2f2');
        const margemBadgeColor = p.margem_lucro_pct >= 20 ? '#065f46' : (p.margem_lucro_pct > 0 ? '#92400e' : '#991b1b');

        html += `
          <tr style="border-bottom: 1px solid var(--border-color);">
            <td style="padding: 10px 14px;">
              <div style="display: flex; align-items: center; gap: 10px;">
                ${thumb}
                <div>
                  <strong style="color: #0f172a;">${escapeHtml(p.produto_nome)}</strong>
                  <div style="font-size: 11px; color: var(--text-muted);">${escapeHtml(p.categoria_nome)} • Cód: ${escapeHtml(p.produto_id)}</div>
                </div>
              </div>
            </td>
            <td style="padding: 10px 14px; text-align: center; font-weight: 700;">${p.quantidade_vendida} un</td>
            <td style="padding: 10px 14px; text-align: right; color: var(--text-muted);">R$ ${parseFloat(p.preco_custo).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right;">R$ ${parseFloat(p.preco_venda_medio).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; color: #2563eb; font-weight: 600;">R$ ${parseFloat(p.custo_total_cmv).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 600;">R$ ${parseFloat(p.receita_total).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 800; color: ${lucroColor};">R$ ${parseFloat(p.lucro_bruto_real).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right;">
              <span style="display: inline-block; padding: 2px 8px; border-radius: 6px; font-weight: 700; font-size: 11px; background: ${margemBadgeBg}; color: ${margemBadgeColor};">
                ${p.margem_lucro_pct.toFixed(1)}%
              </span>
            </td>
          </tr>
        `;
      });
      tbody.innerHTML = html;
    }

    function renderCvCategoriasTable() {
      if (!lastReportData || !lastReportData.detalhamento_custo_venda) return;
      const cv = lastReportData.detalhamento_custo_venda;
      const tbody = document.getElementById('cvCategoriasTableBody');
      if (!tbody) return;

      const categorias = cv.categorias || [];
      if (categorias.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="7" style="padding: 30px; text-align: center; color: var(--text-muted);">
              Nenhuma categoria registrada para as vendas do período.
            </td>
          </tr>
        `;
        return;
      }

      let html = '';
      categorias.forEach(c => {
        const lucroColor = c.lucro_bruto_real >= 0 ? '#059669' : '#dc2626';
        html += `
          <tr style="border-bottom: 1px solid var(--border-color);">
            <td style="padding: 10px 14px; font-weight: 700; color: #0f172a;">${escapeHtml(c.categoria_nome)}</td>
            <td style="padding: 10px 14px; text-align: center; font-weight: 600;">${c.quantidade_vendida} un</td>
            <td style="padding: 10px 14px; text-align: right; color: #2563eb; font-weight: 600;">R$ ${parseFloat(c.custo_total_cmv).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 700; color: #059669;">R$ ${parseFloat(c.receita_total).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 800; color: ${lucroColor};">R$ ${parseFloat(c.lucro_bruto_real).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right;">
              <span style="display: inline-block; padding: 2px 8px; border-radius: 6px; font-weight: 700; font-size: 11px; background: #ecfdf5; color: #065f46;">
                ${c.margem_lucro_pct.toFixed(1)}%
              </span>
            </td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 600; color: var(--text-muted);">${c.participacao_pct.toFixed(1)}%</td>
          </tr>
        `;
      });
      tbody.innerHTML = html;
    }

    function renderCvPagamentosTable() {
      if (!lastReportData || !lastReportData.detalhamento_custo_venda) return;
      const cv = lastReportData.detalhamento_custo_venda;
      const tbody = document.getElementById('cvPagamentosTableBody');
      if (!tbody) return;

      const metodos = cv.metodos_pagamento || [];
      if (metodos.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="9" style="padding: 30px; text-align: center; color: var(--text-muted);">
              Nenhuma forma de pagamento registrada no período.
            </td>
          </tr>
        `;
        return;
      }

      let html = '';
      metodos.forEach(m => {
        const acreLojaTxt = (m.total_acrescimo_loja || 0) > 0 ? `+ R$ ${parseFloat(m.total_acrescimo_loja).toFixed(2)}` : 'R$ 0,00';
        const acreCartaoTxt = (m.total_acrescimo_cartao || 0) > 0 ? `+ R$ ${parseFloat(m.total_acrescimo_cartao).toFixed(2)}` : 'R$ 0,00';
        const descTxt = (m.total_desconto || 0) > 0 ? `- R$ ${parseFloat(m.total_desconto).toFixed(2)}` : 'R$ 0,00';
        const liqLoja = m.liquido_loja !== undefined ? m.liquido_loja : (m.total_bruto - m.total_desconto + (m.total_acrescimo_loja || 0));
        html += `
          <tr style="border-bottom: 1px solid var(--border-color);">
            <td style="padding: 10px 14px;">
              <span class="badge-category" style="font-weight: 700;">${m.forma_pagamento}</span>
            </td>
            <td style="padding: 10px 14px; text-align: center; font-weight: 600;">${m.quantidade} venda(s)</td>
            <td style="padding: 10px 14px; text-align: right; color: var(--text-muted);">R$ ${parseFloat(m.total_bruto ?? m.valor_total).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; color: ${(m.total_desconto || 0) > 0 ? '#d97706' : '#94a3b8'}; font-weight: ${(m.total_desconto || 0) > 0 ? '700' : '400'};">${descTxt}</td>
            <td style="padding: 10px 14px; text-align: right; color: ${(m.total_acrescimo_loja || 0) > 0 ? '#059669' : '#94a3b8'}; font-weight: ${(m.total_acrescimo_loja || 0) > 0 ? '700' : '400'};">${acreLojaTxt}</td>
            <td style="padding: 10px 14px; text-align: right; color: ${(m.total_acrescimo_cartao || 0) > 0 ? '#64748b' : '#94a3b8'}; font-weight: ${(m.total_acrescimo_cartao || 0) > 0 ? '700' : '400'};">${acreCartaoTxt}</td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 800; color: #059669;">R$ ${parseFloat(liqLoja).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; color: #475569; font-weight: 600;">R$ ${parseFloat(m.valor_total).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 700; color: #2563eb;">${m.percentual.toFixed(1)}%</td>
          </tr>
        `;
      });
      tbody.innerHTML = html;
    }

    function openCostVsSaleReportModal() {
      if (!lastReportData || !lastReportData.detalhamento_custo_venda) {
        showMessageModal('Carregando dados do relatório... Por favor tente novamente em instantes.');
        return;
      }

      const cv = lastReportData.detalhamento_custo_venda;
      const m = lastReportData.metricas || {};
      const totalAcrLoja = cv.total_acrescimo_loja !== undefined ? cv.total_acrescimo_loja : (m.total_acrescimo_loja || 0);
      const totalAcrCartao = cv.total_acrescimo_cartao !== undefined ? cv.total_acrescimo_cartao : (m.total_acrescimo_cartao || 0);
      const liqReal = cv.receita_total !== undefined ? cv.receita_total : (m.total_liquido_real || 0);

      // Barra de Conciliação
      document.getElementById('cvConcilBruto').textContent = `R$ ${(cv.total_bruto || 0).toFixed(2)}`;
      document.getElementById('cvConcilDesconto').textContent = `- R$ ${(cv.total_desconto || 0).toFixed(2)}`;
      document.getElementById('cvConcilAcrescimo').textContent = `+ R$ ${totalAcrLoja.toFixed(2)}`;
      document.getElementById('cvConcilLiquido').textContent = `R$ ${liqReal.toFixed(2)}`;

      const cartaoBox = document.getElementById('cvConcilCartaoBox');
      const cartaoVal = document.getElementById('cvConcilTaxaCartao');
      if (cartaoBox && cartaoVal) {
        if (totalAcrCartao > 0) {
          cartaoBox.style.display = 'flex';
          cartaoVal.textContent = `R$ ${totalAcrCartao.toFixed(2)}`;
        } else {
          cartaoBox.style.display = 'none';
        }
      }

      // 7 Mini KPIs
      document.getElementById('cvModalReceitaTotal').textContent = `R$ ${liqReal.toFixed(2)}`;
      document.getElementById('cvModalTicketLiquido').textContent = `Ticket Líq.: R$ ${(cv.ticket_medio_liquido || 0).toFixed(2)}`;

      document.getElementById('cvModalCustoTotal').textContent = `R$ ${(cv.custo_total_cmv || 0).toFixed(2)}`;
      const pctCMV = liqReal > 0 ? ((cv.custo_total_cmv / liqReal) * 100).toFixed(1) : '0.0';
      document.getElementById('cvModalPctCMV').textContent = `${pctCMV}% da receita`;

      document.getElementById('cvModalLucroReal').textContent = `R$ ${(cv.lucro_total || 0).toFixed(2)}`;
      if (document.getElementById('cvModalTotalAcrescimo')) {
        document.getElementById('cvModalTotalAcrescimo').textContent = `+ R$ ${totalAcrLoja.toFixed(2)}`;
      }
      const taxaInfo = document.getElementById('cvModalTaxaCartaoInfo');
      if (taxaInfo) {
        if (totalAcrCartao > 0) {
          taxaInfo.style.display = 'block';
          taxaInfo.textContent = `Taxa Cartão: R$ ${totalAcrCartao.toFixed(2)} (repassada)`;
        } else {
          taxaInfo.style.display = 'none';
        }
      }
      document.getElementById('cvModalMargemMedia').textContent = `${(cv.margem_media_pct || 0).toFixed(1)}%`;
      document.getElementById('cvModalMarkupMedio').textContent = `${(cv.markup_medio_pct || 0).toFixed(1)}%`;

      document.getElementById('cvModalTotalItens').textContent = `${cv.total_itens_vendidos || 0} itens`;
      document.getElementById('cvModalPrecoMedioItem').textContent = `Preço Médio/Item: R$ ${(cv.preco_medio_item || 0).toFixed(2)}`;

      // Banner Informativo Contábil
      const noticeBox = document.getElementById('cvAcrescimoNoticeBox');
      const noticeText = document.getElementById('cvAcrescimoNoticeText');
      if (noticeBox && noticeText) {
        let msg = `<strong>Conciliação da Receita Líquida Real:</strong> Total Bruto (R$ ${(cv.total_bruto || 0).toFixed(2)}) − Descontos (R$ ${(cv.total_desconto || 0).toFixed(2)})`;
        if (totalAcrLoja > 0) {
          msg += ` + Acréscimos Loja (R$ ${totalAcrLoja.toFixed(2)})`;
        }
        msg += ` = <strong>R$ ${liqReal.toFixed(2)}</strong>. Acréscimos da loja distribuídos proporcionalmente entre os itens; valores por meio de pagamento conciliados em centavos.`;
        if (totalAcrCartao > 0) {
          msg += ` <br><span style="color: #475569; font-weight: 500;">As taxas de cartão no total de <strong>R$ ${totalAcrCartao.toFixed(2)}</strong> foram repassadas diretamente à maquininha/operadora e não compõem a receita líquida nem distorcem a margem da loja.</span>`;
        }
        noticeBox.classList.remove('hidden');
        noticeText.innerHTML = msg;
      }

      // Contadores nas abas
      document.getElementById('cvCountProdutos').textContent = (cv.produtos || []).length;
      document.getElementById('cvCountCategorias').textContent = (cv.categorias || []).length;
      document.getElementById('cvCountPagamentos').textContent = (cv.metodos_pagamento || []).length;

      // Limpar busca e renderizar tabelas
      currentCvSearch = '';
      const searchInput = document.getElementById('inputSearchCvProdutos');
      if (searchInput) searchInput.value = '';
      const btnClearCv = document.getElementById('btnClearSearchCvProdutos');
      if (btnClearCv) btnClearCv.style.display = 'none';

      renderCvProductsTable();
      renderCvCategoriasTable();
      renderCvPagamentosTable();

      switchCvTab('produtos');
      document.getElementById('modalCostVsSaleReport').classList.remove('hidden');
    }

    // --- MODAL DE RECEITA BRUTA & VENDAS ---
    let currentTbTab = 'vendas';
    let currentTbFilter = 'all';
    let currentTbPage = 1;

    function switchTbTab(tab) {
      currentTbTab = tab;
      const btnVendas = document.getElementById('btnTbTabVendas');
      const btnCat = document.getElementById('btnTbTabCategorias');
      const btnProd = document.getElementById('btnTbTabProdutos');
      const viewVendas = document.getElementById('tbViewVendas');
      const viewCat = document.getElementById('tbViewCategorias');
      const viewProd = document.getElementById('tbViewProdutos');
      const salesFilters = document.getElementById('tbSalesFiltersWrap');

      if (btnVendas) {
        btnVendas.style.background = tab === 'vendas' ? '#e0f2fe' : '';
        btnVendas.style.borderColor = tab === 'vendas' ? '#7dd3fc' : '';
        btnVendas.style.color = tab === 'vendas' ? '#0369a1' : '';
        btnVendas.style.fontWeight = tab === 'vendas' ? '700' : '500';
      }
      if (btnCat) {
        btnCat.style.background = tab === 'categorias' ? '#e0f2fe' : '';
        btnCat.style.borderColor = tab === 'categorias' ? '#7dd3fc' : '';
        btnCat.style.color = tab === 'categorias' ? '#0369a1' : '';
        btnCat.style.fontWeight = tab === 'categorias' ? '700' : '500';
      }
      if (btnProd) {
        btnProd.style.background = tab === 'produtos' ? '#e0f2fe' : '';
        btnProd.style.borderColor = tab === 'produtos' ? '#7dd3fc' : '';
        btnProd.style.color = tab === 'produtos' ? '#0369a1' : '';
        btnProd.style.fontWeight = tab === 'produtos' ? '700' : '500';
      }

      if (viewVendas) viewVendas.classList.toggle('hidden', tab !== 'vendas');
      if (viewCat) viewCat.classList.toggle('hidden', tab !== 'categorias');
      if (viewProd) viewProd.classList.toggle('hidden', tab !== 'produtos');
      if (salesFilters) salesFilters.style.display = tab === 'vendas' ? 'flex' : 'none';
    }

    function filterTbModalSales(filterType) {
      currentTbFilter = filterType;
      currentTbPage = 1;

      const btnAll = document.getElementById('btnTbFilterAll');
      const btnFullPrice = document.getElementById('btnTbFilterFullPrice');
      const btnDiscount = document.getElementById('btnTbFilterDiscount');
      const btnAcrescimo = document.getElementById('btnTbFilterAcrescimo');

      if (btnAll) {
        btnAll.style.background = filterType === 'all' ? '#e0f2fe' : '';
        btnAll.style.borderColor = filterType === 'all' ? '#7dd3fc' : '';
        btnAll.style.color = filterType === 'all' ? '#0369a1' : '';
        btnAll.style.fontWeight = filterType === 'all' ? '700' : '500';
      }

      if (btnFullPrice) {
        btnFullPrice.style.background = filterType === 'full_price' ? '#f1f5f9' : '';
        btnFullPrice.style.borderColor = filterType === 'full_price' ? '#cbd5e1' : '';
        btnFullPrice.style.color = filterType === 'full_price' ? '#334155' : '';
        btnFullPrice.style.fontWeight = filterType === 'full_price' ? '700' : '500';
      }

      if (btnDiscount) {
        btnDiscount.style.background = filterType === 'discount' ? '#fef3c7' : '';
        btnDiscount.style.borderColor = filterType === 'discount' ? '#fcd34d' : '';
        btnDiscount.style.color = filterType === 'discount' ? '#92400e' : '';
        btnDiscount.style.fontWeight = filterType === 'discount' ? '700' : '500';
      }

      if (btnAcrescimo) {
        btnAcrescimo.style.background = filterType === 'acrescimo' ? '#ecfdf5' : '';
        btnAcrescimo.style.borderColor = filterType === 'acrescimo' ? '#a7f3d0' : '';
        btnAcrescimo.style.color = filterType === 'acrescimo' ? '#065f46' : '';
        btnAcrescimo.style.fontWeight = filterType === 'acrescimo' ? '700' : '500';
      }

      renderTbModalTable();
    }

    function renderTbModalTable() {
      if (!lastReportData || !lastReportData.detalhamento_total_bruto) return;
      const tb = lastReportData.detalhamento_total_bruto;
      const todasVendas = tb.todas_vendas || [];

      let list = todasVendas;
      if (currentTbFilter === 'full_price') {
        list = todasVendas.filter(v => (v.total_desconto || 0) === 0 && (v.total_acrescimo || 0) === 0);
      } else if (currentTbFilter === 'discount') {
        list = todasVendas.filter(v => (v.total_desconto || 0) > 0);
      } else if (currentTbFilter === 'acrescimo') {
        list = todasVendas.filter(v => (v.total_acrescimo || 0) > 0);
      }

      const tbody = document.getElementById('tbModalTableBody');
      if (!tbody) return;
      const pages=Math.max(1,Math.ceil(list.length/50));
      currentTbPage=Math.max(1,Math.min(currentTbPage,pages));
      let pagination=document.getElementById('tbSalesPagination');
      if (!pagination) {
        pagination=document.createElement('div');pagination.id='tbSalesPagination';
        pagination.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;';
        const label=document.createElement('span');label.id='tbSalesPageText';label.setAttribute('aria-live','polite');pagination.append(label);
        for (const [id,text,delta] of [['tbSalesPrev','Anterior',-1],['tbSalesNext','Próxima',1]]) {
          const button=document.createElement('button');button.type='button';button.id=id;button.className='btn-action-secondary';button.textContent=text;
          button.onclick=()=>{currentTbPage+=delta;renderTbModalTable();};pagination.append(button);
        }
        document.getElementById('tbViewVendas').append(pagination);
      }
      document.getElementById('tbSalesPageText').textContent=`Página ${currentTbPage} de ${pages} · ${list.length} vendas`;
      document.getElementById('tbSalesPrev').disabled=currentTbPage<=1;
      document.getElementById('tbSalesNext').disabled=currentTbPage>=pages;
      list=list.slice((currentTbPage-1)*50,currentTbPage*50);


      if (list.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="9" style="padding: 30px; text-align: center; color: var(--text-muted);">
              Nenhuma venda encontrada para o filtro selecionado no período.
            </td>
          </tr>
        `;
        return;
      }

      let html = '';
      list.forEach(v => {
        const clienteFmt = v.cliente_nome
          ? `<strong style="color: #0f172a;">${escapeHtml(v.cliente_nome)}</strong><br><span style="font-size: 11px; color: var(--text-muted);">Op: ${escapeHtml(v.operador_nome || 'Caixa')}</span>`
          : `<span style="color: var(--text-muted);">Op: ${escapeHtml(v.operador_nome || 'Caixa')}</span>`;

        html += `
          <tr style="border-bottom: 1px solid var(--border-color);">
            <td style="padding: 10px 14px; font-weight: 700; color: var(--primary-blue);">#${v.id}</td>
            <td style="padding: 10px 14px; font-size: 12px; color: var(--text-muted);">${parseSqliteDate(v.criado_em).toLocaleString('pt-BR')}</td>
            <td style="padding: 10px 14px;">${clienteFmt}</td>
            <td style="padding: 10px 14px;"><span class="badge-category">${v.forma_pagamento}</span></td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 600;">R$ ${parseFloat(v.total_bruto).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; color: ${v.total_desconto > 0 ? '#d97706' : '#94a3b8'}; font-weight: ${v.total_desconto > 0 ? '700' : '400'};">
              ${v.total_desconto > 0 ? `- R$ ${parseFloat(v.total_desconto).toFixed(2)}` : 'R$ 0,00'}
            </td>
            <td style="padding: 10px 14px; text-align: right; color: ${v.total_acrescimo > 0 ? '#059669' : '#94a3b8'}; font-weight: ${v.total_acrescimo > 0 ? '700' : '400'};">
              ${(() => {
            if ((v.total_acrescimo || 0) <= 0) return 'R$ 0,00';
            const acCartao = parseFloat(v.acrescimo_cartao || 0);
            const acLoja = parseFloat(v.acrescimo_loja || 0);
            if (acCartao > 0 && acLoja > 0) {
              return `+ R$ ${parseFloat(v.total_acrescimo).toFixed(2)}<br><span style="font-size: 10px; color: #059669; font-weight: 600;">Loja: +${acLoja.toFixed(2)}</span><br><span style="font-size: 10px; color: #64748b; font-weight: 600;">Cartão: +${acCartao.toFixed(2)}</span>`;
            } else if (acCartao > 0) {
              return `+ R$ ${acCartao.toFixed(2)}<br><span style="font-size: 10px; color: #64748b; font-weight: 600;">(Taxa Cartão)</span>`;
            } else if (acLoja > 0) {
              return `+ R$ ${acLoja.toFixed(2)}<br><span style="font-size: 10px; color: #059669; font-weight: 600;">(Acrésc. Loja)</span>`;
            }
            return `+ R$ ${parseFloat(v.total_acrescimo).toFixed(2)}`;
          })()}
            </td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 800; color: #059669;">
              ${(() => {
            const acCartao = parseFloat(v.acrescimo_cartao || 0);
            const liqLoja = v.liquido_loja !== undefined ? v.liquido_loja : (v.total_bruto - v.total_desconto + (v.acrescimo_loja || 0));
            if (acCartao > 0) {
              return `
                    <strong title="Receita Líquida Real da Loja">R$ ${parseFloat(liqLoja).toFixed(2)}</strong>
                    <br><span style="font-size: 10px; color: #64748b;" title="Total pago pelo cliente">(Pago: R$ ${parseFloat(v.total_liquido).toFixed(2)})</span>
                  `;
            }
            return `R$ ${parseFloat(v.total_liquido).toFixed(2)}`;
          })()}
            </td>
            <td style="padding: 10px 14px; text-align: center;">
              <button type="button" class="btn-action-secondary" style="padding: 4px 10px; font-size: 11px;" onclick="closeModal('modalGrossVsDiscountReport'); openSaleDetails(${v.id});">
                Ver Cupom
              </button>
            </td>
          </tr>
        `;
      });
      tbody.innerHTML = html;
    }

    function renderTbCategoriasTable() {
      if (!lastReportData || !lastReportData.detalhamento_total_bruto) return;
      const tb = lastReportData.detalhamento_total_bruto;
      const tbody = document.getElementById('tbCategoriasTableBody');
      if (!tbody) return;

      const categorias = tb.categorias_bruto || [];
      if (categorias.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="5" style="padding: 30px; text-align: center; color: var(--text-muted);">
              Nenhuma categoria registrada no período.
            </td>
          </tr>
        `;
        return;
      }

      let html = '';
      categorias.forEach(c => {
        html += `
          <tr style="border-bottom: 1px solid var(--border-color);">
            <td style="padding: 10px 14px; font-weight: 700; color: var(--text-main);">${escapeHtml(c.categoria_nome)}</td>
            <td style="padding: 10px 14px; text-align: center; font-weight: 600;">${c.quantidade_itens} itens</td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 800; color: var(--primary-rose-text);">R$ ${parseFloat(c.faturamento_bruto).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; color: var(--text-muted);">R$ ${parseFloat(c.preco_medio_item).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 700; color: #0369a1;">${c.participacao_pct.toFixed(1)}%</td>
          </tr>
        `;
      });
      tbody.innerHTML = html;
    }

    function renderTbProdutosTable() {
      if (!lastReportData || !lastReportData.detalhamento_total_bruto) return;
      const tb = lastReportData.detalhamento_total_bruto;
      const tbody = document.getElementById('tbProdutosTableBody');
      if (!tbody) return;

      const produtos = tb.produtos_bruto || [];
      if (produtos.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="5" style="padding: 30px; text-align: center; color: var(--text-muted);">
              Nenhum produto registrado no período.
            </td>
          </tr>
        `;
        return;
      }

      let html = '';
      produtos.forEach(p => {
        const thumb = p.imagem_path
          ? `<img src="${escapeHtml(resolveImgSrc(p.imagem_path))}" style="width: 32px; height: 32px; border-radius: 6px; object-fit: cover; border: 1px solid var(--border-color);" alt="${escapeHtml(p.produto_nome)}">`
          : `<span style="font-size: 18px; color: var(--text-light);">${AppIcons.package}</span>`;

        html += `
          <tr style="border-bottom: 1px solid var(--border-color);">
            <td style="padding: 10px 14px;">
              <div style="display: flex; align-items: center; gap: 10px;">
                ${thumb}
                <div>
                  <strong style="color: var(--text-main);">${escapeHtml(p.produto_nome)}</strong>
                  <div style="font-size: 11px; color: var(--text-muted);">${escapeHtml(p.categoria_nome)} • Cód.: ${escapeHtml(p.produto_id)}</div>
                </div>
              </div>
            </td>
            <td style="padding: 10px 14px; text-align: center; font-weight: 700;">${p.quantidade_vendida} un</td>
            <td style="padding: 10px 14px; text-align: right; color: var(--text-muted);">R$ ${parseFloat(p.preco_tabela).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 800; color: var(--primary-rose-text);">R$ ${parseFloat(p.faturamento_bruto).toFixed(2)}</td>
            <td style="padding: 10px 14px; text-align: right; font-weight: 700; color: #0369a1;">${p.participacao_pct.toFixed(1)}%</td>
          </tr>
        `;
      });
      tbody.innerHTML = html;
    }

    function openGrossVsDiscountReportModal(initialFilter = 'all') {
      if (!lastReportData || !lastReportData.detalhamento_total_bruto) {
        showMessageModal('Carregando dados do relatório... Por favor tente novamente em instantes.');
        return;
      }

      const tb = lastReportData.detalhamento_total_bruto;

      // Barra de Eficiência Comercial
      document.getElementById('tbConcilBruto').textContent = `R$ ${(tb.total_bruto || 0).toFixed(2)}`;
      document.getElementById('tbConcilDesconto').textContent = `- R$ ${(tb.total_desconto || 0).toFixed(2)}`;
      document.getElementById('tbConcilTaxaDesc').textContent = `${(tb.taxa_desconto_pct || 0).toFixed(1)}%`;
      const totCartao = tb.total_acrescimo_cartao || 0;
      const totLoja = tb.total_acrescimo_loja || 0;
      document.getElementById('tbConcilAcrescimo').textContent = `+ R$ ${totLoja.toFixed(2)} (Loja)`;
      document.getElementById('tbConcilTaxaAcr').textContent = `${(tb.total_bruto > 0 ? totLoja/tb.total_bruto*100 : 0).toFixed(1)}%`;
      document.getElementById('tbConcilConversao').textContent = `${(tb.fator_conversao_pct || 0).toFixed(1)}%`;

      // 6 Mini KPIs
      document.getElementById('tbModalTotalBruto').textContent = `R$ ${(tb.total_bruto || 0).toFixed(2)}`;
      document.getElementById('tbModalTicketBruto').textContent = `Ticket Bruto: R$ ${(tb.ticket_medio_bruto || 0).toFixed(2)}`;

      document.getElementById('tbModalTotalDesconto').textContent = `- R$ ${(tb.total_desconto || 0).toFixed(2)}`;
      document.getElementById('tbModalTaxaDesconto').textContent = `Taxa Média: ${(tb.taxa_desconto_pct || 0).toFixed(1)}%`;

      document.getElementById('tbModalTotalAcrescimo').textContent = `+ R$ ${(tb.total_acrescimo || 0).toFixed(2)}`;
      if (totCartao > 0) {
        document.getElementById('tbModalAcrescimoInfo').textContent = `${(tb.vendas_com_acrescimo || []).length} vendas (Cartão: R$ ${totCartao.toFixed(2)})`;
      } else {
        document.getElementById('tbModalAcrescimoInfo').textContent = `${(tb.vendas_com_acrescimo || []).length} venda(s) c/ acréscimo`;
      }

      document.getElementById('tbModalTotalLiquido').textContent = `R$ ${(tb.total_liquido || 0).toFixed(2)}`;
      document.getElementById('tbModalTicketLiquido').textContent = `Ticket Líq.: R$ ${(tb.ticket_medio || 0).toFixed(2)}`;

      document.getElementById('tbModalTotalItens').textContent = `${tb.total_itens_vendidos || 0} itens`;
      document.getElementById('tbModalPrecoMedioItem').textContent = `Preço Médio/Item: R$ ${(tb.preco_medio_item || 0).toFixed(2)}`;

      const totalVendasConcluidas = (tb.todas_vendas || []).length;
      const vendasCheioCount = (tb.vendas_preco_cheio || []).length;
      document.getElementById('tbModalVendasCheio').textContent = `${vendasCheioCount} vendas`;
      const pctCheio = totalVendasConcluidas > 0 ? ((vendasCheioCount / totalVendasConcluidas) * 100).toFixed(1) : '0.0';
      document.getElementById('tbModalVendasCheioPct').textContent = `${pctCheio}% das transações`;

      // Contadores nas abas
      document.getElementById('tbCountVendasTab').textContent = totalVendasConcluidas;
      document.getElementById('tbCountCategoriasTab').textContent = (tb.categorias_bruto || []).length;
      document.getElementById('tbCountProdutosTab').textContent = (tb.produtos_bruto || []).length;

      // Contadores nos filtros de vendas
      document.getElementById('tbCountAll').textContent = totalVendasConcluidas;
      document.getElementById('tbCountFullPrice').textContent = vendasCheioCount;
      document.getElementById('tbCountDiscount').textContent = (tb.vendas_com_desconto || []).length;
      document.getElementById('tbCountAcrescimo').textContent = (tb.vendas_com_acrescimo || []).length;

      // Renderizar tabelas
      renderTbCategoriasTable();
      renderTbProdutosTable();

      filterTbModalSales(initialFilter || 'all');
      switchTbTab('vendas');

      document.getElementById('modalGrossVsDiscountReport').classList.remove('hidden');
    }

    function openGrossVsDiscountReportModalWithFilter(filterType = 'all') {
      openGrossVsDiscountReportModal(filterType);
    }

    function openPaymentMethodsReportModal() {
      if (!lastReportData || !lastReportData.detalhamento_metodos_pagamento) {
        showMessageModal('Carregando dados do relatório... Por favor tente novamente em instantes.');
        return;
      }

      const mp = lastReportData.detalhamento_metodos_pagamento;
      const metodos = mp.metodos || [];
      const parcelas = mp.parcelamento_credito || [];

      const listContainer = document.getElementById('mpModalDistributionList');
      if (metodos.length === 0) {
        listContainer.innerHTML = `
          <div style="padding: 30px; text-align: center; color: var(--text-muted);">
            Nenhuma transação registrada no período.
          </div>
        `;
      } else {
        const methodIcons = {
          'DINHEIRO': AppIcons.cash,
          'PIX': AppIcons.pix,
          'CARTAO_DEBITO': AppIcons.card,
          'CARTAO_CREDITO': AppIcons.card,
          'CREDITO_LOJA': AppIcons.receipt,
          'MULTIPLO': AppIcons.multiplo
        };

        const methodLabels = {
          'DINHEIRO': 'Dinheiro em Espécie',
          'PIX': 'PIX Instantâneo',
          'CARTAO_DEBITO': 'Cartão de Débito',
          'CARTAO_CREDITO': 'Cartão de Crédito',
          'CREDITO_LOJA': 'Crediário / Carnê',
          'MULTIPLO': 'Múltiplos Pagamentos',
          'SEM_DETALHAMENTO': 'Sem detalhamento histórico'
        };

        let listHtml = '';
        metodos.forEach(m => {
          const icon = methodIcons[m.forma_pagamento] || AppIcons.card;
          const label = methodLabels[m.forma_pagamento] || m.forma_pagamento;
          const pct = m.percentual || 0;

          let badgesHtml = '';
          if ((m.total_acrescimo || 0) > 0) {
            badgesHtml += `<span style="font-size: 11px; background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; padding: 1px 6px; border-radius: 4px; font-weight: 700;">+ R$ ${parseFloat(m.total_acrescimo).toFixed(2)} taxas/acréscimos</span> `;
          }
          if ((m.total_desconto || 0) > 0) {
            badgesHtml += `<span style="font-size: 11px; background: #fef3c7; color: #92400e; border: 1px solid #fde68a; padding: 1px 6px; border-radius: 4px; font-weight: 700;">- R$ ${parseFloat(m.total_desconto).toFixed(2)} descontos</span> `;
          }

          listHtml += `
            <div style="background: #f8fafc; border: 1px solid var(--border-color); border-radius: 12px; padding: 14px 18px;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                  <span style="font-size: 20px;">${icon}</span>
                  <div>
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                      <strong style="color: #0f172a; font-size: 14px;">${label}</strong>
                      ${badgesHtml}
                    </div>
                    <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">${m.quantidade} transação(ões) • Ticket Médio: R$ ${(m.ticket_medio || 0).toFixed(2)}</div>
                  </div>
                </div>
                <div style="text-align: right;">
                  <strong style="color: #059669; font-size: 16px;">R$ ${(m.valor_total || 0).toFixed(2)}</strong>
                  <div style="font-size: 12px; font-weight: 700; color: var(--primary-blue);">${pct.toFixed(1)}% do total</div>
                </div>
              </div>
              <div style="height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden;">
                <div style="height: 100%; width: ${pct}%; background: linear-gradient(90deg, #c46d74, #df8e8d); border-radius: 999px;"></div>
              </div>
            </div>
          `;
        });
        listContainer.innerHTML = listHtml;
      }

      // Parcelamento do Cartão de Crédito
      const installmentsSection = document.getElementById('mpModalCreditInstallmentsSection');
      const installmentsTbody = document.getElementById('mpModalInstallmentsTableBody');

      if (parcelas.length === 0) {
        installmentsSection.classList.add('hidden');
      } else {
        installmentsSection.classList.remove('hidden');
        let instHtml = '';
        parcelas.forEach(p => {
          const tktMedio = p.quantidade > 0 ? (p.valor_total / p.quantidade).toFixed(2) : '0.00';
          instHtml += `
            <tr style="border-bottom: 1px solid var(--border-color);">
              <td style="padding: 10px 14px; font-weight: 700; color: #0f172a;">${p.parcelas}x parcela(s)</td>
              <td style="padding: 10px 14px; text-align: center; font-weight: 600;">${p.quantidade}</td>
              <td style="padding: 10px 14px; text-align: right; font-weight: 700; color: #059669;">R$ ${parseFloat(p.valor_total).toFixed(2)}</td>
              <td style="padding: 10px 14px; text-align: right; color: var(--text-muted);">R$ ${tktMedio}</td>
            </tr>
          `;
        });
        installmentsTbody.innerHTML = instHtml;
      }

      document.getElementById('modalPaymentMethodsReport').classList.remove('hidden');
    }


    // ============================================================================
    // RELATÓRIO DE MOVIMENTAÇÕES DE ESTOQUE (ENTRADAS & SAÍDAS - AUDITORIA)
    // ============================================================================
    let currentStockReportFilter = {
      periodo: 'hoje',
      data_inicio: '',
      data_fim: '',
      tipo: 'TODOS',
      subtipo: 'TODOS',
      busca: '',
      page: 1,
      limit: 50
    };
    let lastStockReportData = null;
    let stockSearchDebounceTimer = null;

    /**
     * Carrega métricas resumidas de fluxo de estoque para o banner da aba Relatórios
     */
    async function loadStockFlowSummaryForReports(periodo = 'hoje', dataInicio = null, dataFim = null) {
      try {
        let url = `/api/relatorios/movimentacoes-estoque?page=1&limit=1`;
        if (dataInicio && dataFim) {
          url += `&data_inicio=${dataInicio}&data_fim=${dataFim}`;
        } else {
          url += `&periodo=${periodo || 'hoje'}`;
        }
        const res = await apiRequest(url);
        if (!res || !res.kpis) return;
        const k = res.kpis;

        const elEntradas = document.getElementById('dashRepStockEntradas');
        const elEntradasSub = document.getElementById('dashRepStockEntradasSub');
        const elSaidas = document.getElementById('dashRepStockSaidas');
        const elSaidasSub = document.getElementById('dashRepStockSaidasSub');
        const elSaidasVenda = document.getElementById('dashRepStockSaidasVenda');
        const elSaidasManual = document.getElementById('dashRepStockSaidasManual');
        const elSaldo = document.getElementById('dashRepStockSaldo');

        if (elEntradas) elEntradas.textContent = `+${k.total_itens_entrada} un.`;
        if (elEntradasSub) elEntradasSub.textContent = `${k.itens_entrada_manual} manual • ${k.itens_estorno} estornos`;
        if (elSaidas) elSaidas.textContent = `-${k.total_itens_saida} un.`;
        if (elSaidasSub) elSaidasSub.textContent = `${k.itens_saida_venda} vendas • ${k.itens_saida_manual} manuais`;
        if (elSaidasVenda) elSaidasVenda.textContent = `${k.itens_saida_venda} un.`;
        if (elSaidasManual) elSaidasManual.textContent = `${k.itens_saida_manual} un.`;
        if (elSaldo) {
          const sinal = k.saldo_itens > 0 ? '+' : '';
          elSaldo.textContent = `${sinal}${k.saldo_itens} un.`;
          elSaldo.className = `sf-metric-val ${k.saldo_itens >= 0 ? 'sf-val-green' : 'sf-val-red'}`;
        }
      } catch (err) {
        console.warn('[STOCK_FLOW_SUMMARY] Falha ao carregar resumo de fluxo:', err.message);
      }
    }

    /**
     * Abre o modal completo de movimentações de estoque
     */
    function openStockMovementsReportModal(initialTipo = 'TODOS', initialSubtipo = 'TODOS') {
      // Herda período ativo da tela de relatórios se aplicável
      if (customDataInicio && customDataFim) {
        currentStockReportFilter.periodo = 'custom';
        currentStockReportFilter.data_inicio = customDataInicio;
        currentStockReportFilter.data_fim = customDataFim;
        const elPeriodo = document.getElementById('stockModalPeriodoSelect');
        if (elPeriodo) elPeriodo.value = 'custom';
        const elRow = document.getElementById('stockModalDateRangeRow');
        if (elRow) elRow.style.display = 'flex';
        const elIni = document.getElementById('stockModalDataInicio');
        const elFim = document.getElementById('stockModalDataFim');
        if (elIni) elIni.value = customDataInicio;
        if (elFim) elFim.value = customDataFim;
      } else {
        currentStockReportFilter.periodo = currentReportPeriod || 'hoje';
        currentStockReportFilter.data_inicio = '';
        currentStockReportFilter.data_fim = '';
        const elPeriodo = document.getElementById('stockModalPeriodoSelect');
        if (elPeriodo) elPeriodo.value = currentStockReportFilter.periodo;
        const elRow = document.getElementById('stockModalDateRangeRow');
        if (elRow) elRow.style.display = 'none';
      }

      currentStockReportFilter.tipo = initialTipo || 'TODOS';
      currentStockReportFilter.subtipo = initialSubtipo || 'TODOS';
      currentStockReportFilter.busca = '';
      currentStockReportFilter.page = 1;

      const searchInput = document.getElementById('stockModalSearchInput');
      if (searchInput) searchInput.value = '';

      updateStockFlowTabsUI();
      updateStockSubtipoOptions();

      document.getElementById('modalStockMovementsReport').classList.remove('hidden');
      loadStockMovementsReportData();
    }

    function setStockFlowTab(tipo) {
      currentStockReportFilter.tipo = tipo;
      currentStockReportFilter.subtipo = 'TODOS';
      currentStockReportFilter.page = 1;

      updateStockFlowTabsUI();
      updateStockSubtipoOptions();
      loadStockMovementsReportData();
    }

    function updateStockFlowTabsUI() {
      const btnAll = document.getElementById('tabStockFlowAll');
      const btnEntrada = document.getElementById('tabStockFlowEntrada');
      const btnSaida = document.getElementById('tabStockFlowSaida');

      if (btnAll) btnAll.classList.toggle('active', currentStockReportFilter.tipo === 'TODOS');
      if (btnEntrada) btnEntrada.classList.toggle('active', currentStockReportFilter.tipo === 'ENTRADA');
      if (btnSaida) btnSaida.classList.toggle('active', currentStockReportFilter.tipo === 'SAIDA');
    }

    function updateStockSubtipoOptions() {
      const select = document.getElementById('stockModalSubtipoSelect');
      if (!select) return;

      const tipo = currentStockReportFilter.tipo;
      let optionsHtml = '';

      if (tipo === 'SAIDA') {
        optionsHtml = `
          <option value="TODOS">Todas as Saídas</option>
          <option value="VENDA">Saída por Venda (PDV)</option>
          <option value="SAIDA_MANUAL">Saída Manual (Baixas / Perdas)</option>
        `;
      } else if (tipo === 'ENTRADA') {
        optionsHtml = `
          <option value="TODOS">Todas as Entradas</option>
          <option value="ENTRADA_MANUAL">Entrada Manual (Reposição)</option>
          <option value="ESTORNO">Estorno de Venda (Devolução)</option>
        `;
      } else {
        optionsHtml = `
          <option value="TODOS">Todas as Origens</option>
          <option value="VENDA">Saída por Venda (PDV)</option>
          <option value="SAIDA_MANUAL">Saída Manual (Baixas / Perdas)</option>
          <option value="ENTRADA_MANUAL">Entrada Manual (Reposição)</option>
          <option value="ESTORNO">Estorno de Venda (Devolução)</option>
        `;
      }

      select.innerHTML = optionsHtml;
      select.value = currentStockReportFilter.subtipo || 'TODOS';
    }

    function onStockSubtipoChange() {
      const select = document.getElementById('stockModalSubtipoSelect');
      if (!select) return;
      currentStockReportFilter.subtipo = select.value;
      currentStockReportFilter.page = 1;
      loadStockMovementsReportData();
    }

    function onStockPeriodoChange() {
      const select = document.getElementById('stockModalPeriodoSelect');
      if (!select) return;
      const val = select.value;
      const dateRow = document.getElementById('stockModalDateRangeRow');

      if (val === 'custom') {
        if (dateRow) dateRow.style.display = 'flex';
        currentStockReportFilter.periodo = 'custom';
      } else {
        if (dateRow) dateRow.style.display = 'none';
        currentStockReportFilter.periodo = val;
        currentStockReportFilter.data_inicio = '';
        currentStockReportFilter.data_fim = '';
        currentStockReportFilter.page = 1;
        loadStockMovementsReportData();
      }
    }

    function onStockCustomDateChange() {
      const ini = document.getElementById('stockModalDataInicio')?.value;
      const fim = document.getElementById('stockModalDataFim')?.value;
      if (ini && fim) {
        currentStockReportFilter.data_inicio = ini;
        currentStockReportFilter.data_fim = fim;
        currentStockReportFilter.page = 1;
        loadStockMovementsReportData();
      }
    }

    function onStockSearchInput(query) {
      if (stockSearchDebounceTimer) clearTimeout(stockSearchDebounceTimer);
      stockSearchDebounceTimer = setTimeout(() => {
        currentStockReportFilter.busca = query ? query.trim() : '';
        currentStockReportFilter.page = 1;
        loadStockMovementsReportData();
      }, 300);
    }

    /**
     * Busca os dados filtrados no backend e atualiza a interface do modal
     */
    async function loadStockMovementsReportData() {
      const tbody = document.getElementById('stockMovementsTableBody');
      if (tbody) {
        tbody.innerHTML = `
          <tr>
            <td colspan="9" style="padding: 30px; text-align: center; color: var(--text-muted);">
              <div style="display: flex; align-items: center; justify-content: center; gap: 8px;">
                <span style="background: #2563eb; width: 8px; height: 8px; border-radius: 50%; display: inline-block;"></span>
                <span>Carregando movimentações de estoque...</span>
              </div>
            </td>
          </tr>
        `;
      }

      try {
        let url = `/api/relatorios/movimentacoes-estoque?page=${currentStockReportFilter.page}&limit=${currentStockReportFilter.limit}&tipo=${currentStockReportFilter.tipo}&subtipo=${currentStockReportFilter.subtipo}`;
        if (currentStockReportFilter.periodo === 'custom' && currentStockReportFilter.data_inicio && currentStockReportFilter.data_fim) {
          url += `&data_inicio=${currentStockReportFilter.data_inicio}&data_fim=${currentStockReportFilter.data_fim}`;
        } else {
          url += `&periodo=${currentStockReportFilter.periodo}`;
        }
        if (currentStockReportFilter.busca) {
          url += `&busca=${encodeURIComponent(currentStockReportFilter.busca)}`;
        }

        const res = await apiRequest(url);
        lastStockReportData = res;

        // 1. Atualizar KPIs do Modal
        renderStockMovementsKpis(res.kpis || {});

        // 2. Renderizar Tabela
        renderStockMovementsTable(res.movimentacoes || []);

        // 3. Atualizar Paginação
        renderStockPagination(res.paginacao || {});

      } catch (err) {
        console.error('Erro ao carregar relatório de estoque:', err);
        if (tbody) {
          tbody.innerHTML = `
            <tr>
              <td colspan="9" style="padding: 30px; text-align: center; color: #dc2626;">
                Falha ao carregar movimentações: ${escapeHtml(err.message)}
              </td>
            </tr>
          `;
        }
      }
    }

    function renderStockMovementsKpis(k = {}) {
      const elEntradas = document.getElementById('stockKpiTotalEntradas');
      const elEntradasSub = document.getElementById('stockKpiEntradasSub');
      const elSaidas = document.getElementById('stockKpiTotalSaidas');
      const elSaidasSub = document.getElementById('stockKpiSaidasSub');
      const elSaidasVenda = document.getElementById('stockKpiSaidasVenda');
      const elSaidasManual = document.getElementById('stockKpiSaidasManual');
      const elSaldo = document.getElementById('stockKpiSaldo');

      if (elEntradas) elEntradas.textContent = `+${k.total_itens_entrada || 0} un.`;
      if (elEntradasSub) elEntradasSub.textContent = `${k.itens_entrada_manual || 0} manual • ${k.itens_estorno || 0} estornos`;
      if (elSaidas) elSaidas.textContent = `-${k.total_itens_saida || 0} un.`;
      if (elSaidasSub) elSaidasSub.textContent = `${k.itens_saida_venda || 0} vendas • ${k.itens_saida_manual || 0} manuais`;
      if (elSaidasVenda) elSaidasVenda.textContent = `${k.itens_saida_venda || 0} un.`;
      if (elSaidasManual) elSaidasManual.textContent = `${k.itens_saida_manual || 0} un.`;
      if (elSaldo) {
        const saldo = k.saldo_itens || 0;
        const sinal = saldo > 0 ? '+' : '';
        elSaldo.textContent = `${sinal}${saldo} un.`;
        elSaldo.style.color = saldo >= 0 ? '#15803d' : '#dc2626';
      }
    }

    function renderStockMovementsTable(movs = []) {
      const tbody = document.getElementById('stockMovementsTableBody');
      if (!tbody) return;

      if (movs.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="9" style="padding: 40px; text-align: center; color: var(--text-muted);">
              Nenhuma movimentação de estoque encontrada para os filtros selecionados.
            </td>
          </tr>
        `;
        return;
      }

      let html = '';
      movs.forEach(m => {
        const dataFmt = parseSqliteDate(m.criado_em).toLocaleString('pt-BR', {
          day: '2-digit', month: '2-digit', year: 'numeric',
          hour: '2-digit', minute: '2-digit'
        });

        const isEntrada = m.fluxo === 'ENTRADA';
        const qtdSinal = isEntrada ? `+${m.quantidade}` : `-${m.quantidade}`;
        const qtdColor = isEntrada ? '#15803d' : (m.tipo === 'VENDA' ? '#2563eb' : '#d97706');

        let badgeIcon = '';
        if (m.tipo === 'VENDA') {
          badgeIcon = `<svg class="ui-icon" viewBox="0 0 24 24" style="width: 12px; height: 12px;"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>`;
        } else if (m.tipo === 'SAIDA_MANUAL') {
          badgeIcon = `<svg class="ui-icon" viewBox="0 0 24 24" style="width: 12px; height: 12px;"><path d="M12 19V5M5 12l7-7 7 7"/></svg>`;
        } else if (m.tipo === 'ENTRADA_MANUAL') {
          badgeIcon = `<svg class="ui-icon" viewBox="0 0 24 24" style="width: 12px; height: 12px;"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>`;
        } else if (m.tipo === 'ESTORNO') {
          badgeIcon = `<svg class="ui-icon" viewBox="0 0 24 24" style="width: 12px; height: 12px;"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>`;
        }

        const thumb = m.imagem_path
          ? `<img src="${escapeHtml(resolveImgSrc(m.imagem_path))}" style="width: 28px; height: 28px; border-radius: 6px; object-fit: cover; border: 1px solid var(--border-color);" alt="${escapeHtml(m.produto_nome)}">`
          : `<span style="font-size: 16px; color: var(--text-light);"><svg class="ui-icon" viewBox="0 0 24 24" style="width: 16px; height: 16px;"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/></svg></span>`;

        // Botão de atalho para Venda
        let extraActionBtn = '';
        if (m.venda_id) {
          extraActionBtn = `
            <button type="button" class="btn-table-action" onclick="openSaleDetails(${m.venda_id})" title="Ver Comprovante da Venda #${m.venda_id}" style="color: #2563eb;">
              <svg class="ui-icon" viewBox="0 0 24 24" style="width: 14px; height: 14px;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            </button>
          `;
        }

        html += `
          <tr style="border-bottom: 1px solid var(--border-color);">
            <td style="padding: 10px 12px; font-weight: 700; color: var(--text-muted);">#${m.id}</td>
            <td style="padding: 10px 12px; white-space: nowrap; font-size: 12px; color: var(--text-main);">
              ${dataFmt}
            </td>
            <td style="padding: 10px 12px; white-space: nowrap;">
              <span class="${m.badge_class}">
                ${badgeIcon}
                ${m.origem_label}
              </span>
            </td>
            <td style="padding: 10px 12px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                ${thumb}
                <div style="min-width: 0;">
                  <strong style="color: var(--text-main); font-size: 12.5px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 220px;" title="${escapeHtml(m.produto_nome)}">
                    ${escapeHtml(m.produto_nome)}
                  </strong>
                  <span style="font-size: 11px; color: var(--text-muted);">
                    ${escapeHtml(m.categoria_nome)} • #${escapeHtml(m.produto_id)}
                  </span>
                </div>
              </div>
            </td>
            <td style="padding: 10px 12px; text-align: center; font-weight: 800; font-size: 13px; color: ${qtdColor};">
              ${qtdSinal} un.
            </td>
            <td style="padding: 10px 12px; text-align: center; font-size: 12px; color: var(--text-muted); white-space: nowrap;">
              <span style="font-weight: 600;">${m.quantidade_anterior}</span> → <strong style="color: var(--text-main);">${m.quantidade_nova}</strong>
            </td>
            <td style="padding: 10px 12px; font-size: 12px; color: var(--text-muted); max-width: 180px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(m.motivo || '-')}">
              ${escapeHtml(m.motivo || '-')}
            </td>
            <td style="padding: 10px 12px; font-size: 12px; color: var(--text-main); white-space: nowrap;">
              ${escapeHtml(m.usuario_nome)}
            </td>
            <td style="padding: 10px 12px; text-align: center; white-space: nowrap;">
              <div style="display: inline-flex; align-items: center; gap: 4px;">
                <button type="button" class="btn-action-secondary" style="padding: 3px 8px; font-size: 11px;"
                  onclick="openStockMovementDetailsModal(${m.id})" title="Ver raio-x completo desta movimentação">
                  Detalhes
                </button>
                ${extraActionBtn}
              </div>
            </td>
          </tr>
        `;
      });

      tbody.innerHTML = html;
    }

    function renderStockPagination(pag = {}) {
      const total = pag.total || 0;
      const page = pag.page || 1;
      const totalPages = pag.total_pages || 1;

      const info = document.getElementById('stockPaginationInfo');
      if (info) {
        info.textContent = `Exibindo página ${page} de ${totalPages} (Total: ${total} movimentações)`;
      }

      const btnPrev = document.getElementById('btnStockPrevPage');
      const btnNext = document.getElementById('btnStockNextPage');

      if (btnPrev) btnPrev.disabled = page <= 1;
      if (btnNext) btnNext.disabled = page >= totalPages;
    }

    function changeStockReportPage(delta) {
      if (!lastStockReportData || !lastStockReportData.paginacao) return;
      const pag = lastStockReportData.paginacao;
      const newPage = currentStockReportFilter.page + delta;
      if (newPage >= 1 && newPage <= pag.total_pages) {
        currentStockReportFilter.page = newPage;
        loadStockMovementsReportData();
      }
    }

    /**
     * Abre modal de detalhes de uma movimentação com dados de produto, operador e venda
     */
    async function openStockMovementDetailsModal(movId) {
      try {
        const res = await apiRequest(`/api/relatorios/movimentacoes-estoque/${movId}`);
        const m = res.movimentacao;
        const v = res.venda;

        if (!m) return;

        // Cabeçalho
        document.getElementById('movDetTitle').textContent = `Detalhes da Movimentação #${m.id}`;

        // Produto
        document.getElementById('movDetProdNome').textContent = m.produto_nome;
        document.getElementById('movDetProdCat').textContent = m.categoria_nome || 'Geral';
        document.getElementById('movDetProdId').textContent = `#${m.produto_id}`;
        document.getElementById('movDetPrecoCusto').textContent = `R$ ${(m.preco_custo || 0).toFixed(2)}`;
        document.getElementById('movDetPrecoVenda').textContent = `R$ ${(m.preco_venda || 0).toFixed(2)}`;
        document.getElementById('movDetEstoqueAtual').textContent = `${m.estoque_atual || 0} un.`;

        const imgWrap = document.getElementById('movDetProdImgWrap');
        if (imgWrap) {
          if (m.imagem_path) {
            imgWrap.innerHTML = `<img src="${escapeHtml(resolveImgSrc(m.imagem_path))}" style="width: 100%; height: 100%; object-fit: cover;" alt="${escapeHtml(m.produto_nome)}">`;
          } else {
            imgWrap.innerHTML = `<span style="font-size: 24px; color: var(--text-light);"><svg class="ui-icon" viewBox="0 0 24 24"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg></span>`;
          }
        }

        // Ficha
        let tipoBadgeHtml = `<span class="${m.badge_class}">${m.origem_label}</span>`;
        document.getElementById('movDetTipoBadge').innerHTML = tipoBadgeHtml;

        const isEntrada = m.fluxo === 'ENTRADA';
        const sinal = isEntrada ? '+' : '-';
        const color = isEntrada ? '#15803d' : (m.tipo === 'VENDA' ? '#2563eb' : '#dc2626');
        const qtdDisplay = document.getElementById('movDetQtdDisplay');
        if (qtdDisplay) {
          qtdDisplay.textContent = `${sinal}${m.quantidade} un.`;
          qtdDisplay.style.color = color;
        }

        document.getElementById('movDetEstoqueFluxo').textContent = `${m.quantidade_anterior} un. ➔ ${m.quantidade_nova} un.`;
        document.getElementById('movDetDataHora').textContent = parseSqliteDate(m.criado_em).toLocaleString('pt-BR');
        document.getElementById('movDetOperador').textContent = `${m.usuario_nome} (${m.usuario_cargo || 'ADMIN'})`;

        const custoEst = (m.custo_total || 0).toFixed(2);
        const vendaEst = (m.valor_total || 0).toFixed(2);
        document.getElementById('movDetImpactoFin').textContent = `Custo: R$ ${custoEst} | Venda: R$ ${vendaEst}`;

        document.getElementById('movDetMotivo').textContent = m.motivo || 'Nenhuma observação informada.';

        // Venda Vinculada
        const vendaCard = document.getElementById('movDetVendaCard');
        if (vendaCard) {
          if (v && v.id) {
            vendaCard.style.display = 'block';
            document.getElementById('movDetVendaTitle').textContent = `Venda Vinculada #${v.id}`;
            
            const btnVenda = document.getElementById('btnMovDetOpenVenda');
            if (btnVenda) {
              btnVenda.onclick = () => {
                closeModal('modalStockMovementDetails');
                closeModal('modalStockMovementsReport');
                openSaleDetails(v.id);
              };
            }

            const clienteFmt = v.cliente_nome ? `${escapeHtml(v.cliente_nome)}` : 'Consumidor Final';
            const itensCount = Array.isArray(v.itens) ? v.itens.length : 1;
            document.getElementById('movDetVendaSummary').innerHTML = `
              <span><strong>Cliente:</strong> ${clienteFmt}</span>
              <span><strong>Total:</strong> R$ ${(v.total_liquido || 0).toFixed(2)}</span>
              <span><strong>Forma:</strong> ${v.forma_pagamento || '-'}</span>
              <span><strong>Total Itens na Venda:</strong> ${itensCount} produto(s)</span>
              <span><strong>Status:</strong> ${v.status}</span>
            `;
          } else {
            vendaCard.style.display = 'none';
          }
        }

        document.getElementById('modalStockMovementDetails').classList.remove('hidden');

      } catch (err) {
        showMessageModal(`Erro ao abrir detalhes da movimentação: ${err.message}`);
      }
    }

    /**
     * Exporta CSV das movimentações de estoque respeitando os filtros ativos
     */
    async function exportStockMovementsCsv() {
      try {
        let url = `/api/relatorios/movimentacoes-estoque/exportar-csv?tipo=${currentStockReportFilter.tipo}&subtipo=${currentStockReportFilter.subtipo}`;
        if (currentStockReportFilter.periodo === 'custom' && currentStockReportFilter.data_inicio && currentStockReportFilter.data_fim) {
          url += `&data_inicio=${currentStockReportFilter.data_inicio}&data_fim=${currentStockReportFilter.data_fim}`;
        } else {
          url += `&periodo=${currentStockReportFilter.periodo}`;
        }
        if (currentStockReportFilter.busca) {
          url += `&busca=${encodeURIComponent(currentStockReportFilter.busca)}`;
        }

        const csvContent = await apiRequest(url);
        if (!csvContent) throw new Error('Nenhum dado retornado para exportação.');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const downloadUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        const dataHojeStr = new Date().toISOString().split('T')[0];
        a.download = `relatorio_movimentacoes_estoque_${dataHojeStr}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(downloadUrl);

      } catch (err) {
        showMessageModal(`Falha ao exportar CSV: ${err.message}`);
      }
    }


    // ==========================================
    // EXPORTAÇÃO DE VENDAS PARA CSV (EXCEL)
    // ==========================================
    async function exportSalesReportCsv() {
      try {
        let url = '/api/relatorios/exportar-csv';
        if (customDataInicio && customDataFim) {
          url += `?data_inicio=${customDataInicio}&data_fim=${customDataFim}`;
        } else {
          url += `?periodo=${currentReportPeriod}`;
        }
        const csvContent = await apiRequest(url);
        if (csvContent.trim().split(String.fromCharCode(10)).length < 2) {
          showMessageModal('Nenhuma venda encontrada para exportação no período selecionado.');return;
        }

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const fileName = `relatorio_vendas_${currentReportPeriod}_${new Date().toISOString().slice(0, 10)}.csv`;
        const downloadUrl = URL.createObjectURL(blob);
        link.href = downloadUrl;
        link.setAttribute('download', fileName);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(downloadUrl);
      } catch (err) {
        showMessageModal('Erro ao exportar vendas para CSV: ' + err.message);
      }
    }
