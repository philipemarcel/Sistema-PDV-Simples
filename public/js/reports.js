    // ==========================================
    // MÓDULO 4: RELATÓRIOS AVANÇADOS & DASHBOARD
    // ==========================================
    let currentReportPeriod = 'hoje';
    let currentReportPage = 1;
    let customDataInicio = null;
    let customDataFim = null;
    let lastReportData = null;
    let activePromosList = [];

    function parsePromotionDate(value, isEnd = false) {
      if (value === null || value === undefined) return null;
      const raw = String(value).trim();
      if (!raw) return null;

      const dateOnlyMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (dateOnlyMatch) {
        const y = Number(dateOnlyMatch[1]);
        const m = Number(dateOnlyMatch[2]) - 1;
        const d = Number(dateOnlyMatch[3]);
        return isEnd
          ? new Date(y, m, d, 23, 59, 59, 999)
          : new Date(y, m, d, 0, 0, 0, 0);
      }

      const localDateTimeMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/);
      if (localDateTimeMatch) {
        const y = Number(localDateTimeMatch[1]);
        const m = Number(localDateTimeMatch[2]) - 1;
        const d = Number(localDateTimeMatch[3]);
        const hh = Number(localDateTimeMatch[4]);
        const mm = Number(localDateTimeMatch[5]);
        const ss = localDateTimeMatch[6] !== undefined ? Number(localDateTimeMatch[6]) : (isEnd ? 59 : 0);
        const ms = localDateTimeMatch[7] !== undefined ? Number(localDateTimeMatch[7].padEnd(3, '0')) : (isEnd ? 999 : 0);
        return new Date(y, m, d, hh, mm, ss, ms);
      }

      const parsed = new Date(raw);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
    window.parsePromotionDate = parsePromotionDate;

    async function fetchActivePromotions() {
      try {
        const res = await apiRequest('/api/promocoes');
        activePromosList = res.promocoes || [];
        if (typeof renderPosCart === 'function' && Array.isArray(posCart) && posCart.length > 0) {
          renderPosCart();
        }
        if (typeof refreshPosCatalogWithPromos === 'function') {
          refreshPosCatalogWithPromos();
        }
        if (typeof refreshProductsTableWithPromos === 'function') {
          refreshProductsTableWithPromos();
        }
      } catch (err) {
        console.error('Falha ao sincronizar promoções ativas:', err);
      }
    }

    function calculateItemPromoDiscount(item) {
      if (!item || !activePromosList || activePromosList.length === 0) {
        return { descontoUnit: 0, promoNome: null, promoTipoDesconto: null, promoValorDesconto: 0 };
      }

      const unitPrice = Number(item.preco_venda ?? item.preco ?? item.preco_unitario ?? 0);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        return { descontoUnit: 0, promoNome: null, promoTipoDesconto: null, promoValorDesconto: 0 };
      }

      const itemProdId = item.produto_id !== undefined && item.produto_id !== null
        ? String(item.produto_id).trim()
        : (item.id !== undefined && item.id !== null ? String(item.id).trim() : '');
      const itemCatId = item.categoria_id !== undefined && item.categoria_id !== null
        ? String(item.categoria_id).trim()
        : '';

      const now = new Date();
      let bestDiscount = 0;
      let appliedPromo = null;

      for (const p of activePromosList) {
        const isAtivo = (p.ativo === 1 || p.ativo === '1' || p.ativo === true);
        if (!isAtivo) continue;

        const startDate = parsePromotionDate(p.data_inicio, false);
        const endDate = parsePromotionDate(p.data_fim, true);
        if (startDate && startDate > now) continue;
        if (endDate && endDate < now) continue;

        const tipoAlvo = String(p.tipo_alvo || '').trim().toUpperCase();
        const targetIds = String(p.alvo_id ?? '').split(',').map(s => s.trim()).filter(Boolean);
        let matches = false;

        if (tipoAlvo === 'PRODUTO') {
          if (itemProdId && targetIds.includes(itemProdId)) {
            matches = true;
          }
        } else if (tipoAlvo === 'CATEGORIA') {
          if (itemCatId && targetIds.includes(itemCatId)) {
            matches = true;
          }
        }

        if (matches) {
          let rawDesc = 0;
          if (p.tipo_desconto === 'PORCENTAGEM') {
            rawDesc = (unitPrice * Number(p.valor_desconto)) / 100;
          } else {
            rawDesc = Math.min(unitPrice, Number(p.valor_desconto));
          }
          const desc = Math.min(unitPrice, Math.max(0, Math.round((rawDesc + Number.EPSILON) * 100) / 100));
          if (desc > bestDiscount) {
            bestDiscount = desc;
            appliedPromo = p;
          }
        }
      }
      return {
        descontoUnit: bestDiscount,
        promoNome: appliedPromo ? appliedPromo.nome : null,
        promoTipoDesconto: appliedPromo ? appliedPromo.tipo_desconto : null,
        promoValorDesconto: appliedPromo ? Number(appliedPromo.valor_desconto) : 0
      };
    }

    let currentReportPieMode = 'pagamentos';
    let currentReportSubTab = 'visao-geral';
    let accProductSearchQuery = '';
    let repLocalSalesSearchQuery = '';

    const REPORT_SUBTAB_MAP = {
      'visao-geral': { btnId: 'btnRepSubTabVisaoGeral', panelId: 'repSubTabVisaoGeral' },
      'contabilidade': { btnId: 'btnRepSubTabContabilidade', panelId: 'repSubTabContabilidade' },
      'vendas': { btnId: 'btnRepSubTabVendas', panelId: 'repSubTabVendas' },
      'categorias': { btnId: 'btnRepSubTabCategorias', panelId: 'repSubTabCategorias' }
    };

    function getReportPeriodHumanLabel() {
      if (customDataInicio && customDataFim) {
        const fmtDate = (iso) => {
          const parts = String(iso || '').split('-');
          return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
        };
        return `${fmtDate(customDataInicio)} a ${fmtDate(customDataFim)}`;
      }
      const labels = {
        hoje: 'Hoje',
        semana: 'Últimos 7 dias',
        mes: 'Este mês',
        todos: 'Todo o histórico'
      };
      return labels[currentReportPeriod] || 'Período personalizado';
    }

    function updateReportHeaderPeriodSummary(res) {
      const m = (res && res.metricas) || {};
      const periodLabel = getReportPeriodHumanLabel();
      const qtdVendas = Number(m.quantidade_vendas || 0);
      const summaryEl = document.getElementById('repHeaderPeriodSummary');
      if (summaryEl) {
        summaryEl.textContent = `${periodLabel} · ${qtdVendas} venda${qtdVendas === 1 ? '' : 's'}`;
      }
      const accLabelEl = document.getElementById('accPeriodoLabel');
      if (accLabelEl) {
        accLabelEl.textContent = `Período apurado: ${periodLabel} (${qtdVendas} operação${qtdVendas === 1 ? '' : 'ões'} considerada${qtdVendas === 1 ? '' : 's'})`;
      }
      const cv = (res && res.detalhamento_custo_venda) || {};
      const overviewAccEl = document.getElementById('repOverviewAccPreviewText');
      if (overviewAccEl) {
        const liq = Number(m.total_liquido_real || 0);
        const cmv = Number(cv.custo_total_cmv || 0);
        const lucro = Number(cv.lucro_total ?? (liq - cmv));
        overviewAccEl.textContent = `Líquido ${fmtRepBrl(liq)} · CMV ${fmtRepBrl(cmv)} · Lucro ${fmtRepBrl(lucro)}`;
      }
    }

    function switchReportSubTab(tabName) {
      const targetTab = REPORT_SUBTAB_MAP[tabName] ? tabName : 'visao-geral';
      currentReportSubTab = targetTab;

      Object.entries(REPORT_SUBTAB_MAP).forEach(([key, cfg]) => {
        const isSelected = key === targetTab;
        const btn = document.getElementById(cfg.btnId);
        const panel = document.getElementById(cfg.panelId);
        if (btn) {
          btn.classList.toggle('active', isSelected);
          btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        }
        if (panel) {
          panel.classList.toggle('hidden', !isSelected);
        }
      });

      const scrollArea = document.getElementById('mainScrollArea');
      if (scrollArea && scrollArea.scrollTop > 120) {
        scrollArea.scrollTop = 0;
      }

      if (targetTab === 'visao-geral' && lastReportData) {
        requestAnimationFrame(() => {
          renderRevenuePieChart();
          renderTimelineSvg(lastReportData.graficos?.timeline || []);
          updateHeroSparkline(lastReportData.graficos?.timeline || []);
        });
      }

      if (typeof window.refreshUniversalTables === 'function') {
        requestAnimationFrame(() => window.refreshUniversalTables());
      }
    }

    function setReportPeriod(periodo) {
      currentReportPeriod = periodo;
      customDataInicio = null;
      customDataFim = null;
      document.getElementById('repDataInicio').value = '';
      document.getElementById('repDataFim').value = '';
      currentReportPage = 1;

      document.getElementById('pillPeriodoHoje')?.classList.toggle('active', periodo === 'hoje');
      document.getElementById('pillPeriodoSemana')?.classList.toggle('active', periodo === 'semana');
      document.getElementById('pillPeriodoMes')?.classList.toggle('active', periodo === 'mes');
      document.getElementById('pillPeriodoTodos')?.classList.toggle('active', periodo === 'todos');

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
      document.getElementById('pillPeriodoHoje')?.classList.remove('active');
      document.getElementById('pillPeriodoSemana')?.classList.remove('active');
      document.getElementById('pillPeriodoMes')?.classList.remove('active');
      document.getElementById('pillPeriodoTodos')?.classList.remove('active');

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
        updateReportHeaderPeriodSummary(res);
        const costNotice = document.getElementById('historicalCostNotice');
        if (costNotice) {
          costNotice.textContent = m.itens_custo_historico_estimado
            ? 'Este período inclui custos estimados de vendas antigas. O custo original desses itens não foi registrado.'
            : '';
          costNotice.classList.toggle('hidden', !m.itens_custo_historico_estimado);
        }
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

        // 1.5 Gráfico em Pizza: Porcentagem de Faturamento
        renderRevenuePieChart();

        // 2. Gráfico 1: Timeline de Vendas & Sparkline do Hero Card
        renderTimelineSvg(res.graficos?.timeline || []);
        updateHeroSparkline(res.graficos?.timeline || []);

        // 3. Gráfico 2: Saída por Categorias e detalhamento
        const saidasCat = res.graficos?.saidas_por_categoria || [];
        renderCategoryCharts(saidasCat, m.total_liquido_real || 0);

        // 4. Tabela Geral de Vendas Paginada
        renderSalesTable(res.vendas || []);

        // 4.1 Abas de Contabilidade & DRE e Informações de Vendas
        renderAccountingTab();
        renderSalesInfoTabSections();

        // 5. Paginação (50 por página)
        const pag = res.paginacao || { page: 1, total: 0, total_pages: 1 };
        document.getElementById('salesPaginationText').textContent =
          `Exibindo página ${pag.page} de ${pag.total_pages} (Total: ${pag.total} vendas registradas)`;
        document.getElementById('btnPrevSalesPage').disabled = (pag.page <= 1);
        document.getElementById('btnNextSalesPage').disabled = (pag.page >= pag.total_pages);

        if (typeof window.refreshUniversalTables === 'function') {
          requestAnimationFrame(() => window.refreshUniversalTables());
        }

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

    function replayPanelTransition(el) {
      if (!el) return;
      el.classList.remove('is-panel-revealing');
      void el.offsetWidth;
      el.classList.add('is-panel-revealing');
    }

    function setReportPieMode(mode) {
      currentReportPieMode = mode || 'pagamentos';
      document.getElementById('btnPieModePagamentos')?.classList.toggle('active', currentReportPieMode === 'pagamentos');
      document.getElementById('btnPieModeCategorias')?.classList.toggle('active', currentReportPieMode === 'categorias');
      document.getElementById('btnPieModeComposicao')?.classList.toggle('active', currentReportPieMode === 'composicao');
      renderRevenuePieChart();
      replayPanelTransition(document.getElementById('repPieSvgContainer'));
      replayPanelTransition(document.getElementById('repPieLegendContainer'));
    }
    window.setReportPieMode = setReportPieMode;

    function renderRevenuePieChart() {
      const svgWrap = document.getElementById('repPieSvgContainer');
      const legendWrap = document.getElementById('repPieLegendContainer');
      const subtitleEl = document.getElementById('repPieChartSubtitle');
      if (!svgWrap || !legendWrap) return;

      const res = lastReportData || {};
      const m = res.metricas || {};
      const themePrimary = window.currentCustomization?.colors?.primary || '#d1998c';

      const palette = [
        themePrimary,
        '#10b981',
        '#3b82f6',
        '#8b5cf6',
        '#f59e0b',
        '#ec4899',
        '#06b6d4',
        '#64748b'
      ];

      let slices = [];
      let totalRef = 0;

      if (currentReportPieMode === 'pagamentos') {
        if (subtitleEl) {
          subtitleEl.textContent = 'Participação percentual no faturamento por forma de pagamento';
        }
        const metodos = res.detalhamento_metodos_pagamento?.metodos || res.detalhamento_custo_venda?.metodos_pagamento || [];
        const friendlyNames = {
          'DINHEIRO': 'Dinheiro',
          'PIX': 'PIX',
          'CARTAO_CREDITO': 'Cartão de Crédito',
          'CARTAO_DEBITO': 'Cartão de Débito',
          'CREDITO_LOJA': 'Crediário / Carnê',
          'MULTIPLO': 'Múltiplos Meios',
          'SEM_DETALHAMENTO': 'Outros'
        };
        totalRef = metodos.reduce((acc, item) => acc + (Number(item.valor_total) || 0), 0);
        slices = metodos
          .filter(item => (Number(item.valor_total) || 0) > 0)
          .map((item, idx) => {
            const val = Number(item.valor_total) || 0;
            const pct = totalRef > 0 ? (val / totalRef) * 100 : 0;
            const qtd = Number(item.quantidade || 0);
            return {
              label: friendlyNames[item.forma_pagamento] || item.forma_pagamento,
              value: val,
              pct,
              subtext: `${qtd} ${qtd === 1 ? 'transação' : 'transações'}`,
              color: palette[idx % palette.length]
            };
          });
      } else if (currentReportPieMode === 'categorias') {
        if (subtitleEl) {
          subtitleEl.textContent = 'Participação percentual no faturamento líquido por categoria de produto';
        }
        const cats = res.graficos?.saidas_por_categoria || [];
        totalRef = cats.reduce((acc, c) => acc + (Number(c.faturamento_categoria) || 0), 0);
        slices = cats
          .filter(c => (Number(c.faturamento_categoria) || 0) > 0)
          .map((c, idx) => {
            const val = Number(c.faturamento_categoria) || 0;
            const pct = totalRef > 0 ? (val / totalRef) * 100 : 0;
            const itens = Number(c.total_itens || 0);
            return {
              label: c.categoria_nome || 'Geral',
              value: val,
              pct,
              subtext: `${itens} ${itens === 1 ? 'item vendido' : 'itens vendidos'}`,
              color: palette[idx % palette.length]
            };
          });
      } else {
        if (subtitleEl) {
          subtitleEl.textContent = 'Decomposição contábil entre CMV, lucro, taxas livres da loja e repasse à operadora';
        }
        const cv = (lastReportData && lastReportData.detalhamento_custo_venda) || {};
        const custoTotalCMV = Number(cv.custo_total_cmv || 0);
        const totalAcrLoja = Number(m.total_acrescimo_loja || 0);
        const totalAcrCartao = Number(m.total_acrescimo_cartao || 0);
        const totalLiquidoReal = Number(m.total_liquido_real || 0);
        const lucroTotal = Number(cv.lucro_total ?? (totalLiquidoReal - custoTotalCMV));
        const lucroMercadorias = Math.max(0, Number((lucroTotal - totalAcrLoja).toFixed(2)));

        const rawComp = [
          { label: 'Lucro s/ Produtos', value: lucroMercadorias, subtext: 'Ganho direto sobre as mercadorias vendidas', color: '#10b981' },
          { label: 'CMV (Custo Mercadorias)', value: custoTotalCMV, subtext: 'Custo de reposição dos itens vendidos', color: '#f97316' },
          { label: 'Taxas Livres da Loja', value: totalAcrLoja, subtext: 'Acréscimos a prazo retidos integralmente pela loja', color: themePrimary },
          { label: 'Repasse Maquininha', value: totalAcrCartao, subtext: 'Juros e taxas repassados à operadora do cartão', color: '#64748b' }
        ].filter(item => item.value > 0);

        totalRef = rawComp.reduce((acc, item) => acc + item.value, 0);
        slices = rawComp.map(item => ({
          ...item,
          pct: totalRef > 0 ? (item.value / totalRef) * 100 : 0
        }));
      }

      if (slices.length === 0 || totalRef <= 0) {
        svgWrap.innerHTML = `
          <svg viewBox="0 0 220 220" style="width: 195px; height: 195px;">
            <circle cx="110" cy="110" r="82" fill="#f8fafc" stroke="#e2e8f0" stroke-width="2" stroke-dasharray="6,4" />
            <circle cx="110" cy="110" r="44" fill="#ffffff" stroke="#f1f5f9" stroke-width="1.5" />
            <text x="110" y="106" text-anchor="middle" font-size="13" font-weight="800" fill="#94a3b8">0,0%</text>
            <text x="110" y="123" text-anchor="middle" font-size="10.5" font-weight="600" fill="#cbd5e1">Sem vendas</text>
          </svg>
        `;
        legendWrap.innerHTML = `
          <div style="grid-column: 1 / -1; padding: 24px 18px; text-align: center; background: #faf8f7; border: 1px dashed var(--border-color); border-radius: 12px; color: var(--text-muted); font-size: 13px;">
            <strong style="color: var(--text-main); display: block; margin-bottom: 4px;">Nenhum faturamento registrado neste período</strong>
            Selecione outro período acima (ex: <strong>Esta Semana</strong>, <strong>Este Mês</strong> ou <strong>Todo o Período</strong>) ou realize uma venda para visualizar as fatias percentuais.
          </div>
        `;
        return;
      }

      const cx = 115;
      const cy = 115;
      const r = 92;
      const innerR = 44;
      let currentAngle = -Math.PI / 2;
      let pathsHtml = '';
      let labelsHtml = '';

      slices.forEach((slice, idx) => {
        const fraction = Math.max(0, Math.min(1, slice.pct / 100));
        const sliceAngle = fraction * Math.PI * 2;
        const midAngle = currentAngle + sliceAngle / 2;
        const pctFmt = slice.pct.toFixed(1).replace('.', ',') + '%';
        const valFmt = `R$ ${slice.value.toFixed(2).replace('.', ',')}`;

        if (slices.length === 1 || fraction >= 0.9995) {
          pathsHtml += `
            <circle class="pie-slice-path" data-slice-idx="${idx}" cx="${cx}" cy="${cy}" r="${r}" fill="${slice.color}" stroke="#ffffff" stroke-width="2">
              <title>${escapeHtml(slice.label)}: ${valFmt} (${pctFmt})</title>
            </circle>
          `;
          labelsHtml += `
            <text x="${cx}" y="${cy - r * 0.62}" text-anchor="middle" dominant-baseline="central" font-size="11.5" font-weight="800" fill="#ffffff" style="pointer-events: none; text-shadow: 0 1px 2px rgba(0,0,0,0.35);">100%</text>
          `;
        } else if (fraction > 0) {
          const x1 = cx + r * Math.cos(currentAngle);
          const y1 = cy + r * Math.sin(currentAngle);
          const endAngle = currentAngle + sliceAngle;
          const x2 = cx + r * Math.cos(endAngle);
          const y2 = cy + r * Math.sin(endAngle);
          const largeArc = sliceAngle > Math.PI ? 1 : 0;

          const d = [
            `M ${cx} ${cy}`,
            `L ${x1.toFixed(2)} ${y1.toFixed(2)}`,
            `A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
            'Z'
          ].join(' ');

          pathsHtml += `
            <path class="pie-slice-path" data-slice-idx="${idx}" d="${d}" fill="${slice.color}" stroke="#ffffff" stroke-width="2" stroke-linejoin="round">
              <title>${escapeHtml(slice.label)}: ${valFmt} (${pctFmt})</title>
            </path>
          `;

          if (slice.pct >= 7) {
            const labelRadius = (r + innerR) / 2 + 4;
            const lx = cx + labelRadius * Math.cos(midAngle);
            const ly = cy + labelRadius * Math.sin(midAngle);
            labelsHtml += `
              <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="10.5" font-weight="800" fill="#ffffff" style="pointer-events: none; text-shadow: 0 1px 2px rgba(0,0,0,0.4);">${Math.round(slice.pct)}%</text>
            `;
          }

          currentAngle = endAngle;
        }
      });

      const totalFmt = totalRef >= 1000
        ? `R$ ${(totalRef / 1000).toFixed(1).replace('.', ',')}k`
        : `R$ ${totalRef.toFixed(2).replace('.', ',')}`;

      svgWrap.innerHTML = `
        <svg viewBox="0 0 230 230" style="width: 215px; height: 215px; overflow: visible;">
          ${pathsHtml}
          ${labelsHtml}
          <circle cx="${cx}" cy="${cy}" r="${innerR}" fill="#ffffff" stroke="#f1f5f9" stroke-width="2" />
          <text id="repPieCenterLabel" x="${cx}" y="${cy - 6}" text-anchor="middle" font-size="10" font-weight="700" fill="#64748b" style="text-transform: uppercase;">Total</text>
          <text id="repPieCenterValue" x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="12" font-weight="800" fill="#0f172a">${totalFmt}</text>
        </svg>
      `;

      if (currentReportPieMode === 'composicao') {
        const cv = (lastReportData && lastReportData.detalhamento_custo_venda) || {};
        const totalBruto = Number(m.total_bruto || 0);
        const totalDesc = Number(m.total_desconto || 0);
        const totalAcrLoja = Number(m.total_acrescimo_loja || 0);
        const totalAcrCartao = Number(m.total_acrescimo_cartao || 0);
        const totalLiquidoReal = Number(m.total_liquido_real || 0);
        const totalTransacionado = Number(m.total_transacionado ?? (totalLiquidoReal + totalAcrCartao));
        const totalEstornado = Number(m.total_estornado || 0);
        const qtdEstornos = Number(m.quantidade_estornos || 0);
        const custoTotalCMV = Number(cv.custo_total_cmv || 0);
        const lucroTotal = Number(cv.lucro_total ?? (totalLiquidoReal - custoTotalCMV));
        const lucroMercadorias = Math.max(0, Number((lucroTotal - totalAcrLoja).toFixed(2)));
        const margemMedia = Number(cv.margem_media_pct || (totalLiquidoReal > 0 ? (lucroTotal / totalLiquidoReal) * 100 : 0));
        const pctBase = totalTransacionado > 0 ? totalTransacionado : totalLiquidoReal;
        const fmtBrl = (v) => `R$ ${Number(v || 0).toFixed(2).replace('.', ',')}`;
        const fmtPct = (v) => `${Number(v || 0).toFixed(1).replace('.', ',')}%`;

        const qtdVendas = Number(m.quantidade_vendas || 0);
        const hasAdjustments = totalDesc > 0.005 || totalAcrLoja > 0.005 || Math.abs(totalBruto - totalLiquidoReal) > 0.005;
        const candidateRows = [
          {
            include: true,
            op: '=',
            rowCls: 'is-subtotal-row',
            label: 'Total da Loja (Líquido)',
            color: '#0284c7',
            valStr: fmtBrl(totalLiquidoReal),
            pct: pctBase > 0 ? (totalLiquidoReal / pctBase) * 100 : 0,
            pctText: pctBase > 0 ? `${fmtPct((totalLiquidoReal / pctBase) * 100)} do total` : `${qtdVendas} venda${qtdVendas === 1 ? '' : 's'}`,
            subtext: 'Dinheiro efetivo da loja: produtos menos descontos mais juros próprios.'
          },
          {
            include: true,
            op: '=',
            rowCls: 'is-result-row',
            sliceLabel: totalAcrLoja <= 0.005 ? 'Lucro s/ Produtos' : null,
            label: 'Lucro Final da Loja',
            color: '#059669',
            valStr: fmtBrl(lucroTotal),
            pct: totalLiquidoReal > 0 ? Math.max(0, (lucroTotal / totalLiquidoReal) * 100) : 0,
            pctText: `Margem ${fmtPct(margemMedia)}`,
            subtext: 'Ganho líquido final do período (total da loja menos o custo dos produtos).'
          },
          {
            include: custoTotalCMV > 0.005,
            op: '-',
            rowCls: '',
            sliceLabel: 'CMV (Custo Mercadorias)',
            label: 'Custo dos Produtos (CMV)',
            color: '#f97316',
            valStr: fmtBrl(custoTotalCMV),
            pct: pctBase > 0 ? (custoTotalCMV / pctBase) * 100 : 0,
            pctText: pctBase > 0 ? `${fmtPct((custoTotalCMV / pctBase) * 100)} do total` : '0,0% do total',
            subtext: 'Quanto custaram os produtos vendidos para repor o estoque.'
          },
          {
            include: lucroMercadorias > 0.005 && totalAcrLoja > 0.005,
            op: '=',
            rowCls: '',
            sliceLabel: 'Lucro s/ Produtos',
            label: 'Lucro Só dos Produtos',
            color: '#10b981',
            valStr: fmtBrl(lucroMercadorias),
            pct: pctBase > 0 ? (lucroMercadorias / pctBase) * 100 : 0,
            pctText: pctBase > 0 ? `${fmtPct((lucroMercadorias / pctBase) * 100)} do total` : '0,0% do total',
            subtext: 'Ganho direto apenas na venda das mercadorias (já descontando o custo).'
          },
          {
            include: totalAcrLoja > 0.005,
            op: '+',
            rowCls: '',
            sliceLabel: 'Taxas Livres da Loja',
            label: 'Juros e Taxas da Loja',
            color: themePrimary,
            valStr: fmtBrl(totalAcrLoja),
            pct: pctBase > 0 ? (totalAcrLoja / pctBase) * 100 : 0,
            pctText: pctBase > 0 ? `${fmtPct((totalAcrLoja / pctBase) * 100)} do total` : '0,0% do total',
            subtext: 'Juros de crediário ou parcelamento que ficam integralmente com a loja.'
          },
          {
            include: totalBruto > 0.005 && hasAdjustments,
            op: '+',
            rowCls: '',
            label: 'Preço dos Produtos',
            color: '#1e293b',
            valStr: fmtBrl(totalBruto),
            pct: null,
            pctText: `${qtdVendas} venda${qtdVendas === 1 ? '' : 's'}`,
            subtext: 'Valor dos produtos pelo preço à vista antes de descontos ou juros.'
          },
          {
            include: totalDesc > 0.005,
            op: '-',
            rowCls: '',
            label: 'Descontos Dados',
            color: '#f59e0b',
            valStr: `- ${fmtBrl(totalDesc)}`,
            pct: null,
            pctText: totalBruto > 0 ? `-${fmtPct((totalDesc / totalBruto) * 100)}` : 'Abatido',
            subtext: 'Descontos promocionais e manuais abatidos no caixa.'
          },
          {
            include: totalAcrCartao > 0.005,
            op: '3º',
            rowCls: 'is-thirdparty-row',
            sliceLabel: 'Repasse Maquininha',
            label: 'Taxa da Maquininha (Cartão)',
            color: '#64748b',
            valStr: fmtBrl(totalAcrCartao),
            pct: pctBase > 0 ? (totalAcrCartao / pctBase) * 100 : 0,
            pctText: pctBase > 0 ? `${fmtPct((totalAcrCartao / pctBase) * 100)} repassado` : 'Repassado',
            subtext: 'Acréscimo cobrado no cartão e repassado à operadora; não entra no lucro da loja.'
          },
          {
            include: qtdEstornos > 0 || totalEstornado > 0.005,
            op: 'i',
            rowCls: '',
            label: 'Devoluções / Cancelamentos',
            color: '#dc2626',
            valStr: fmtBrl(totalEstornado),
            pct: null,
            pctText: `${qtdEstornos} estorno${qtdEstornos === 1 ? '' : 's'}`,
            subtext: 'Vendas devolvidas ou canceladas no período (já descontadas dos valores acima).'
          }
        ];
        const accountingRows = candidateRows.filter((row) => row.include);

        const compHeaderHtml = `<div class="pie-legend-table-header"><span>Etapa / Descrição</span><span style="text-align:right;">Valor</span><span style="text-align:center;">Participação</span></div>`;
        legendWrap.innerHTML = compHeaderHtml + accountingRows.map((row) => {
          const matchedSliceIdx = row.sliceLabel ? slices.findIndex(s => s.label === row.sliceLabel) : -1;
          const idxAttr = matchedSliceIdx >= 0 ? ` data-legend-idx="${matchedSliceIdx}"` : '';
          const barHtml = row.pct !== null
            ? `<div class="pie-legend-bar-track"><div class="pie-legend-bar-fill" style="width: ${Math.min(100, Math.max(row.pct > 0 ? 2 : 0, row.pct)).toFixed(1)}%; background: ${row.color};"></div></div>`
            : '';
          return `
            <div class="pie-legend-row ${row.rowCls}"${idxAttr}>
              <div class="pie-legend-row-main">
                <div class="pie-legend-row-left">
                  <span class="pie-legend-dot" style="background: ${row.color};"></span>
                  <span class="pie-legend-op-chip">${escapeHtml(row.op)}</span>
                  <div class="pie-legend-title-wrap">
                    <div class="pie-legend-title-line">
                      <span>${escapeHtml(row.label)}</span>
                      <button type="button" class="info-tip-btn" data-info-tip="${escapeHtml(row.subtext)}" aria-label="Detalhe">?</button>
                    </div>
                  </div>
                </div>
                <div class="pie-legend-row-right">
                  <span class="pie-legend-val">${row.valStr}</span>
                  <span class="pie-legend-pct-badge" style="background: ${row.color}1a; color: ${row.color};">${escapeHtml(row.pctText)}</span>
                </div>
              </div>
              ${barHtml}
            </div>
          `;
        }).join('');
      } else {
        const colName = currentReportPieMode === 'categorias' ? 'Categoria' : 'Pagamento';
        const stdHeaderHtml = `<div class="pie-legend-table-header"><span>${colName}</span><span style="text-align:right;">Valor</span><span style="text-align:center;">Participação</span></div>`;
        legendWrap.innerHTML = stdHeaderHtml + slices.map((slice, idx) => {
          const pctFmt = slice.pct.toFixed(1).replace('.', ',') + '%';
          const valFmt = `R$ ${slice.value.toFixed(2).replace('.', ',')}`;
          return `
            <div class="pie-legend-row" data-legend-idx="${idx}">
              <div class="pie-legend-row-main">
                <div class="pie-legend-row-left">
                  <span class="pie-legend-dot" style="background: ${slice.color};"></span>
                  <div class="pie-legend-title-wrap">
                    <div class="pie-legend-title-line" title="${escapeHtml(slice.label)}">
                      <span>${escapeHtml(slice.label)}</span>
                    </div>
                    <div class="pie-legend-desc">${escapeHtml(slice.subtext)}</div>
                  </div>
                </div>
                <div class="pie-legend-row-right">
                  <span class="pie-legend-val">${valFmt}</span>
                  <span class="pie-legend-pct-badge" style="background: ${slice.color}1f; color: ${slice.color};">${pctFmt}</span>
                </div>
              </div>
              <div class="pie-legend-bar-track">
                <div class="pie-legend-bar-fill" style="width: ${Math.min(100, Math.max(2, slice.pct)).toFixed(1)}%; background: ${slice.color};"></div>
              </div>
            </div>
          `;
        }).join('');
      }

      // Interatividade entre fatias da pizza e lista de legenda
      const centerLabel = document.getElementById('repPieCenterLabel');
      const centerVal = document.getElementById('repPieCenterValue');

      const highlightSlice = (idx) => {
        const s = slices[idx];
        if (!s) return;
        if (centerLabel) centerLabel.textContent = s.label.length > 12 ? s.label.slice(0, 11) + '…' : s.label;
        if (centerVal) {
          centerVal.textContent = `${s.pct.toFixed(1).replace('.', ',')}%`;
          centerVal.setAttribute('fill', s.color);
        }
      };

      const resetSliceHighlight = () => {
        if (centerLabel) centerLabel.textContent = 'Total';
        if (centerVal) {
          centerVal.textContent = totalFmt;
          centerVal.setAttribute('fill', '#0f172a');
        }
      };

      svgWrap.querySelectorAll('.pie-slice-path').forEach(el => {
        const idx = parseInt(el.getAttribute('data-slice-idx'), 10);
        el.addEventListener('mouseenter', () => highlightSlice(idx));
        el.addEventListener('mouseleave', resetSliceHighlight);
      });

      legendWrap.querySelectorAll('.pie-legend-row[data-legend-idx]').forEach(card => {
        const idx = parseInt(card.getAttribute('data-legend-idx'), 10);
        card.addEventListener('mouseenter', () => highlightSlice(idx));
        card.addEventListener('mouseleave', resetSliceHighlight);
      });
    }
    window.renderRevenuePieChart = renderRevenuePieChart;

    function updateHeroSparkline(timeline = []) {
      const areaEl = document.getElementById('heroSparklineArea');
      const strokeEl = document.getElementById('heroSparklinePathStroke');
      const circleEl = document.getElementById('heroSparklineCircle');
      if (!areaEl || !strokeEl || !circleEl) return;

      if (!Array.isArray(timeline) || timeline.length === 0) {
        areaEl.setAttribute('d', 'M 0,38 L 300,38 L 300,42 L 0,42 Z');
        strokeEl.setAttribute('d', 'M 0,38 L 300,38');
        circleEl.setAttribute('cx', '300');
        circleEl.setAttribute('cy', '38');
        return;
      }

      const series = timeline.length === 1
        ? [{ total_valor: 0 }, timeline[0]]
        : timeline;
      const vals = series.map(t => Number(t.total_valor) || 0);
      const maxV = Math.max(...vals, 10);
      const pts = vals.map((v, i) => {
        const x = (i / (vals.length - 1)) * 296;
        const y = 36 - (v / maxV) * 28;
        return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
      });

      let d = `M ${pts[0].x},${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cpX = Number(((p0.x + p1.x) / 2).toFixed(1));
        d += ` C ${cpX},${p0.y} ${cpX},${p1.y} ${p1.x},${p1.y}`;
      }

      const lastPt = pts[pts.length - 1];
      strokeEl.setAttribute('d', d);
      areaEl.setAttribute('d', `${d} L ${lastPt.x},42 L 0,42 Z`);
      circleEl.setAttribute('cx', String(lastPt.x));
      circleEl.setAttribute('cy', String(lastPt.y));
    }

    function normalizeReportTimelineSeries(rawData = []) {
      const list = Array.isArray(rawData) ? rawData : [];
      if (list.length === 0) return [];

      // Se o período ativo for 'semana' (sem filtro customizado), exibe todos os 7 dias da semana (D-6 até Hoje)
      if (!customDataInicio && (currentReportPeriod === 'semana' || currentReportPeriod === 'semanal')) {
        const result = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const dia = String(d.getDate()).padStart(2, '0');
          const mes = String(d.getMonth() + 1).padStart(2, '0');
          const ano = d.getFullYear();
          const shortLabel = `${dia}/${mes}`;
          const fullLabel = `${dia}/${mes}/${ano}`;
          const isoKey = `${ano}-${mes}-${dia}`;

          const match = list.find(t =>
            t.tempo_chave === isoKey ||
            t.tempo_label === fullLabel ||
            t.tempo_label === shortLabel ||
            (typeof t.tempo_label === 'string' && t.tempo_label.startsWith(shortLabel))
          );

          result.push({
            tempo_chave: isoKey,
            tempo_label: i === 0 ? `Hoje (${shortLabel})` : shortLabel,
            total_valor: match ? Number(match.total_valor || 0) : 0,
            total_bruto: match ? Number(match.total_bruto || match.total_valor || 0) : 0,
            total_vendas: match ? Number(match.total_vendas || 0) : 0
          });
        }
        return result;
      }

      // Se houver apenas 1 ponto de venda (ex: 'hoje' em uma única hora, ou 1 único dia vendido no mês),
      // cria pontos de contexto antes e depois para desenhar a curva de evolução completa
      if (list.length === 1) {
        const only = list[0];
        const hourMatch = String(only.tempo_label || '').match(/^(\d{2}):00$/);
        if (hourMatch) {
          const h = parseInt(hourMatch[1], 10);
          const startH = Math.max(0, h - 3);
          const endH = Math.min(23, Math.max(h + 2, new Date().getHours()));
          const hourlySeries = [];
          for (let cur = startH; cur <= endH; cur++) {
            const lbl = `${String(cur).padStart(2, '0')}:00`;
            if (cur === h) {
              hourlySeries.push({
                ...only,
                tempo_label: lbl,
                total_valor: Number(only.total_valor || 0),
                total_vendas: Number(only.total_vendas || 0)
              });
            } else {
              hourlySeries.push({
                tempo_chave: lbl,
                tempo_label: lbl,
                total_valor: 0,
                total_bruto: 0,
                total_vendas: 0
              });
            }
          }
          if (hourlySeries.length >= 2) return hourlySeries;
        }

        return [
          { tempo_chave: 'inicio', tempo_label: 'Início do Período', total_valor: 0, total_bruto: 0, total_vendas: 0 },
          {
            ...only,
            total_valor: Number(only.total_valor || 0),
            total_vendas: Number(only.total_vendas || 0)
          }
        ];
      }

      return list.map(item => ({
        ...item,
        total_valor: Number(item.total_valor || 0),
        total_vendas: Number(item.total_vendas || 0)
      }));
    }

    function renderTimelineSvg(data = []) {
      const container = document.getElementById('timelineChartContainer');
      if (!container) return;

      if (!data || data.length === 0) {
        container.innerHTML = `
          <div class="empty-report-box">
            <div class="empty-report-icon">${AppIcons.reports}</div>
            <div class="empty-report-title">Sem vendas registradas neste período</div>
            <div class="empty-report-desc">As movimentações do caixa e o gráfico de faturamento serão exibidos aqui assim que novas vendas forem concluídas ou ao selecionar outro período acima.</div>
          </div>
        `;
        return;
      }

      const series = normalizeReportTimelineSeries(data);
      const themePrimary = window.currentCustomization?.colors?.primary || '#d1998c';

      const rawMax = Math.max(...series.map(d => Number(d.total_valor) || 0), 10);
      const maxVal = Math.ceil(rawMax * 1.18);
      const svgWidth = Math.max(container.clientWidth || 620, 420);
      const svgHeight = 220;
      const padLeft = 62;
      const padRight = 28;
      const padTop = 26;
      const padBottom = 34;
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
          <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${svgWidth - padRight}" y2="${y.toFixed(1)}" stroke="#f1e6e8" stroke-width="1" ${dashAttr} />
          <text x="${padLeft - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="#9e858f">${displayVal}</text>
        `;
      });

      const count = series.length;
      const points = series.map((item, idx) => {
        const x = padLeft + (idx / Math.max(1, count - 1)) * plotWidth;
        const val = Number(item.total_valor) || 0;
        const y = baselineY - (val / maxVal) * plotHeight;
        return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), item, val, idx };
      });

      // Curva suave Cubic Bezier com tangentes horizontais (sem overshoot abaixo de zero)
      let curvePath = `M ${points[0].x},${points[0].y}`;
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i];
        const p1 = points[i + 1];
        const cpX = Number(((p0.x + p1.x) / 2).toFixed(1));
        curvePath += ` C ${cpX},${p0.y} ${cpX},${p1.y} ${p1.x},${p1.y}`;
      }

      const areaPath = `${curvePath} L ${points[points.length - 1].x},${baselineY} L ${points[0].x},${baselineY} Z`;

      let dotsHtml = '';
      let xLabelsHtml = '';
      let hoverColsHtml = '';
      const stepLabel = count > 14 ? Math.ceil(count / 7) : (count > 8 ? 2 : 1);

      points.forEach((pt, idx) => {
        const hasSales = pt.val > 0;
        const isLast = idx === points.length - 1;
        const circleRadius = hasSales || isLast ? 5.5 : 4;
        const circleFill = hasSales || isLast ? themePrimary : '#ffffff';
        const valShort = pt.val >= 1000
          ? `R$ ${(pt.val / 1000).toFixed(1).replace('.', ',')}k`
          : `R$ ${pt.val.toFixed(2).replace('.', ',')}`;

        dotsHtml += `
          <g style="pointer-events: none;">
            <circle id="repTimelinePoint_${idx}" cx="${pt.x}" cy="${pt.y}" r="${circleRadius}" fill="${circleFill}" stroke="${themePrimary}" stroke-width="2.5" style="transition: all 0.18s ease;" />
            ${hasSales && count <= 10 ? `<text x="${pt.x}" y="${Math.max(14, pt.y - 10)}" text-anchor="middle" font-size="10" font-weight="800" fill="${themePrimary}">${valShort}</text>` : ''}
          </g>
        `;

        if (idx % stepLabel === 0 || idx === points.length - 1) {
          const shortLbl = String(pt.item.tempo_label || '').replace(/\/20\d{2}$/, '');
          xLabelsHtml += `
            <text x="${pt.x}" y="${baselineY + 18}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#725b65">${escapeHtml(shortLbl)}</text>
          `;
        }

        const colLeft = idx === 0 ? padLeft : (points[idx - 1].x + pt.x) / 2;
        const colRight = idx === points.length - 1 ? svgWidth - padRight : (pt.x + points[idx + 1].x) / 2;
        hoverColsHtml += `
          <rect class="rep-timeline-hover-col" data-idx="${idx}" x="${colLeft}" y="${padTop - 10}" width="${Math.max(8, colRight - colLeft)}" height="${plotHeight + 20}" fill="transparent" style="cursor: pointer;"></rect>
        `;
      });

      container.innerHTML = `
        <svg viewBox="0 0 ${svgWidth} ${svgHeight}" style="width: 100%; height: 100%; display: block; overflow: visible;">
          <defs>
            <linearGradient id="timelineAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${themePrimary}" stop-opacity="0.38" />
              <stop offset="100%" stop-color="${themePrimary}" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          ${gridLinesHtml}
          <line id="repTimelineGuideline" x1="0" y1="${padTop - 6}" x2="0" y2="${baselineY}" stroke="${themePrimary}" stroke-width="1.5" stroke-dasharray="3,3" opacity="0" style="pointer-events: none; transition: opacity 0.15s ease;" />
          <path d="${areaPath}" fill="url(#timelineAreaGrad)" />
          <path d="${curvePath}" fill="none" stroke="${themePrimary}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
          ${dotsHtml}
          ${xLabelsHtml}
          ${hoverColsHtml}
        </svg>
        <div class="dash-chart-tooltip" id="repTimelineTooltip">
          <div class="dash-tooltip-date" id="repTooltipDate">--</div>
          <div class="dash-tooltip-val" id="repTooltipVal">R$ 0,00</div>
          <div class="dash-tooltip-sub">
            <span class="dash-tooltip-dot"></span>
            <span id="repTooltipSales">0 vendas</span>
          </div>
        </div>
      `;

      const tooltip = document.getElementById('repTimelineTooltip');
      const guideline = document.getElementById('repTimelineGuideline');

      container.querySelectorAll('.rep-timeline-hover-col').forEach(col => {
        col.addEventListener('mouseenter', () => {
          const idx = parseInt(col.getAttribute('data-idx'), 10);
          const pt = points[idx];
          if (!pt || !tooltip) return;

          points.forEach(p => {
            const c = document.getElementById(`repTimelinePoint_${p.idx}`);
            if (c) {
              c.setAttribute('r', p.val > 0 ? '5' : '4');
              c.setAttribute('fill', p.val > 0 ? themePrimary : '#ffffff');
            }
          });
          const activeCircle = document.getElementById(`repTimelinePoint_${idx}`);
          if (activeCircle) {
            activeCircle.setAttribute('r', '7');
            activeCircle.setAttribute('fill', themePrimary);
          }

          if (guideline) {
            guideline.setAttribute('x1', pt.x);
            guideline.setAttribute('x2', pt.x);
            guideline.setAttribute('opacity', '1');
          }

          const dateEl = document.getElementById('repTooltipDate');
          const valEl = document.getElementById('repTooltipVal');
          const salesEl = document.getElementById('repTooltipSales');

          if (dateEl) dateEl.textContent = pt.item.tempo_label || pt.item.tempo_chave || '';
          if (valEl) valEl.textContent = `R$ ${pt.val.toFixed(2).replace('.', ',')}`;
          if (salesEl) {
            const qtd = Number(pt.item.total_vendas || 0);
            salesEl.textContent = `${qtd} ${qtd === 1 ? 'venda concluída' : 'vendas concluídas'}`;
          }

          const tooltipWidth = tooltip.offsetWidth || 150;
          let tx = pt.x;
          if (tx - tooltipWidth / 2 < 8) tx = tooltipWidth / 2 + 8;
          if (tx + tooltipWidth / 2 > svgWidth - 8) tx = svgWidth - tooltipWidth / 2 - 8;

          tooltip.style.left = `${tx}px`;
          tooltip.style.top = `${pt.y}px`;
          tooltip.classList.add('visible');
        });
      });

      container.addEventListener('mouseleave', () => {
        if (tooltip) tooltip.classList.remove('visible');
        if (guideline) guideline.setAttribute('opacity', '0');
        points.forEach(p => {
          const c = document.getElementById(`repTimelinePoint_${p.idx}`);
          if (c) {
            const hasSales = p.val > 0 || p.idx === points.length - 1;
            c.setAttribute('r', hasSales ? '5.5' : '4');
            c.setAttribute('fill', hasSales ? themePrimary : '#ffffff');
          }
        });
      });
    }

    function fmtRepBrl(val) {
      return `R$ ${Number(val || 0).toFixed(2).replace('.', ',')}`;
    }

    function fmtRepPct(val) {
      return `${Number(val || 0).toFixed(1).replace('.', ',')}%`;
    }

    function formatPaymentMethodLabel(raw) {
      const key = String(raw || '').toUpperCase().trim();
      const map = {
        PIX: 'PIX',
        DINHEIRO: 'Dinheiro',
        CARTAO_CREDITO: 'Cartão Crédito',
        CARTAO_DEBITO: 'Cartão Débito',
        CREDITO_LOJA: 'Crediário Loja',
        MULTIPLO: 'Múltiplos',
        SEM_DETALHAMENTO: 'Sem Detalhamento'
      };
      return map[key] || raw || 'Outro';
    }

    function renderAccountingTab() {
      if (!lastReportData) return;
      const m = lastReportData.metricas || {};
      const cv = lastReportData.detalhamento_custo_venda || {};
      const totalBruto = Number(m.total_bruto || 0);
      const totalDesc = Number(m.total_desconto || 0);
      const totalAcrLoja = Number(m.total_acrescimo_loja || 0);
      const totalAcrCartao = Number(m.total_acrescimo_cartao || 0);
      const totalLiquidoReal = Number(m.total_liquido_real || 0);
      const totalTransacionado = Number(m.total_transacionado ?? (totalLiquidoReal + totalAcrCartao));
      const totalEstornado = Number(m.total_estornado || 0);
      const qtdEstornos = Number(m.quantidade_estornos || 0);
      const custoTotalCMV = Number(cv.custo_total_cmv || 0);
      const lucroTotal = Number(cv.lucro_total ?? (totalLiquidoReal - custoTotalCMV));
      const lucroMercadorias = Math.max(0, Number((lucroTotal - totalAcrLoja).toFixed(2)));
      const margemMedia = Number(cv.margem_media_pct ?? (totalLiquidoReal > 0 ? (lucroTotal / totalLiquidoReal) * 100 : 0));
      const markupMedio = Number(cv.markup_medio_pct ?? (custoTotalCMV > 0 ? (lucroTotal / custoTotalCMV) * 100 : 0));
      const totalItens = Number(cv.total_itens_vendidos || 0);

      updateReportHeaderPeriodSummary(lastReportData);

      const elLiq = document.getElementById('accKpiLiquidoReal');
      const elLiqForm = document.getElementById('accKpiLiquidoFormula');
      if (elLiq) elLiq.textContent = fmtRepBrl(totalLiquidoReal);
      if (elLiqForm) {
        elLiqForm.textContent = `Bruto ${fmtRepBrl(totalBruto)} - Desc ${fmtRepBrl(totalDesc)} + Loja ${fmtRepBrl(totalAcrLoja)}`;
      }

      const elCmv = document.getElementById('accKpiCmvTotal');
      const elCmvPct = document.getElementById('accKpiCmvPct');
      if (elCmv) elCmv.textContent = fmtRepBrl(custoTotalCMV);
      if (elCmvPct) {
        const cmvShare = totalLiquidoReal > 0 ? (custoTotalCMV / totalLiquidoReal) * 100 : 0;
        elCmvPct.textContent = `${fmtRepPct(cmvShare)} da receita líquida · ${totalItens} unid.`;
      }

      const elLucro = document.getElementById('accKpiLucroReal');
      const elMargemBadge = document.getElementById('accKpiMargemBadge');
      const elMarkupSub = document.getElementById('accKpiMarkupSub');
      if (elLucro) elLucro.textContent = fmtRepBrl(lucroTotal);
      if (elMargemBadge) {
        elMargemBadge.textContent = `Margem ${fmtRepPct(margemMedia)}`;
        elMargemBadge.classList.toggle('negative', lucroTotal < 0);
      }
      if (elMarkupSub) {
        elMarkupSub.textContent = `Markup ${fmtRepPct(markupMedio)} · Lucro s/ prod. ${fmtRepBrl(lucroMercadorias)}`;
      }

      const elTransac = document.getElementById('accKpiTransacionado');
      const elTaxasSplit = document.getElementById('accKpiTaxasSplit');
      if (elTransac) elTransac.textContent = fmtRepBrl(totalTransacionado);
      if (elTaxasSplit) {
        elTaxasSplit.textContent = `Loja +${fmtRepBrl(totalAcrLoja)} · Operadora ${fmtRepBrl(totalAcrCartao)}`;
      }

      const dreBody = document.getElementById('accDreTableBody');
      if (dreBody) {
        const pctBruto = (v) => totalBruto > 0 ? fmtRepPct((Number(v || 0) / totalBruto) * 100) : '0,0%';
        const pctLiq = (v) => totalLiquidoReal > 0 ? fmtRepPct((Number(v || 0) / totalLiquidoReal) * 100) : '0,0%';
        const dreRows = [
          {
            code: '1.0',
            nature: 'Receita Bruta de Produtos',
            rowCls: '',
            tag: 'Receita Bruta',
            tagCls: 'acc-pill-blue',
            desc: 'Total de tabela à vista das vendas confirmadas antes de descontos ou acréscimos.',
            val: fmtRepBrl(totalBruto),
            valColor: 'var(--text-main)',
            pBruto: totalBruto > 0 ? '100,0%' : '0,0%',
            pLiq: pctLiq(totalBruto)
          },
          {
            code: '(-) 1.1',
            nature: 'Deduções e Descontos Concedidos',
            rowCls: '',
            tag: 'Dedução',
            tagCls: 'acc-pill-slate',
            desc: 'Abatimentos comerciais, promoções e descontos aplicados no caixa.',
            val: totalDesc > 0 ? `- ${fmtRepBrl(totalDesc)}` : fmtRepBrl(0),
            valColor: totalDesc > 0 ? '#b45309' : 'var(--text-muted)',
            pBruto: totalDesc > 0 ? `-${pctBruto(totalDesc)}` : '0,0%',
            pLiq: totalDesc > 0 ? `-${pctLiq(totalDesc)}` : '0,0%'
          },
          {
            code: '(+) 1.2',
            nature: 'Taxas Livres da Loja (Acréscimo Próprio)',
            rowCls: '',
            tag: 'Receita Livre',
            tagCls: 'acc-pill-green',
            desc: 'Juros de crediário, PIX ou dinheiro a prazo retidos integralmente pela loja (sem repasse).',
            val: totalAcrLoja > 0 ? `+ ${fmtRepBrl(totalAcrLoja)}` : fmtRepBrl(0),
            valColor: totalAcrLoja > 0 ? '#059669' : 'var(--text-muted)',
            pBruto: totalAcrLoja > 0 ? `+${pctBruto(totalAcrLoja)}` : '0,0%',
            pLiq: pctLiq(totalAcrLoja)
          },
          {
            code: '(=) 2.0',
            nature: 'Receita Líquida Real da Loja',
            rowCls: 'acc-row-subtotal',
            tag: 'Subtotal Caixa',
            tagCls: 'acc-pill-blue',
            desc: 'Faturamento efetivo pertencente à loja (Bruto - Descontos + Taxas Livres da Loja).',
            val: fmtRepBrl(totalLiquidoReal),
            valColor: '#0284c7',
            pBruto: pctBruto(totalLiquidoReal),
            pLiq: totalLiquidoReal > 0 ? '100,0%' : '0,0%'
          },
          {
            code: '(-) 3.0',
            nature: 'CMV — Custo das Mercadorias Vendidas',
            rowCls: '',
            tag: 'Custo Direto',
            tagCls: 'acc-pill-slate',
            desc: 'Soma do preço de custo unitário de reposição dos itens baixados nas vendas.',
            val: custoTotalCMV > 0 ? `- ${fmtRepBrl(custoTotalCMV)}` : fmtRepBrl(0),
            valColor: '#c2410c',
            pBruto: pctBruto(custoTotalCMV),
            pLiq: pctLiq(custoTotalCMV)
          },
          {
            code: '(=) 4.0',
            nature: 'Lucro Bruto Real da Operação',
            rowCls: 'acc-row-result',
            tag: 'Resultado DRE',
            tagCls: 'acc-pill-emerald',
            desc: `Ganho real do período (Receita Líquida - CMV), sendo ${fmtRepBrl(lucroMercadorias)} de produtos e ${fmtRepBrl(totalAcrLoja)} de taxas livres.`,
            val: fmtRepBrl(lucroTotal),
            valColor: lucroTotal >= 0 ? '#059669' : '#dc2626',
            pBruto: pctBruto(lucroTotal),
            pLiq: pctLiq(lucroTotal)
          },
          {
            code: '(i) 5.1',
            nature: 'Repasse Operadora / Maquininha',
            rowCls: '',
            tag: 'Repasse 3º',
            tagCls: 'acc-pill-slate',
            desc: 'Acréscimo de cartão cobrado do cliente e repassado à operadora; não entra no líquido nem no lucro.',
            val: fmtRepBrl(totalAcrCartao),
            valColor: '#64748b',
            pBruto: pctBruto(totalAcrCartao),
            pLiq: pctLiq(totalAcrCartao)
          },
          {
            code: '(i) 5.2',
            nature: 'Total Bruto Transacionado (Recebimento Total)',
            rowCls: '',
            tag: 'Movimento Caixa',
            tagCls: 'acc-pill-slate',
            desc: 'Total financeiro efetivamente cobrado dos clientes (Receita Líquida Real + Repasse Maquininha).',
            val: fmtRepBrl(totalTransacionado),
            valColor: 'var(--text-main)',
            pBruto: pctBruto(totalTransacionado),
            pLiq: pctLiq(totalTransacionado)
          },
          {
            code: '(i) 5.3',
            nature: 'Estornos e Cancelamentos no Período',
            rowCls: '',
            tag: 'Cancelamentos',
            tagCls: 'acc-pill-slate',
            desc: `Vendas canceladas/estornadas (${qtdEstornos} registro${qtdEstornos === 1 ? '' : 's'}) já excluídas das contas acima.`,
            val: fmtRepBrl(totalEstornado),
            valColor: totalEstornado > 0 ? '#dc2626' : 'var(--text-muted)',
            pBruto: pctBruto(totalEstornado),
            pLiq: pctLiq(totalEstornado)
          }
        ];

        dreBody.innerHTML = dreRows.map(r => `
          <tr class="${r.rowCls}">
            <td><span class="acc-code-badge">${escapeHtml(r.code)}</span></td>
            <td>
              <div style="display:flex; align-items:center; gap:6px; font-weight: 800; color: var(--text-main);">
                <span>${escapeHtml(r.nature)}</span>
                <button type="button" class="info-tip-btn" data-info-tip="${escapeHtml(r.desc)}" aria-label="Detalhe da rubrica">?</button>
              </div>
            </td>
            <td style="text-align: center;"><span class="acc-pill ${r.tagCls}">${escapeHtml(r.tag)}</span></td>
            <td style="text-align: right; font-family: 'JetBrains Mono', monospace; font-weight: 800; color: ${r.valColor}; white-space: nowrap;">${r.val}</td>
            <td style="text-align: right; font-family: 'JetBrains Mono', monospace; font-size: 12px; color: var(--text-muted); white-space: nowrap;">${escapeHtml(r.pBruto)}</td>
            <td style="text-align: right; font-family: 'JetBrains Mono', monospace; font-size: 12px; font-weight: 700; color: var(--text-main); white-space: nowrap;">${escapeHtml(r.pLiq)}</td>
          </tr>
        `).join('');
      }

      const accCostNote = document.getElementById('accCostEstimateNote');
      if (accCostNote) {
        accCostNote.textContent = m.itens_custo_historico_estimado
          ? 'Observação contábil: vendas antigas sem registro de custo histórico na saída utilizam o preço de custo atual cadastrado para estimativa de CMV.'
          : '';
        accCostNote.classList.toggle('hidden', !m.itens_custo_historico_estimado);
      }

      const payBody = document.getElementById('accPaymentsTableBody');
      const payFoot = document.getElementById('accPaymentsTableFoot');
      const methods = cv.metodos_pagamento || [];
      if (payBody) {
        if (!methods.length) {
          payBody.innerHTML = '<tr><td colspan="9" class="empty-msg">Nenhuma movimentação registrada neste período.</td></tr>';
          if (payFoot) payFoot.innerHTML = '';
        } else {
          payBody.innerHTML = methods.map(pm => {
            const label = formatPaymentMethodLabel(pm.forma_pagamento || pm.metodo);
            const pctVal = Number(pm.percentual || 0);
            return `
              <tr>
                <td><strong>${escapeHtml(label)}</strong></td>
                <td style="text-align: center;">${Number(pm.quantidade || 0)}</td>
                <td style="text-align: right;">${fmtRepBrl(pm.total_bruto)}</td>
                <td style="text-align: right; color: #b45309;">-${fmtRepBrl(pm.total_desconto)}</td>
                <td style="text-align: right; color: #059669;">+${fmtRepBrl(pm.total_acrescimo_loja)}</td>
                <td style="text-align: right; color: #64748b;">${fmtRepBrl(pm.total_acrescimo_cartao)}</td>
                <td style="text-align: right;"><strong>${fmtRepBrl(pm.liquido_loja)}</strong></td>
                <td style="text-align: right;">${fmtRepBrl(pm.valor_total)}</td>
                <td style="text-align: right;"><span class="acc-pill acc-pill-blue">${fmtRepPct(pctVal)}</span></td>
              </tr>
            `;
          }).join('');
          if (payFoot) {
            const sumQtd = methods.reduce((s, p) => s + Number(p.quantidade || 0), 0);
            const sumBruto = methods.reduce((s, p) => s + Number(p.total_bruto || 0), 0);
            const sumDesc = methods.reduce((s, p) => s + Number(p.total_desconto || 0), 0);
            const sumLoja = methods.reduce((s, p) => s + Number(p.total_acrescimo_loja || 0), 0);
            const sumCartao = methods.reduce((s, p) => s + Number(p.total_acrescimo_cartao || 0), 0);
            const sumLiq = methods.reduce((s, p) => s + Number(p.liquido_loja || 0), 0);
            const sumTotal = methods.reduce((s, p) => s + Number(p.valor_total || 0), 0);
            payFoot.innerHTML = `
              <tr>
                <td><strong>TOTAL CONCILIADO</strong></td>
                <td style="text-align: center;"><strong>${sumQtd}</strong></td>
                <td style="text-align: right;"><strong>${fmtRepBrl(sumBruto)}</strong></td>
                <td style="text-align: right;"><strong>-${fmtRepBrl(sumDesc)}</strong></td>
                <td style="text-align: right;"><strong>+${fmtRepBrl(sumLoja)}</strong></td>
                <td style="text-align: right;"><strong>${fmtRepBrl(sumCartao)}</strong></td>
                <td style="text-align: right;"><strong>${fmtRepBrl(sumLiq)}</strong></td>
                <td style="text-align: right;"><strong>${fmtRepBrl(sumTotal)}</strong></td>
                <td style="text-align: right;"><strong>100,0%</strong></td>
              </tr>
            `;
          }
        }
      }

      renderAccountingProductsTable(accProductSearchQuery);
    }

    function renderAccountingProductsTable(query = '') {
      const prodBody = document.getElementById('accProductsTableBody');
      const prodFoot = document.getElementById('accProductsTableFoot');
      if (!prodBody) return;

      const cv = (lastReportData && lastReportData.detalhamento_custo_venda) || {};
      const allProds = cv.produtos || [];
      const q = String(query || '').trim();
      const matchFn = typeof matchesSearchText === 'function'
        ? matchesSearchText
        : (txt, needle) => String(txt || '').toLowerCase().includes(String(needle || '').toLowerCase());
      const filtered = q
        ? allProds.filter(p =>
            matchFn(p.produto_nome || p.nome || '', q) ||
            matchFn(p.categoria_nome || p.categoria || '', q)
          )
        : allProds;

      if (!filtered.length) {
        prodBody.innerHTML = `<tr><td colspan="9" class="empty-msg">${q ? 'Nenhum produto encontrado para o filtro contábil.' : 'Sem itens vendidos no período.'}</td></tr>`;
        if (prodFoot) prodFoot.innerHTML = '';
        return;
      }

      prodBody.innerHTML = filtered.map(p => {
        const nome = p.produto_nome || p.nome || 'Produto';
        const cat = p.categoria_nome || p.categoria || 'Geral';
        const qtd = Number(p.quantidade_vendida ?? p.quantidade ?? 0);
        const cmv = Number(p.custo_total_cmv || 0);
        const acrLoja = Number(p.acrescimo_loja || 0);
        const rec = Number(p.receita_total || 0);
        const lucro = Number(p.lucro_bruto_real ?? (rec - cmv));
        const margem = Number(p.margem_lucro_pct ?? (rec > 0 ? (lucro / rec) * 100 : 0));
        const estBadge = (p.itens_custo_estimado > 0 || p.tem_custo_estimado)
          ? ' <span class="acc-pill acc-pill-slate" title="Custo estimado a partir do cadastro atual">Est.</span>'
          : '';
        return `
          <tr>
            <td>
              <div style="font-weight: 700; color: var(--text-main);">${escapeHtml(nome)}${estBadge}</div>
              <div style="font-size: 11.5px; color: var(--text-muted);">${escapeHtml(cat)}</div>
            </td>
            <td style="text-align: center;">${qtd}</td>
            <td style="text-align: right;">${fmtRepBrl(p.preco_custo)}</td>
            <td style="text-align: right;">${fmtRepBrl(p.preco_venda_medio)}</td>
            <td style="text-align: right; color: #c2410c;">${fmtRepBrl(cmv)}</td>
            <td style="text-align: right; color: #059669;">+${fmtRepBrl(acrLoja)}</td>
            <td style="text-align: right; font-weight: 700;">${fmtRepBrl(rec)}</td>
            <td style="text-align: right; font-weight: 700; color: ${lucro >= 0 ? '#059669' : '#dc2626'};">${fmtRepBrl(lucro)}</td>
            <td style="text-align: right;"><span class="acc-pill ${margem >= 0 ? 'acc-pill-green' : 'acc-pill-slate'}">${fmtRepPct(margem)}</span></td>
          </tr>
        `;
      }).join('');

      if (prodFoot) {
        const sumQtd = filtered.reduce((s, p) => s + Number(p.quantidade_vendida ?? p.quantidade ?? 0), 0);
        const sumCmv = filtered.reduce((s, p) => s + Number(p.custo_total_cmv || 0), 0);
        const sumLoja = filtered.reduce((s, p) => s + Number(p.acrescimo_loja || 0), 0);
        const sumRec = filtered.reduce((s, p) => s + Number(p.receita_total || 0), 0);
        const sumLucro = filtered.reduce((s, p) => s + Number(p.lucro_bruto_real || 0), 0);
        const totalMargem = sumRec > 0 ? (sumLucro / sumRec) * 100 : 0;
        prodFoot.innerHTML = `
          <tr>
            <td><strong>SUBTOTAL (${filtered.length} produto${filtered.length === 1 ? '' : 's'})</strong></td>
            <td style="text-align: center;"><strong>${sumQtd}</strong></td>
            <td style="text-align: right;">-</td>
            <td style="text-align: right;">-</td>
            <td style="text-align: right;"><strong>${fmtRepBrl(sumCmv)}</strong></td>
            <td style="text-align: right;"><strong>+${fmtRepBrl(sumLoja)}</strong></td>
            <td style="text-align: right;"><strong>${fmtRepBrl(sumRec)}</strong></td>
            <td style="text-align: right;"><strong>${fmtRepBrl(sumLucro)}</strong></td>
            <td style="text-align: right;"><span class="acc-pill acc-pill-emerald">${fmtRepPct(totalMargem)}</span></td>
          </tr>
        `;
      }
    }

    function filterAccountingProducts(query) {
      accProductSearchQuery = String(query || '').trim().toLowerCase();
      renderAccountingProductsTable(accProductSearchQuery);
      if (typeof window.refreshUniversalTables === 'function') {
        requestAnimationFrame(() => window.refreshUniversalTables());
      }
    }

    function exportAccountingDreCsv() {
      if (!lastReportData) {
        showAlert('dashAlert', 'Carregue os relatórios antes de exportar o DRE.');
        return;
      }
      const m = lastReportData.metricas || {};
      const cv = lastReportData.detalhamento_custo_venda || {};
      const totalBruto = Number(m.total_bruto || 0);
      const totalDesc = Number(m.total_desconto || 0);
      const totalAcrLoja = Number(m.total_acrescimo_loja || 0);
      const totalAcrCartao = Number(m.total_acrescimo_cartao || 0);
      const totalLiquidoReal = Number(m.total_liquido_real || 0);
      const totalTransacionado = Number(m.total_transacionado ?? (totalLiquidoReal + totalAcrCartao));
      const custoTotalCMV = Number(cv.custo_total_cmv || 0);
      const lucroTotal = Number(cv.lucro_total ?? (totalLiquidoReal - custoTotalCMV));
      const f = (n) => Number(n || 0).toFixed(2).replace('.', ',');

      const lines = [
        ['DRE CONTABIL & APURACAO', getReportPeriodHumanLabel()],
        [],
        ['Codigo', 'Conta Contabil', 'Valor (R$)'],
        ['1.0', 'Receita Bruta de Produtos', f(totalBruto)],
        ['(-) 1.1', 'Deducoes / Descontos Concedidos', `-${f(totalDesc)}`],
        ['(+) 1.2', 'Taxas Livres da Loja (Acrescimo Proprio)', f(totalAcrLoja)],
        ['(=) 2.0', 'Receita Liquida Real da Loja', f(totalLiquidoReal)],
        ['(-) 3.0', 'CMV - Custo das Mercadorias Vendidas', `-${f(custoTotalCMV)}`],
        ['(=) 4.0', 'Lucro Bruto Real da Operacao', f(lucroTotal)],
        ['(i) 5.1', 'Repasse Operadora / Maquininha', f(totalAcrCartao)],
        ['(i) 5.2', 'Total Bruto Transacionado', f(totalTransacionado)],
        ['(i) 5.3', 'Estornos e Cancelamentos', f(m.total_estornado || 0)],
        [],
        ['CONCILIACAO POR METODO DE PAGAMENTO'],
        ['Metodo', 'Vendas', 'Bruto', 'Desconto', 'Taxa Livre Loja', 'Repasse Cartao', 'Liquido Loja', 'Total Clientes']
      ];
      (cv.metodos_pagamento || []).forEach(pm => {
        const label = formatPaymentMethodLabel(pm.forma_pagamento || pm.metodo);
        lines.push([
          `"${String(label).replace(/"/g, '""')}"`,
          pm.quantidade || 0,
          f(pm.total_bruto),
          f(pm.total_desconto),
          f(pm.total_acrescimo_loja),
          f(pm.total_acrescimo_cartao),
          f(pm.liquido_loja),
          f(pm.valor_total)
        ]);
      });

      const csvContent = '\uFEFF' + lines.map(row => row.join(';')).join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `dre_contabil_${currentReportPeriod}_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      if (typeof showToast === 'function') {
        showToast('DRE contábil exportado com sucesso.', 'success');
      }
    }

    function renderSalesInfoTabSections() {
      if (!lastReportData) return;
      const m = lastReportData.metricas || {};
      const cv = lastReportData.detalhamento_custo_venda || {};
      const tb = lastReportData.detalhamento_total_bruto || {};
      const mp = lastReportData.detalhamento_metodos_pagamento || {};

      const qtdVendas = Number(m.quantidade_vendas || 0);
      const totalItens = Number(cv.total_itens_vendidos || 0);
      const mediaItensVenda = qtdVendas > 0 ? totalItens / qtdVendas : 0;

      const setTxt = (id, txt) => {
        const el = document.getElementById(id);
        if (el) el.textContent = txt;
      };

      setTxt('repSalesKpiQtd', `${qtdVendas}`);
      setTxt('repSalesKpiItensSub', `${totalItens} item${totalItens === 1 ? '' : 's'} · ${mediaItensVenda.toFixed(1).replace('.', ',')} un/venda`);
      setTxt('repSalesKpiTicketLiq', fmtRepBrl(cv.ticket_medio_liquido || 0));
      setTxt('repSalesKpiTicketBrutoSub', `Ticket bruto: ${fmtRepBrl(tb.ticket_medio_bruto || 0)}`);

      const vendasCheio = Number(tb.vendas_preco_cheio || 0);
      const pctCheio = qtdVendas > 0 ? (vendasCheio / qtdVendas) * 100 : 0;
      setTxt('repSalesKpiCheioQtd', `${vendasCheio}`);
      setTxt('repSalesKpiCheioPct', `${fmtRepPct(pctCheio)} das vendas`);

      const vendasComDesc = Number(tb.vendas_com_desconto || 0);
      setTxt('repSalesKpiDescTotal', fmtRepBrl(m.total_desconto || 0));
      setTxt('repSalesKpiDescQtd', `${vendasComDesc} venda${vendasComDesc === 1 ? '' : 's'} (${fmtRepPct(tb.taxa_desconto_pct || 0)})`);

      const vendasComAcr = Number(tb.vendas_com_acrescimo || 0);
      setTxt('repSalesKpiAcrTotal', fmtRepBrl(m.total_acrescimo || 0));
      setTxt('repSalesKpiAcrQtd', `${vendasComAcr} venda${vendasComAcr === 1 ? '' : 's'} · Loja +${fmtRepBrl(m.total_acrescimo_loja || 0)}`);

      const topList = document.getElementById('repTopSoldProductsList');
      if (topList) {
        const rawTop = (lastReportData.itens_mais_vendidos && lastReportData.itens_mais_vendidos.length)
          ? lastReportData.itens_mais_vendidos
          : (cv.produtos || []);
        const sortedTop = [...rawTop]
          .sort((a, b) => Number(b.total_vendido ?? b.quantidade_vendida ?? 0) - Number(a.total_vendido ?? a.quantidade_vendida ?? 0))
          .slice(0, 8);
        if (!sortedTop.length) {
          topList.innerHTML = '<div class="empty-msg">Nenhum item vendido no período selecionado.</div>';
        } else {
          topList.innerHTML = sortedTop.map((item, idx) => {
            const nome = item.produto_nome || item.nome || 'Produto';
            const cat = item.categoria_nome || item.categoria || 'Geral';
            const qtd = Number(item.total_vendido ?? item.quantidade_vendida ?? 0);
            const rec = Number(item.total_faturado ?? item.receita_total ?? 0);
            return `
              <div class="rep-insight-row rep-sales-list-row">
                <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
                  <span class="acc-code-badge">#${idx + 1}</span>
                  <div style="min-width: 0; flex: 1;">
                    <div style="font-weight:700; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(nome)}</div>
                    <div style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(cat)} · ${qtd} unid.</div>
                  </div>
                </div>
                <strong style="white-space: nowrap; font-family:'JetBrains Mono', monospace;">${fmtRepBrl(rec)}</strong>
              </div>
            `;
          }).join('');
        }
      }

      const mixList = document.getElementById('repSalesPaymentMixList');
      if (mixList) {
        const methods = mp.metodos || cv.metodos_pagamento || [];
        if (!methods.length) {
          mixList.innerHTML = '<div class="empty-msg">Sem pagamentos registrados neste período.</div>';
        } else {
          mixList.innerHTML = methods.map(pm => {
            const label = formatPaymentMethodLabel(pm.forma_pagamento || pm.metodo);
            const pctVal = Number(pm.percentual || 0);
            const liq = Number(pm.liquido_loja ?? pm.valor_total ?? 0);
            return `
              <div class="rep-insight-row rep-sales-list-row">
                <div style="min-width: 0; flex: 1;">
                  <div style="font-weight:700; color:var(--text-main);">${escapeHtml(label)}</div>
                  <div style="font-size:11.5px; color:var(--text-muted);">${Number(pm.quantidade || 0)} operação${Number(pm.quantidade || 0) === 1 ? '' : 'ões'} · Repasse ${fmtRepBrl(pm.total_acrescimo_cartao || 0)}</div>
                </div>
                <div style="display:flex; align-items:center; gap:8px; white-space: nowrap;">
                  <strong style="font-family:'JetBrains Mono', monospace;">${fmtRepBrl(liq)}</strong>
                  <span class="acc-pill acc-pill-blue">${fmtRepPct(pctVal)}</span>
                </div>
              </div>
            `;
          }).join('');
        }
      }

      if (repLocalSalesSearchQuery) {
        applyLocalSalesTableFilter(repLocalSalesSearchQuery);
      }
    }

    function applyLocalSalesTableFilter(query) {
      repLocalSalesSearchQuery = String(query ?? document.getElementById('repSalesLocalSearch')?.value ?? '').trim().toLowerCase();
      if (!lastReportData) return;
      const allVendas = lastReportData.vendas || [];
      if (!repLocalSalesSearchQuery) {
        renderSalesTable(allVendas);
        return;
      }
      const filtered = allVendas.filter(v => {
        const haystack = [
          `#${v.id}`,
          v.forma_pagamento,
          formatPaymentMethodLabel(v.forma_pagamento),
          v.metodo_pagamento,
          v.cliente_nome,
          v.operador_nome,
          v.status,
          v.resumo_itens
        ].filter(Boolean).join(' ');
        return typeof matchesSearchText === 'function'
          ? matchesSearchText(haystack, repLocalSalesSearchQuery)
          : haystack.toLowerCase().includes(repLocalSalesSearchQuery.toLowerCase());
      });
      renderSalesTable(filtered);
    }

    function renderCategoryCharts(categories = [], totalLiquido = 0) {
      const barsContainer = document.getElementById('categoryBarsContainer');
      const detailedGrid = document.getElementById('categoryDetailedGrid');
      const catAccBody = document.getElementById('repCategoriasAccountingBody');
      document.getElementById('repTotalCategoriasCount').textContent = `${categories.length} ${categories.length === 1 ? 'categoria' : 'categorias'}`;

      if (catAccBody) {
        const cvCats = (lastReportData && lastReportData.detalhamento_custo_venda && lastReportData.detalhamento_custo_venda.categorias) || [];
        const rowsSource = cvCats.length ? cvCats : categories;
        if (!rowsSource.length) {
          catAccBody.innerHTML = '<tr><td colspan="6" class="empty-msg">Nenhuma categoria movimentada neste período.</td></tr>';
        } else {
          catAccBody.innerHTML = rowsSource.map(c => {
            const nome = c.categoria_nome || c.categoria || 'Sem Categoria';
            const qtd = Number(c.quantidade_vendida ?? c.total_itens ?? c.quantidade ?? 0);
            const rec = Number(c.receita_total ?? c.faturamento_categoria ?? c.valor_total ?? 0);
            const cmv = Number(c.custo_total_cmv || 0);
            const lucro = Number(c.lucro_bruto_real ?? (rec - cmv));
            const margem = Number(c.margem_lucro_pct ?? (rec > 0 ? (lucro / rec) * 100 : 0));
            return `
              <tr>
                <td><strong>${escapeHtml(nome)}</strong></td>
                <td style="text-align: center;">${qtd}</td>
                <td style="text-align: right; color: #c2410c;">${fmtRepBrl(cmv)}</td>
                <td style="text-align: right; font-weight: 700;">${fmtRepBrl(rec)}</td>
                <td style="text-align: right; font-weight: 700; color: ${lucro >= 0 ? '#059669' : '#dc2626'};">${fmtRepBrl(lucro)}</td>
                <td style="text-align: right;"><span class="acc-pill ${margem >= 0 ? 'acc-pill-green' : 'acc-pill-slate'}">${fmtRepPct(margem)}</span></td>
              </tr>
            `;
          }).join('');
        }
      }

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
            <span style="display: inline-flex; align-items: center; gap: 6px; min-width: 0;">${AppIcons.tag} ${escapeHtml(cat.categoria_nome)} <strong style="color: var(--text-muted); font-size: 12px;">(${cat.total_itens} un saídas)</strong></span>
            <span style="color: ${color.text}; font-weight: 800; flex-shrink: 0;">R$ ${cat.faturamento_categoria.toFixed(2)} (${pct}%)</span>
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
            <button class="btn-table-action" onclick="openRefundModal(${v.id}, ${v.total_liquido}, '${v.forma_pagamento}', { origem: 'HISTORICO_VENDAS' })" style="color: var(--danger-red); border-color: #fecaca; background: #fff;" title="Estornar com Sudo Mode">
              <svg class="ui-icon" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg> Estornar
            </button>
          `;
        } else if (isEstornada && currentUser && currentUser.cargo === 'ADMIN' && (v.status_restituicao === 'PENDENTE' || v.status_restituicao === 'PARCIAL')) {
          actionButtons += `
            <button class="btn-table-action" onclick="openConfirmRestituicaoModal(${v.id})" style="color: var(--action-green); border-color: var(--action-green-border); background: var(--action-green-light); font-weight: 700;" title="Confirmar restituição financeira ao cliente">
              <svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> Restituir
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
            const restBadgeHtml = isEstornada
              ? `<br>${renderRestituicaoStatusBadge(v.status_restituicao, {
                  valorARestituir: v.valor_a_restituir,
                  valorRestituido: v.valor_restituido,
                  valorDividaCancelada: v.valor_divida_cancelada
                })}`
              : '';
            if (acCartao > 0) {
              return `
                  <strong style="color: ${isEstornada ? '#dc2626; text-decoration: line-through;' : '#059669'}; font-size: 14px;" title="Receita Líquida Real da Loja: R$ ${parseFloat(liqLoja).toFixed(2)}">R$ ${parseFloat(liqLoja).toFixed(2)}</strong>
                  <br><span style="font-size: 10.5px; color: #64748b;" title="Valor total transacionado pago pelo cliente">(Pago: R$ ${parseFloat(v.total_liquido).toFixed(2)})</span>
                  ${isEstornada ? `<br><span style="font-size: 10px; color: #dc2626; font-weight: 700; background: #fee2e2; padding: 1px 5px; border-radius: 4px; border: 1px solid #fca5a5;">ESTORNADA</span>` : ''}
                  ${restBadgeHtml}
                `;
            }
            return `
                <strong style="color: ${isEstornada ? '#dc2626; text-decoration: line-through;' : '#059669'}; font-size: 14px;">R$ ${parseFloat(v.total_liquido).toFixed(2)}</strong>
                ${isEstornada ? `<br><span style="font-size: 10px; color: #dc2626; font-weight: 700; background: #fee2e2; padding: 1px 5px; border-radius: 4px; border: 1px solid #fca5a5;">ESTORNADA</span>` : ''}
                ${restBadgeHtml}
              `;
          })()}
          </td>
          <td style="text-align: right;">
            <div style="display: inline-flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end;">
              ${actionButtons}
            </div>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }

    const brlRefundFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
    function formatBrlRefund(val) {
      return brlRefundFormatter.format(Number(val || 0)).replace(/\u00A0/g, ' ');
    }

    function formatFormaPagamentoFriendly(code) {
      const map = {
        DINHEIRO: 'Dinheiro',
        PIX: 'PIX',
        CARTAO_DEBITO: 'Débito',
        CARTAO_CREDITO: 'Crédito',
        CREDITO_LOJA: 'Crediário',
        MULTIPLO: 'Múltiplo'
      };
      return map[code] || code || '';
    }
    window.formatFormaPagamentoFriendly = formatFormaPagamentoFriendly;

    function formatRestituicaoFormaLabel(code) {
      const map = {
        DINHEIRO: 'Dinheiro',
        PIX: 'PIX',
        CARTAO_ESTORNO: 'Estorno Cartão',
        TRANSFERENCIA: 'Transferência'
      };
      return map[code] || code || 'Não informado';
    }
    window.formatRestituicaoFormaLabel = formatRestituicaoFormaLabel;

    function renderRestituicaoStatusBadge(status, { valorARestituir = 0, valorRestituido = 0, valorDividaCancelada = 0 } = {}) {
      const aRest = Number(valorARestituir || 0);
      const rest = Number(valorRestituido || 0);
      const pendente = Math.max(0, Math.round((aRest - rest) * 100) / 100);
      if (status === 'NAO_APLICAVEL') {
        const label = Number(valorDividaCancelada || 0) > 0
          ? 'Dívida cancelada'
          : 'Sem restituição';
        const title = Number(valorDividaCancelada || 0) > 0
          ? `Dívida cancelada: ${formatBrlRefund(valorDividaCancelada)} (nenhum valor pago a restituir)`
          : 'Sem valor a restituir';
        return `<span class="refund-status-pill is-cancelada" title="${title}">${label}</span>`;
      }
      if (status === 'PENDENTE') {
        return `<span class="refund-status-pill is-pendente">Restituir ${formatBrlRefund(pendente)}</span>`;
      }
      if (status === 'PARCIAL') {
        return `<span class="refund-status-pill is-parcial">Resta ${formatBrlRefund(pendente)}</span>`;
      }
      if (status === 'CONCLUIDA') {
        return `<span class="refund-status-pill is-concluida">Restituído ${formatBrlRefund(rest)}</span>`;
      }
      return '<span class="refund-status-pill is-legado">Estorno legado</span>';
    }
    window.renderRestituicaoStatusBadge = renderRestituicaoStatusBadge;

    let refundSubmitting = false;
    let refundPreviewState = null;
    let restituicaoSubmitting = false;
    let restituicaoModalState = null;

    function setRefundRestituicaoMode(mode) {
      const normalized = mode === 'agora' ? 'agora' : 'pendente';
      const modeInput = document.getElementById('refundRestituicaoMode');
      if (modeInput) modeInput.value = normalized;
      document.querySelectorAll('#refundRestituicaoSection .refund-mode-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.refundMode === normalized);
      });
      const nowFields = document.getElementById('refundRestituicaoNowFields');
      if (nowFields) nowFields.classList.toggle('hidden', normalized !== 'agora');
    }
    window.setRefundRestituicaoMode = setRefundRestituicaoMode;

    function selectRefundRestituicaoMethod(method) {
      const input = document.getElementById('refundFormaRestituicao');
      if (input) input.value = method;
      document.querySelectorAll('#refundMethodPills .refund-method-pill').forEach(btn => {
        btn.classList.toggle('selected', btn.dataset.refundMethod === method);
      });
    }
    window.selectRefundRestituicaoMethod = selectRefundRestituicaoMethod;

    function selectConfirmRestituicaoMethod(method) {
      const input = document.getElementById('restituicaoFormaInput');
      if (input) input.value = method;
      document.querySelectorAll('#restituicaoFormaPills .refund-method-pill').forEach(btn => {
        btn.classList.toggle('selected', btn.dataset.restMethod === method);
      });
    }
    window.selectConfirmRestituicaoMethod = selectConfirmRestituicaoMethod;

    function fillFullRestituicaoValor() {
      const saldo = Number(restituicaoModalState?.saldo_a_restituir || 0);
      const input = document.getElementById('restituicaoValorInput');
      if (input && saldo > 0) {
        input.value = saldo.toFixed(2);
        input.focus();
      }
    }
    window.fillFullRestituicaoValor = fillFullRestituicaoValor;

    async function syncAllViewsAfterRefund(vendaId) {
      const tasks = [];
      if (currentUser && currentUser.cargo === 'ADMIN' && typeof loadReports === 'function') {
        tasks.push(Promise.resolve(loadReports(currentReportPeriod, currentReportPage)).catch(() => { }));
      }
      if (typeof loadProductsList === 'function') {
        tasks.push(Promise.resolve(loadProductsList()).catch(() => { }));
      }
      if (typeof loadDashboardMetrics === 'function') {
        tasks.push(Promise.resolve(loadDashboardMetrics(true)).catch(() => { }));
      }
      if (typeof refreshAllCrediarioViews === 'function') {
        tasks.push(Promise.resolve(refreshAllCrediarioViews({ includeHistorico: true })).catch(() => { }));
      }
      await Promise.all(tasks);

      const saleDetailsModal = document.getElementById('saleDetailsModal');
      if (saleDetailsModal && !saleDetailsModal.classList.contains('hidden') && Number(window._currentSaleDetailsId) === Number(vendaId)) {
        await openSaleDetails(vendaId).catch(() => { });
      }
    }
    window.syncAllViewsAfterRefund = syncAllViewsAfterRefund;

    // Modal de Estorno (Sudo Mode + Prévia Financeira Crediário/Vendas)
    async function openRefundModal(vendaId, valorLiquido = 0, formaPagamento = '', options = {}) {
      hideAlert('refundAlert');
      const form = document.getElementById('sudoRefundForm');
      if (form) form.reset();
      refundPreviewState = null;

      const origem = options?.origem || 'HISTORICO_VENDAS';
      const idempKey = `estorno-${vendaId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      document.getElementById('refundSaleId').value = vendaId;
      document.getElementById('refundOriginInput').value = origem;
      document.getElementById('refundIdempotencyKey').value = idempKey;
      document.getElementById('refundSaleIdLabel').textContent = `Venda #${vendaId}`;
      const formaLabelInit = formatFormaPagamentoFriendly(formaPagamento);
      document.getElementById('refundSaleValueLabel').textContent = formaLabelInit || formatBrlRefund(valorLiquido);

      const clientRow = document.getElementById('refundSaleClientRow');
      if (clientRow) clientRow.classList.add('hidden');

      document.getElementById('refundKpiComercial').textContent = formatBrlRefund(valorLiquido);
      document.getElementById('refundKpiDivida').textContent = 'Calculando...';
      document.getElementById('refundKpiDividaHint').textContent = 'Verificando parcelas...';
      document.getElementById('refundKpiRestituir').textContent = 'Calculando...';
      document.getElementById('refundKpiRestituirHint').textContent = 'Verificando recebimentos...';

      document.getElementById('refundCompositionDetail')?.classList.add('hidden');
      document.getElementById('refundZeroRestituicaoNotice')?.classList.add('hidden');
      document.getElementById('refundRestituicaoSection')?.classList.add('hidden');
      setRefundRestituicaoMode('pendente');
      selectRefundRestituicaoMethod('DINHEIRO');

      document.getElementById('sudoRefundModal').classList.remove('hidden');

      try {
        const res = await apiRequest(`/api/vendas/${vendaId}/estorno/preparar`);
        const preview = res?.dados || res;
        if (!preview) return;
        refundPreviewState = preview;

        if (preview.ja_estornada) {
          closeModal('sudoRefundModal');
          if (preview.pode_confirmar_restituicao) {
            openConfirmRestituicaoModal(vendaId);
          } else {
            showAlert('dashAlert', `A venda #${vendaId} já foi estornada anteriormente.`);
          }
          return;
        }

        const formaFriendly = formatFormaPagamentoFriendly(preview.forma_pagamento);
        const parcSuffix = Number(preview.parcelas || 1) > 1 ? ` (${preview.parcelas}x)` : '';
        document.getElementById('refundSaleValueLabel').textContent = `${formaFriendly}${parcSuffix}`;
        if (preview.cliente_nome && clientRow) {
          document.getElementById('refundSaleClientLabel').textContent = preview.cliente_nome;
          clientRow.classList.remove('hidden');
        }

        const divida = Number(preview.valor_divida_cancelada || 0);
        const aRestituir = Number(preview.valor_a_restituir || 0);

        document.getElementById('refundKpiComercial').textContent = formatBrlRefund(preview.valor_comercial);
        document.getElementById('refundKpiDivida').textContent = formatBrlRefund(divida);
        document.getElementById('refundKpiDividaHint').textContent = preview.qtd_parcelas_abertas > 0
          ? `${preview.qtd_parcelas_abertas} parcela${preview.qtd_parcelas_abertas > 1 ? 's' : ''} em aberto cancelada${preview.qtd_parcelas_abertas > 1 ? 's' : ''}`
          : 'Sem dívida em aberto';

        const restCard = document.getElementById('refundKpiRestituirCard');
        document.getElementById('refundKpiRestituir').textContent = formatBrlRefund(aRestituir);
        if (restCard) {
          restCard.classList.toggle('is-zero', aRestituir <= 0);
          restCard.classList.toggle('is-restituir', aRestituir > 0);
        }
        document.getElementById('refundKpiRestituirHint').textContent = aRestituir > 0
          ? 'Valor já recebido nesta venda'
          : 'Nenhum valor recebido ainda';

        // Composição detalhada dos valores recebidos
        const compEl = document.getElementById('refundCompositionDetail');
        const comp = preview.composicao;
        if (compEl && comp && aRestituir > 0) {
          const parts = [];
          if (Number(comp.recebido_avista || 0) > 0) {
            const meiosAvista = (comp.pagamentos_avista || [])
              .map(p => `${formatFormaPagamentoFriendly(p.forma_pagamento)}: ${formatBrlRefund(p.valor)}`)
              .join(', ');
            parts.push(`Na venda: <strong>${formatBrlRefund(comp.recebido_avista)}</strong>${meiosAvista ? ` (${escapeHtml(meiosAvista)})` : ''}`);
          }
          if (Number(comp.recebido_crediario_total || 0) > 0) {
            const hasShared = (comp.alocacoes_crediario || []).some(a => a.compartilhado);
            parts.push(`Baixas do crediário: <strong>${formatBrlRefund(comp.recebido_crediario_total)}</strong>${hasShared ? ' (proporcional apenas a esta venda)' : ''}`);
          }
          if (parts.length > 0) {
            compEl.innerHTML = `<strong>Origem do valor a restituir:</strong> ${parts.join(' • ')}`;
            compEl.classList.remove('hidden');
          }
        }

        if (aRestituir > 0) {
          document.getElementById('refundRestituicaoBadgeValor').textContent = formatBrlRefund(aRestituir);
          document.getElementById('refundRestituicaoSection')?.classList.remove('hidden');
          document.getElementById('refundZeroRestituicaoNotice')?.classList.add('hidden');
          selectRefundRestituicaoMethod(preview.forma_restituicao_sugerida || 'DINHEIRO');
        } else {
          document.getElementById('refundRestituicaoSection')?.classList.add('hidden');
          document.getElementById('refundZeroRestituicaoNotice')?.classList.remove('hidden');
        }
      } catch (err) {
        showAlert('refundAlert', 'Não foi possível carregar o detalhamento financeiro: ' + err.message);
      }
    }
    window.openRefundModal = openRefundModal;

    document.getElementById('sudoRefundForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (refundSubmitting) return;
      hideAlert('refundAlert');

      const vendaId = document.getElementById('refundSaleId').value;
      const motivo = document.getElementById('refundMotivo').value.trim();
      const senhaAdminAtual = document.getElementById('refundAdminPassword').value;
      const origem = document.getElementById('refundOriginInput')?.value || 'HISTORICO_VENDAS';
      const idempotency_key = document.getElementById('refundIdempotencyKey')?.value || null;

      if (!motivo) {
        showAlert('refundAlert', 'Informe o motivo do estorno.');
        return;
      }
      if (!senhaAdminAtual) {
        showAlert('refundAlert', 'Informe sua senha de administrador para confirmar.');
        return;
      }

      const aRestituir = Number(refundPreviewState?.valor_a_restituir || 0);
      const restMode = document.getElementById('refundRestituicaoMode')?.value || 'pendente';
      let restituicao = null;
      if (aRestituir > 0 && restMode === 'agora') {
        restituicao = {
          confirmar_agora: true,
          forma_restituicao: document.getElementById('refundFormaRestituicao')?.value || 'DINHEIRO',
          referencia: document.getElementById('refundReferenciaInput')?.value.trim() || null
        };
      }

      const submitBtn = document.getElementById('btnConfirmRefundSubmit');
      refundSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Estornando...';
      }

      try {
        const res = await apiRequest(`/api/vendas/${vendaId}/estorno`, {
          method: 'POST',
          body: { motivo, senhaAdminAtual, origem, idempotency_key, restituicao }
        });
        closeModal('sudoRefundModal');

        const resumoParts = [`Venda #${vendaId} estornada!`];
        if (Number(res.valor_divida_cancelada || 0) > 0) {
          resumoParts.push(`Dívida cancelada: ${formatBrlRefund(res.valor_divida_cancelada)}.`);
        }
        if (res.status_restituicao === 'CONCLUIDA') {
          resumoParts.push(`Restituição de ${formatBrlRefund(res.valor_restituido)} confirmada.`);
        } else if (res.status_restituicao === 'PENDENTE' || res.status_restituicao === 'PARCIAL') {
          resumoParts.push(`Restituição pendente: ${formatBrlRefund(res.saldo_a_restituir)}.`);
        } else {
          resumoParts.push('Itens devolvidos ao estoque.');
        }

        const msg = resumoParts.join(' ');
        showAlert('dashAlert', msg, true);

        await syncAllViewsAfterRefund(vendaId);
      } catch (err) {
        showAlert('refundAlert', err.message);
      } finally {
        refundSubmitting = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Confirmar Estorno';
        }
      }
    });

    async function openConfirmRestituicaoModal(vendaId) {
      hideAlert('restituicaoAlert');
      const form = document.getElementById('confirmRestituicaoForm');
      if (form) form.reset();
      restituicaoModalState = null;

      try {
        const res = await apiRequest(`/api/vendas/${vendaId}/estorno/preparar`);
        const preview = res?.dados || res;
        if (!preview || !preview.ja_estornada) {
          showAlert('dashAlert', 'Esta venda ainda não foi estornada.');
          return;
        }
        if (!preview.pode_confirmar_restituicao || Number(preview.saldo_a_restituir || 0) <= 0) {
          showAlert('dashAlert', 'Não há saldo pendente de restituição para esta venda.');
          return;
        }

        restituicaoModalState = preview;
        const idempKey = `restituicao-${vendaId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        document.getElementById('restituicaoVendaId').value = vendaId;
        document.getElementById('restituicaoIdempotencyKey').value = idempKey;
        document.getElementById('restituicaoVendaLabel').textContent = `#${vendaId}`;

        const cliRow = document.getElementById('restituicaoClienteRow');
        if (preview.cliente_nome && cliRow) {
          document.getElementById('restituicaoClienteLabel').textContent = preview.cliente_nome;
          cliRow.classList.remove('hidden');
        } else if (cliRow) {
          cliRow.classList.add('hidden');
        }

        document.getElementById('restituicaoTotalARestituir').textContent = formatBrlRefund(preview.valor_a_restituir);
        document.getElementById('restituicaoJaRestituido').textContent = formatBrlRefund(preview.valor_restituido);
        document.getElementById('restituicaoSaldoPendente').textContent = formatBrlRefund(preview.saldo_a_restituir);

        const valorInput = document.getElementById('restituicaoValorInput');
        valorInput.value = Number(preview.saldo_a_restituir).toFixed(2);
        valorInput.max = Number(preview.saldo_a_restituir).toFixed(2);

        selectConfirmRestituicaoMethod('DINHEIRO');
        document.getElementById('confirmRestituicaoModal').classList.remove('hidden');
      } catch (err) {
        showAlert('dashAlert', 'Erro ao preparar restituição: ' + err.message);
      }
    }
    window.openConfirmRestituicaoModal = openConfirmRestituicaoModal;

    document.getElementById('confirmRestituicaoForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (restituicaoSubmitting) return;
      hideAlert('restituicaoAlert');

      const vendaId = document.getElementById('restituicaoVendaId').value;
      const valor = parseFloat(document.getElementById('restituicaoValorInput').value);
      const forma_restituicao = document.getElementById('restituicaoFormaInput').value || 'DINHEIRO';
      const referencia = document.getElementById('restituicaoReferenciaInput').value.trim() || null;
      const senhaAdminAtual = document.getElementById('restituicaoAdminPassword').value;
      const idempotency_key = document.getElementById('restituicaoIdempotencyKey').value || null;

      if (!Number.isFinite(valor) || valor <= 0) {
        showAlert('restituicaoAlert', 'Informe um valor válido maior que zero.');
        return;
      }
      if (!senhaAdminAtual) {
        showAlert('restituicaoAlert', 'Informe sua senha de administrador para confirmar.');
        return;
      }

      const submitBtn = document.getElementById('btnConfirmarRestituicaoSubmit');
      restituicaoSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Confirmando...';
      }

      try {
        const res = await apiRequest(`/api/vendas/${vendaId}/restituicao`, {
          method: 'POST',
          body: { valor, forma_restituicao, referencia, senhaAdminAtual, idempotency_key }
        });
        closeModal('confirmRestituicaoModal');

        const msg = res.status_restituicao === 'CONCLUIDA'
          ? `Restituição de ${formatBrlRefund(res.valor_confirmado)} da Venda #${vendaId} confirmada (${formatRestituicaoFormaLabel(res.forma_restituicao)})!`
          : `Restituição parcial de ${formatBrlRefund(res.valor_confirmado)} registrada. Saldo pendente: ${formatBrlRefund(res.saldo_a_restituir)}.`;
        showAlert('dashAlert', msg, true);

        await syncAllViewsAfterRefund(vendaId);
      } catch (err) {
        showAlert('restituicaoAlert', err.message);
      } finally {
        restituicaoSubmitting = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Confirmar Restituição';
        }
      }
    });

    // Detalhes da Venda
    async function openSaleDetails(vendaId) {
      try {
        const res = await apiRequest(`/api/vendas/${vendaId}`);
        const v = res.venda;
        if (!v) return;
        window._currentSaleDetailsId = v.id;

        document.getElementById('saleDetailsModalTitle').textContent = `Comprovante da Venda #${v.id}`;
        document.getElementById('saleDetailsModalSubtitle').textContent = `Emitido em ${parseSqliteDate(v.criado_em).toLocaleString('pt-BR')}`;

        let refundAlertHtml = '';
        if (v.status === 'ESTORNADA' && v.estorno) {
          const est = v.estorno;
          const divCancelada = Number(est.valor_divida_cancelada || 0);
          const aRest = Number(est.valor_a_restituir || 0);
          const rest = Number(est.valor_restituido || 0);
          const saldoRest = Number(est.saldo_a_restituir ?? Math.max(0, aRest - rest));
          const restList = Array.isArray(v.restituicoes) ? v.restituicoes : [];

          const restListHtml = restList.length > 0
            ? `<div style="margin-top: 8px; padding-top: 8px; border-top: 1px dashed #fca5a5;">
                <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; margin-bottom: 4px;">Restituições financeiras confirmadas:</div>
                ${restList.map(r => `
                  <div style="font-size: 12px; display: flex; justify-content: space-between; gap: 8px; margin-bottom: 2px;">
                    <span>• ${parseSqliteDate(r.criado_em).toLocaleString('pt-BR')} — <strong>${escapeHtml(formatRestituicaoFormaLabel(r.forma_restituicao))}</strong>${r.referencia ? ` (${escapeHtml(r.referencia)})` : ''}</span>
                    <strong class="tabular-font">${formatBrlRefund(r.valor)}</strong>
                  </div>
                `).join('')}
              </div>`
            : '';

          const breakdownLineHtml = est.status_restituicao && est.status_restituicao !== 'DESCONHECIDA'
            ? `<div style="display: flex; gap: 12px; flex-wrap: wrap; margin-top: 8px; font-size: 12px;">
                <span>Dívida cancelada: <strong class="tabular-font">${formatBrlRefund(divCancelada)}</strong></span>
                <span>•</span>
                <span>A restituir: <strong class="tabular-font">${formatBrlRefund(aRest)}</strong></span>
                <span>•</span>
                <span>Restituído: <strong class="tabular-font">${formatBrlRefund(rest)}</strong></span>
                ${renderRestituicaoStatusBadge(est.status_restituicao, { valorARestituir: aRest, valorRestituido: rest, valorDividaCancelada: divCancelada })}
              </div>`
            : `<div style="margin-top: 6px;">${renderRestituicaoStatusBadge(est.status_restituicao)}</div>`;

          const confirmBtnHtml = currentUser?.cargo === 'ADMIN' && (est.status_restituicao === 'PENDENTE' || est.status_restituicao === 'PARCIAL') && saldoRest > 0
            ? `<div style="margin-top: 10px;">
                <button type="button" class="btn-table-action" onclick="openConfirmRestituicaoModal(${v.id})" style="color: var(--action-green); border-color: var(--action-green-border); background: #ffffff; font-weight: 700; padding: 5px 10px;">
                  <svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> Confirmar Restituição (${formatBrlRefund(saldoRest)})
                </button>
              </div>`
            : '';

          refundAlertHtml = `
            <div style="background: #fef2f2; border: 1.5px solid #fecaca; border-radius: 12px; padding: 14px; margin-bottom: 18px; color: #991b1b; font-size: 13px;">
              <svg class="ui-icon" viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg> <strong>Venda Estornada:</strong> Valor comercial de <strong>${formatBrlRefund(est.valor_estornado)}</strong> estornado por <strong>${escapeHtml(est.admin_nome || 'Admin')}</strong> em ${parseSqliteDate(est.criado_em).toLocaleString('pt-BR')}.
              <div style="margin-top: 4px;"><em>Motivo: "${escapeHtml(est.motivo)}"</em></div>
              ${breakdownLineHtml}
              ${restListHtml}
              ${confirmBtnHtml}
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

        const footerActions = document.getElementById('saleDetailsFooterActions');
        if (footerActions) {
          if (v.status === 'CONCLUIDA' && currentUser && currentUser.cargo === 'ADMIN') {
            footerActions.innerHTML = `
              <button type="button" class="btn-table-action" onclick="openRefundModal(${v.id}, ${v.total_liquido}, '${v.forma_pagamento}', { origem: 'DETALHES_VENDA' })" style="color: var(--danger-red); border-color: #fecaca; background: #fff; font-weight: 700; padding: 7px 12px;">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg> Estornar Venda
              </button>
            `;
          } else if (v.status === 'ESTORNADA' && v.estorno && currentUser && currentUser.cargo === 'ADMIN' && (v.estorno.status_restituicao === 'PENDENTE' || v.estorno.status_restituicao === 'PARCIAL') && Number(v.estorno.saldo_a_restituir || 0) > 0) {
            footerActions.innerHTML = `
              <button type="button" class="btn-table-action" onclick="openConfirmRestituicaoModal(${v.id})" style="color: var(--action-green); border-color: var(--action-green-border); background: var(--action-green-light); font-weight: 700; padding: 7px 12px;">
                <svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> Confirmar Restituição (${formatBrlRefund(v.estorno.saldo_a_restituir)})
              </button>
            `;
          } else {
            footerActions.innerHTML = '';
          }
        }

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
      if (searchWrap) {
        const showSearch = tab === 'produtos';
        searchWrap.style.visibility = showSearch ? 'visible' : 'hidden';
        searchWrap.style.opacity = showSearch ? '1' : '0';
        searchWrap.style.pointerEvents = showSearch ? 'auto' : 'none';
      }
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
        const matchFn = typeof matchesSearchText === 'function'
          ? matchesSearchText
          : (txt, needle) => String(txt || '').toLowerCase().includes(String(needle || '').toLowerCase());
        produtos = produtos.filter(p =>
          (p.produto_nome && matchFn(p.produto_nome, currentCvSearch)) ||
          (p.produto_id && matchFn(String(p.produto_id), currentCvSearch)) ||
          (p.categoria_nome && matchFn(p.categoria_nome, currentCvSearch))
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
      const tbPagination = document.getElementById('tbSalesPagination');
      if (tbPagination) tbPagination.classList.toggle('hidden', tab !== 'vendas');
      if (salesFilters) {
        const showFilters = tab === 'vendas';
        salesFilters.style.visibility = showFilters ? 'visible' : 'hidden';
        salesFilters.style.opacity = showFilters ? '1' : '0';
        salesFilters.style.pointerEvents = showFilters ? 'auto' : 'none';
      }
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
        pagination.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 2px 0 2px;';
        const label=document.createElement('span');label.id='tbSalesPageText';label.setAttribute('aria-live','polite');label.style.cssText='font-size:13px;font-weight:600;color:var(--text-muted);';pagination.append(label);
        const btnWrap=document.createElement('div');btnWrap.style.cssText='display:flex;align-items:center;gap:8px;';
        for (const [id,text,delta] of [['tbSalesPrev','Anterior',-1],['tbSalesNext','Próxima',1]]) {
          const button=document.createElement('button');button.type='button';button.id=id;button.className='btn-action-secondary';button.textContent=text;
          button.onclick=()=>{currentTbPage+=delta;renderTbModalTable();};btnWrap.append(button);
        }
        pagination.append(btnWrap);
        const viewVendasEl=document.getElementById('tbViewVendas');
        if (viewVendasEl) viewVendasEl.after(pagination);
      }
      pagination.classList.toggle('hidden', currentTbTab !== 'vendas');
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
