    // ==========================================
    // ==========================================
    // DASHBOARD EXECUTIVO (Métricas & Pulso da Loja)
    // ==========================================
    let isDashboardLoading = false;
    let lastDashboardFetchTime = 0;
    let lastDashboardTimelineData = null;
    let dashChartResizeTimer = null;

    function applyRoleDashboardVisibility() {
      const isCaixa = currentUser && currentUser.cargo === 'CAIXA';

      const heroCard = document.getElementById('dashHeroCard');
      const ticketCard = document.getElementById('dashCardTicketMedio');
      const vendasCard = document.getElementById('dashCardVendasCaixa');
      const metodoCard = document.getElementById('dashCardMetodoLider');
      const vitrineCard = document.getElementById('dashCardVitrineTop');
      const ritmoCard = document.getElementById('dashCardRitmoFaturamento');
      const pulseGrid = document.getElementById('dashPulseGrid');
      const insightsGrid = document.getElementById('dashInsightsGrid');

      if (isCaixa) {
        if (heroCard) heroCard.classList.add('hidden');
        if (ticketCard) ticketCard.classList.add('hidden');
        if (metodoCard) metodoCard.classList.add('hidden');
        if (vitrineCard) vitrineCard.classList.add('hidden');
        if (vendasCard) vendasCard.classList.remove('hidden');
        if (ritmoCard) ritmoCard.classList.remove('hidden');

        if (pulseGrid) pulseGrid.classList.add('is-caixa');
        if (insightsGrid) insightsGrid.classList.add('is-caixa');

        const ritmoSubtitle = document.getElementById('dashRitmoSubtitle');
        if (ritmoSubtitle) ritmoSubtitle.textContent = 'Faturamento bruto diário nos últimos 7 dias';
        const semanaTotalLabel = document.getElementById('dashSemanaTotalLabel');
        if (semanaTotalLabel) semanaTotalLabel.textContent = 'Total Bruto da Semana';
      } else {
        if (heroCard) heroCard.classList.remove('hidden');
        if (ticketCard) ticketCard.classList.remove('hidden');
        if (metodoCard) metodoCard.classList.remove('hidden');
        if (vitrineCard) vitrineCard.classList.remove('hidden');
        if (vendasCard) vendasCard.classList.remove('hidden');
        if (ritmoCard) ritmoCard.classList.remove('hidden');

        if (pulseGrid) pulseGrid.classList.remove('is-caixa');
        if (insightsGrid) insightsGrid.classList.remove('is-caixa');

        const ritmoSubtitle = document.getElementById('dashRitmoSubtitle');
        if (ritmoSubtitle) ritmoSubtitle.textContent = 'Aceleração diária de faturamento na semana';
        const semanaTotalLabel = document.getElementById('dashSemanaTotalLabel');
        if (semanaTotalLabel) semanaTotalLabel.textContent = 'Total da Semana';
      }
    }

    function handleRadarEstoqueClick() {
      if (currentUser && currentUser.cargo === 'ADMIN') {
        switchTab('estoque');
      } else {
        if (typeof showToast === 'function') {
          showToast('Itens com estoque baixo identificado. Notifique a gerência para reposição.', 'info');
        }
      }
    }

    function handleRadarValidadeClick() {
      if (currentUser && currentUser.cargo === 'ADMIN') {
        switchTab('estoque');
        setTimeout(() => {
          const sel = document.getElementById('filterValidadeSelect');
          if (sel) {
            sel.value = 'ALERTA_3M';
            loadProductsList();
          }
        }, 100);
      } else {
        if (typeof showToast === 'function') {
          showToast('Verifique na etiqueta ou consulte a gerência sobre itens com validade próxima.', 'info');
        }
      }
    }

    function escapeDashHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    function formatFriendlyPaymentMethod(method) {
      if (!method || method === 'Nenhum') return 'Sem Vendas';
      const map = {
        'CARTAO_CREDITO': 'Cartão de Crédito',
        'CARTAO_DEBITO': 'Cartão de Débito',
        'PIX': 'PIX',
        'DINHEIRO': 'Dinheiro',
        'CREDITO_LOJA': 'Crediário / Carnê',
        'MULTIPLO': 'Múltiplos Meios'
      };
      return map[method] || method;
    }

    function openProdutoFromDash(productName) {
      if (typeof switchTab === 'function') switchTab('estoque');
      setTimeout(() => {
        const input = document.getElementById('searchProductInput');
        if (input) {
          input.value = productName || '';
          const btnClear = document.getElementById('btnClearSearchProduct');
          if (btnClear) btnClear.style.display = input.value ? 'inline-flex' : 'none';
          if (typeof filterProductsDebounced === 'function') {
            filterProductsDebounced();
          }
        }
      }, 120);
    }

    async function loadDashboardMetrics(force = false) {
      const now = Date.now();
      if (!force && isDashboardLoading) return;
      if (!force && (now - lastDashboardFetchTime < 4000)) return;

      isDashboardLoading = true;
      const refreshBtn = document.querySelector('.btn-dash-refresh');
      const refreshIcon = refreshBtn?.querySelector('svg');
      if (refreshIcon) refreshIcon.classList.add('dash-spinning');

      applyRoleDashboardVisibility();

      try {
        // Atualiza display da data do cabeçalho
        const todayDateEl = document.getElementById('dashTodayDateDisplay');
        if (todayDateEl) {
          const hojeDate = new Date();
          const opts = { weekday: 'short', day: '2-digit', month: 'short' };
          const dataFormatada = hojeDate.toLocaleDateString('pt-BR', opts);
          todayDateEl.textContent = `${dataFormatada.charAt(0).toUpperCase() + dataFormatada.slice(1)} • Em tempo real`;
        }

        const token = authToken || localStorage.getItem('pdv_token');
        const isCaixa = currentUser && currentUser.cargo === 'CAIXA';

        // Carrega dados em paralelo:
        // 1. Relatório de Hoje (KPIs comerciais e método líder)
        // 2. Relatório Semanal (Vitrine top sellers e timeline dos 7 dias)
        // 3. Lembretes de Vencimento do Crediário
        // 4. Produtos (para radar de estoque crítico)
        const [repHojeRes, repSemanaRes, lembretesRes, prodsRes] = await Promise.allSettled([
          apiRequest('/api/relatorios/vendas?periodo=hoje'),
          apiRequest('/api/relatorios/vendas?periodo=semanal'),
          (window.api && typeof window.api.getLembretesVencimento === 'function')
            ? window.api.getLembretesVencimento({ dias: 7 }, token)
            : apiRequest('/api/clientes/lembretes-vencimento?dias=7'),
          apiRequest('/api/produtos?ativo=1&limit=100')
        ]);

        lastDashboardFetchTime = Date.now();

        // 1. Pulso Comercial de Hoje
        if (repHojeRes.status === 'fulfilled' && repHojeRes.value) {
          const repHoje = repHojeRes.value || {};
          const m = repHoje.metricas || repHoje.kpis || {};
          const qtdConcluidas = Number(m.quantidade_vendas ?? m.qtd_concluidas ?? 0);
          const qtdEstornos = Number(m.quantidade_estornos ?? m.qtd_estornos ?? 0);

          const qtdVendasEl = document.getElementById('dashQtdVendas');
          if (qtdVendasEl) qtdVendasEl.textContent = String(qtdConcluidas);

          const statusVendasEl = document.getElementById('dashStatusVendas');
          if (statusVendasEl) {
            statusVendasEl.textContent = qtdConcluidas > 0 ? (isCaixa ? 'Concluídas no caixa' : '100% concluídas') : 'Aguardando vendas';
          }

          const estornosSubtextEl = document.getElementById('dashEstornosSubtext');
          if (estornosSubtextEl) {
            if (isCaixa) {
              estornosSubtextEl.textContent = '';
            } else {
              estornosSubtextEl.textContent = `• ${qtdEstornos} ${qtdEstornos === 1 ? 'estorno' : 'estornos'}`;
            }
          }

          if (!isCaixa) {
            const faturamentoLiquido = Number(m.total_liquido_real ?? m.faturamentoLiquidoReal ?? (m.total_bruto - m.total_desconto) ?? 0);
            const totalBruto = Number(m.total_bruto || 0);
            const totalDesconto = Number(m.total_desconto || 0);
            const ticketMedio = qtdConcluidas > 0 ? (faturamentoLiquido / qtdConcluidas) : 0;

            if (!lastReportData || !lastReportData.detalhamento_metodos_pagamento) {
              lastReportData = repHoje;
            }

            const heroLiqEl = document.getElementById('dashHeroLiquido');
            if (heroLiqEl) heroLiqEl.textContent = `R$ ${faturamentoLiquido.toFixed(2).replace('.', ',')}`;

            const heroBrutoEl = document.getElementById('dashHeroBruto');
            if (heroBrutoEl) heroBrutoEl.textContent = `Bruto: R$ ${totalBruto.toFixed(2).replace('.', ',')}`;

            const heroDescEl = document.getElementById('dashHeroDesconto');
            if (heroDescEl) heroDescEl.textContent = `Descontos: -R$ ${totalDesconto.toFixed(2).replace('.', ',')}`;

            const ticketEl = document.getElementById('dashTicketMedio');
            if (ticketEl) ticketEl.textContent = `R$ ${ticketMedio.toFixed(2).replace('.', ',')}`;

            // Método Líder
            const metodoLider = m.metodo_predominante || repHoje.metodoPredominante;
            const metodoEl = document.getElementById('dashMetodoLider');
            const metodoSubtextEl = document.getElementById('dashMetodoSubtext');
            if (metodoEl && metodoSubtextEl) {
              if (metodoLider && metodoLider.forma_pagamento && metodoLider.forma_pagamento !== 'Nenhum' && Number(metodoLider.quantidade || 0) > 0) {
                metodoEl.textContent = formatFriendlyPaymentMethod(metodoLider.forma_pagamento);
                const q = Number(metodoLider.quantidade || 0);
                const val = Number(metodoLider.valor_total || 0).toFixed(2).replace('.', ',');
                metodoSubtextEl.textContent = `${q} transaç${q === 1 ? 'ão' : 'ões'} • R$ ${val}`;
              } else {
                metodoEl.textContent = '—';
                metodoSubtextEl.textContent = 'Aguardando vendas hoje';
              }
            }
          }
        }

        // 2. Radar de Crediário
        const radarCredDesc = document.getElementById('dashRadarCrediarioDesc');
        if (radarCredDesc) {
          if (lembretesRes.status === 'fulfilled' && lembretesRes.value) {
            const lembretes = lembretesRes.value.lembretes || [];
            const criticosCred = lembretes.filter(l => l.status === 'ATRASADA' || (typeof l.dias_para_vencimento === 'number' && l.dias_para_vencimento <= 0));
            const totalValorCred = criticosCred.reduce((acc, l) => acc + (Number(l.valor) || 0), 0);
            const totalParcelasCriticas = criticosCred.reduce((acc, l) => acc + (Number(l.quantidade_parcelas) || 1), 0);

            if (criticosCred.length === 0) {
              radarCredDesc.innerHTML = 'Nenhuma parcela vencendo hoje ou atrasada. Crediário em dia!';
            } else if (totalParcelasCriticas > criticosCred.length) {
              radarCredDesc.innerHTML = `<strong>${criticosCred.length} vencimento${criticosCred.length > 1 ? 's' : ''}</strong> (${totalParcelasCriticas} parcelas) vencendo hoje ou em atraso (Total: <strong>R$ ${totalValorCred.toFixed(2).replace('.', ',')}</strong>).`;
            } else {
              radarCredDesc.innerHTML = `<strong>${criticosCred.length} parcela${criticosCred.length > 1 ? 's' : ''}</strong> vencendo hoje ou em atraso (Total: <strong>R$ ${totalValorCred.toFixed(2).replace('.', ',')}</strong>).`;
            }
          } else {
            radarCredDesc.innerHTML = 'Não foi possível consultar os lembretes do crediário.';
          }
        }

        // 3. Radar de Estoque & Radar de Validade (3 Meses)
        const radarEstoqueDesc = document.getElementById('dashRadarEstoqueDesc');
        const radarValidadeDesc = document.getElementById('dashRadarValidadeDesc');
        if (prodsRes.status === 'fulfilled' && prodsRes.value) {
          const produtos = prodsRes.value.produtos || [];
          if (radarEstoqueDesc) {
            const criticosEstoque = produtos.filter(p => Number(p.quantidade_estoque) <= 2);
            if (criticosEstoque.length === 0) {
              radarEstoqueDesc.innerHTML = 'Todos os produtos cadastrados com estoque saudável.';
            } else {
              radarEstoqueDesc.innerHTML = `<strong>${criticosEstoque.length} peça${criticosEstoque.length > 1 ? 's' : ''}</strong> com estoque crítico (&le; 2 un). Atenção na reposição!`;
            }
          }

          if (radarValidadeDesc) {
            const alertasVal = prodsRes.value.alertas_validade;
            const qtdVencidos = alertasVal ? Number(alertasVal.vencidos_count || 0) : produtos.filter(p => p.status_validade === 'VENCIDO').length;
            const qtdVencendo3m = alertasVal ? Number(alertasVal.vencendo_3_meses_count || 0) : produtos.filter(p => p.status_validade === 'VENCENDO_3M').length;
            const totalAlerta = qtdVencidos + qtdVencendo3m;

            if (totalAlerta === 0) {
              radarValidadeDesc.innerHTML = 'Nenhum produto vencido ou vencendo nos próximos 3 meses.';
            } else if (qtdVencidos > 0 && qtdVencendo3m > 0) {
              radarValidadeDesc.innerHTML = `<strong>${qtdVencidos} vencido${qtdVencidos > 1 ? 's' : ''}</strong> e <strong>${qtdVencendo3m} vencendo</strong> em até 3 meses.`;
            } else if (qtdVencidos > 0) {
              radarValidadeDesc.innerHTML = `<strong>${qtdVencidos} produto${qtdVencidos > 1 ? 's' : ''} vencido${qtdVencidos > 1 ? 's' : ''}</strong> identificado${qtdVencidos > 1 ? 's' : ''} no estoque.`;
            } else {
              radarValidadeDesc.innerHTML = `<strong>${qtdVencendo3m} produto${qtdVencendo3m > 1 ? 's' : ''}</strong> vencendo nos próximos 3 meses.`;
            }
          }
        } else {
          if (radarEstoqueDesc) radarEstoqueDesc.innerHTML = 'Não foi possível consultar as peças com estoque crítico.';
          if (radarValidadeDesc) radarValidadeDesc.innerHTML = 'Não foi possível consultar os alertas de validade.';
        }

        // 4. Vitrine de Mais Vendidos & Ritmo da Semana
        if (repSemanaRes.status === 'fulfilled' && repSemanaRes.value) {
          const repSemana = repSemanaRes.value || {};
          const mSemana = repSemana.metricas || repSemana.kpis || {};
          const faturadoSemana = Number(mSemana.total_liquido_real ?? mSemana.faturamentoLiquidoReal ?? (mSemana.total_bruto - mSemana.total_desconto) ?? 0);
          const qtdSemana = Number(mSemana.quantidade_vendas ?? mSemana.qtd_concluidas ?? 0);
          const itens = repSemana.itens_mais_vendidos || repSemana.itensMaisVendidos || [];
          const timelineData = repSemana.graficos?.timeline || repSemana.dadosGraficoTimeline || [];

          lastDashboardTimelineData = timelineData;

          let totalBrutoSemana = 0;
          let totalVendasSemana = 0;
          if (Array.isArray(timelineData)) {
            for (const t of timelineData) {
              totalBrutoSemana += Number(t.total_bruto || 0);
              totalVendasSemana += Number(t.total_vendas || 0);
            }
          }

          // Vitrine de Mais Vendidos (apenas ADMIN)
          if (!isCaixa) {
            const topListEl = document.getElementById('dashTopProductsList');
            if (topListEl) {
              if (itens.length === 0) {
                topListEl.innerHTML = '<div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 13px;">Nenhuma venda registrada nos últimos 7 dias.</div>';
              } else {
                topListEl.innerHTML = itens.slice(0, 5).map((item, idx) => {
                  const nomeEsc = escapeDashHtml(item.produto_nome);
                  const catEsc = escapeDashHtml(item.categoria_nome || 'Geral');
                  const totalVendido = Number(item.total_vendido || 0);
                  const totalFaturado = Number(item.total_faturado || 0).toFixed(2).replace('.', ',');
                  const imgSrc = item.imagem_path ? resolveImgSrc(item.imagem_path) : '';
                  const thumb = imgSrc
                    ? `<img src="${imgSrc}" alt="${nomeEsc}" onerror="this.onerror=null; this.parentElement.innerHTML='<svg class=\\'ui-icon\\' viewBox=\\'0 0 24 24\\'><path d=\\'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z\\'/><path d=\\'M3 6h18\\'/><path d=\\'M16 10a4 4 0 0 1-8 0\\'/></svg>'">`
                    : `<svg class="ui-icon" viewBox="0 0 24 24"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`;

                  return `
                    <div class="dash-product-item" data-product-name="${nomeEsc}" onclick="openProdutoFromDash(this.dataset.productName)" style="cursor: pointer;" title="Clique para ver ${nomeEsc} no estoque">
                      <div class="dash-product-left">
                        <div class="dash-product-rank">${idx + 1}</div>
                        <div class="dash-product-thumb">${thumb}</div>
                        <div class="dash-product-details">
                          <div class="dash-product-name" title="${nomeEsc}">${nomeEsc}</div>
                          <div class="dash-product-cat">${catEsc}</div>
                        </div>
                      </div>
                      <div class="dash-product-stats">
                        <div class="dash-product-sales-count">${totalVendido} ${totalVendido === 1 ? 'peça' : 'peças'}</div>
                        <div class="dash-product-sales-revenue">R$ ${totalFaturado}</div>
                      </div>
                    </div>
                  `;
                }).join('');
              }
            }
          }

          // Ritmo da Semana (Timeline SVG Spline)
          const semanaTotalEl = document.getElementById('dashSemanaTotal');
          if (semanaTotalEl) {
            if (isCaixa) {
              semanaTotalEl.textContent = `R$ ${totalBrutoSemana.toFixed(2).replace('.', ',')}`;
            } else {
              semanaTotalEl.textContent = `R$ ${faturadoSemana.toFixed(2).replace('.', ',')}`;
            }
          }

          const semanaQtdEl = document.getElementById('dashSemanaQtd');
          if (semanaQtdEl) {
            const qtdExibir = isCaixa ? totalVendasSemana : qtdSemana;
            semanaQtdEl.textContent = `${qtdExibir} pedido${qtdExibir !== 1 ? 's' : ''}`;
          }

          renderDashboardSplineChart(timelineData);
        }

      } catch (err) {
        console.error('Erro ao carregar métricas do dashboard executivo:', err);
      } finally {
        isDashboardLoading = false;
        if (refreshIcon) refreshIcon.classList.remove('dash-spinning');
      }
    }

    function renderDashboardSplineChart(timelineData) {
      lastDashboardTimelineData = timelineData;
      const wrapEl = document.getElementById('dashChartWrap');
      const axisEl = document.getElementById('dashChartAxis');
      if (!wrapEl) return;

      const themePrimary = window.currentCustomization?.colors?.primary || '#d1998c';
      const isCaixa = currentUser && currentUser.cargo === 'CAIXA';
      const daysOfWeek = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
      const daysOfWeekFull = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
      const pointsData = [];

      // Monta os últimos 7 dias (do D-6 até Hoje D-0)
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dia = String(d.getDate()).padStart(2, '0');
        const mes = String(d.getMonth() + 1).padStart(2, '0');
        const ano = d.getFullYear();
        const dKey = `${dia}/${mes}`;
        const fullDateKey = `${dia}/${mes}/${ano}`;
        const isoKey = `${ano}-${mes}-${dia}`;
        const dayLabel = i === 0 ? 'Hoje' : daysOfWeek[d.getDay()];
        const fullDayLabel = i === 0 ? 'Hoje' : daysOfWeekFull[d.getDay()];

        const match = Array.isArray(timelineData)
          ? timelineData.find(t =>
              t.tempo_chave === isoKey ||
              t.tempo_label === fullDateKey ||
              t.tempo_label === dKey ||
              (typeof t.tempo_label === 'string' && t.tempo_label.startsWith(dKey))
            )
          : null;
        const valLiquido = match ? Number(match.total_valor || 0) : 0;
        const valBruto = match ? Number(match.total_bruto || match.total_valor || 0) : 0;
        const sales = match ? Number(match.total_vendas || 0) : 0;
        const val = isCaixa ? valBruto : valLiquido;

        pointsData.push({
          dateStr: dKey,
          label: dayLabel,
          fullLabel: fullDayLabel,
          val,
          valLiquido,
          valBruto,
          sales,
          isToday: i === 0
        });
      }

      const rawMax = Math.max(...pointsData.map(p => p.val), 0);
      const maxVal = rawMax > 0 ? Math.ceil(rawMax * 1.18) : 50;
      const width = Math.max(wrapEl.clientWidth || 440, 320);
      const height = 160;
      const padX = Math.min(Math.max(width * 0.05, 24), 44);
      const padTop = 24;
      const padBottom = 22;
      const usableH = height - padTop - padBottom;
      const baselineY = height - padBottom;
      const stepX = (width - padX * 2) / (pointsData.length - 1);

      const points = pointsData.map((p, idx) => {
        const x = padX + idx * stepX;
        const y = baselineY - (p.val / maxVal) * usableH;
        return { ...p, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), idx };
      });

      // Bezier Cubic Spline com tangentes horizontais (sem overshoot)
      let pathD = `M ${points[0].x} ${points[0].y}`;
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i];
        const p1 = points[i + 1];
        const cpX = Number(((p0.x + p1.x) / 2).toFixed(1));
        pathD += ` C ${cpX} ${p0.y}, ${cpX} ${p1.y}, ${p1.x} ${p1.y}`;
      }

      const areaD = `${pathD} L ${points[points.length - 1].x} ${baselineY} L ${points[0].x} ${baselineY} Z`;

      const circles = points.map(p => {
        const hasSales = p.val > 0;
        const valShort = p.val >= 1000
          ? `R$ ${(p.val / 1000).toFixed(1).replace('.', ',')}k`
          : `R$ ${p.val.toFixed(2).replace('.', ',')}`;
        return `
          <g style="pointer-events: none;">
            <circle id="dashPointCircle_${p.idx}" cx="${p.x}" cy="${p.y}" r="${p.isToday || hasSales ? 5.5 : 4}" 
              fill="${p.isToday || hasSales ? themePrimary : '#ffffff'}" 
              stroke="${themePrimary}" stroke-width="${p.isToday || hasSales ? 2.5 : 2}" 
              style="transition: all 0.2s ease;">
            </circle>
            ${hasSales ? `<text x="${p.x}" y="${Math.max(12, p.y - 9)}" text-anchor="middle" font-size="10" font-weight="800" fill="${themePrimary}">${valShort}</text>` : ''}
          </g>
        `;
      }).join('');

      const hoverCols = points.map(p => {
        const colLeft = p.idx === 0 ? 0 : (points[p.idx - 1].x + p.x) / 2;
        const colRight = p.idx === points.length - 1 ? width : (p.x + points[p.idx + 1].x) / 2;
        const colWidth = colRight - colLeft;
        return `
          <rect class="dash-chart-hover-col" data-idx="${p.idx}" x="${colLeft}" y="0" width="${colWidth}" height="${height}" 
            fill="transparent" style="cursor: pointer;"></rect>
        `;
      }).join('');

      const gLine1 = padTop + usableH * 0.25;
      const gLine2 = padTop + usableH * 0.5;
      const gLine3 = padTop + usableH * 0.75;

      wrapEl.innerHTML = `
        <svg viewBox="0 0 ${width} ${height}" style="width: 100%; height: 100%; display: block; overflow: visible;">
          <defs>
            <linearGradient id="dashAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="${themePrimary}" stop-opacity="0.38"/>
              <stop offset="100%" stop-color="${themePrimary}" stop-opacity="0.02"/>
            </linearGradient>
          </defs>
          <line x1="0" y1="${gLine1}" x2="${width}" y2="${gLine1}" stroke="#f1e6e8" stroke-dasharray="3,3" stroke-width="1"/>
          <line x1="0" y1="${gLine2}" x2="${width}" y2="${gLine2}" stroke="#f1e6e8" stroke-dasharray="3,3" stroke-width="1"/>
          <line x1="0" y1="${gLine3}" x2="${width}" y2="${gLine3}" stroke="#f1e6e8" stroke-dasharray="3,3" stroke-width="1"/>
          <line x1="0" y1="${baselineY}" x2="${width}" y2="${baselineY}" stroke="#e2e8f0" stroke-width="1"/>
          <line id="dashChartGuideline" x1="0" y1="12" x2="0" y2="${baselineY + 4}" stroke="${themePrimary}" stroke-width="1.5" stroke-dasharray="3,3" opacity="0" style="transition: opacity 0.15s ease; pointer-events: none;" />
          <path d="${areaD}" fill="url(#dashAreaGrad)"/>
          <path d="${pathD}" fill="none" stroke="${themePrimary}" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"/>
          ${circles}
          ${hoverCols}
        </svg>
        <div class="dash-chart-tooltip" id="dashChartTooltip">
          <div class="dash-tooltip-date" id="dashTooltipDate">Hoje • 00/00</div>
          <div class="dash-tooltip-val" id="dashTooltipVal">R$ 0,00</div>
          <div class="dash-tooltip-sub" id="dashTooltipSub">
            <span class="dash-tooltip-dot"></span>
            <span id="dashTooltipSales">0 vendas</span>
          </div>
        </div>
      `;

      if (axisEl) {
        axisEl.innerHTML = points.map(p => `
          <span style="${p.isToday ? 'color: var(--primary-rose-text); font-weight: 800;' : ''}">${p.label}</span>
        `).join('');
      }

      // Interatividade do Hover com Tooltip
      const tooltip = document.getElementById('dashChartTooltip');
      const guideline = document.getElementById('dashChartGuideline');

      wrapEl.querySelectorAll('.dash-chart-hover-col').forEach(col => {
        col.addEventListener('mouseenter', () => {
          const idx = parseInt(col.getAttribute('data-idx'), 10);
          const p = points[idx];
          if (!p || !tooltip) return;

          // Destaca círculo
          points.forEach(pt => {
            const c = document.getElementById(`dashPointCircle_${pt.idx}`);
            if (c) {
              c.setAttribute('r', '4');
              c.setAttribute('stroke-width', '2');
              c.setAttribute('fill', pt.val > 0 ? themePrimary : '#ffffff');
            }
          });
          const activeCircle = document.getElementById(`dashPointCircle_${idx}`);
          if (activeCircle) {
            activeCircle.setAttribute('r', '6.5');
            activeCircle.setAttribute('stroke-width', '3');
            activeCircle.setAttribute('fill', themePrimary);
          }

          // Linha guia
          if (guideline) {
            guideline.setAttribute('x1', p.x);
            guideline.setAttribute('x2', p.x);
            guideline.setAttribute('opacity', '1');
          }

          // Preenche dados do tooltip
          const dateEl = document.getElementById('dashTooltipDate');
          const valEl = document.getElementById('dashTooltipVal');
          const salesEl = document.getElementById('dashTooltipSales');

          if (dateEl) {
            dateEl.textContent = `${p.fullLabel} • ${p.dateStr}`;
          }

          if (isCaixa) {
            if (valEl) valEl.textContent = `R$ ${p.valBruto.toFixed(2).replace('.', ',')}`;
            if (salesEl) salesEl.textContent = `${p.sales} ${p.sales === 1 ? 'venda no dia' : 'vendas no dia'}`;
          } else {
            if (valEl) valEl.textContent = `R$ ${p.valLiquido.toFixed(2).replace('.', ',')}`;
            if (salesEl) {
              salesEl.innerHTML = `${p.sales} ${p.sales === 1 ? 'venda' : 'vendas'} <span style="opacity: 0.5;">•</span> Bruto: R$ ${p.valBruto.toFixed(2).replace('.', ',')}`;
            }
          }

          // Posicionamento seguro dentro da caixa
          const tooltipWidth = tooltip.offsetWidth || 150;
          let tx = p.x;
          if (tx - tooltipWidth / 2 < 8) tx = tooltipWidth / 2 + 8;
          if (tx + tooltipWidth / 2 > width - 8) tx = width - tooltipWidth / 2 - 8;

          tooltip.style.left = `${tx}px`;
          tooltip.style.top = `${p.y}px`;
          tooltip.classList.add('visible');
        });
      });

      wrapEl.addEventListener('mouseleave', () => {
        if (tooltip) tooltip.classList.remove('visible');
        if (guideline) guideline.setAttribute('opacity', '0');
        points.forEach(p => {
          const c = document.getElementById(`dashPointCircle_${p.idx}`);
          if (c) {
            const hasSales = p.val > 0;
            c.setAttribute('r', p.isToday || hasSales ? '5.5' : '4');
            c.setAttribute('stroke-width', p.isToday || hasSales ? '2.5' : '2');
            c.setAttribute('fill', p.isToday || hasSales ? themePrimary : '#ffffff');
          }
        });
      });
    }

    // Listener de redimensionamento da janela para atualizar o gráfico
    window.addEventListener('resize', () => {
      clearTimeout(dashChartResizeTimer);
      dashChartResizeTimer = setTimeout(() => {
        const sec = document.getElementById('tabDashboardSection');
        if (sec && !sec.classList.contains('hidden') && lastDashboardTimelineData) {
          renderDashboardSplineChart(lastDashboardTimelineData);
        }
      }, 120);
    });
