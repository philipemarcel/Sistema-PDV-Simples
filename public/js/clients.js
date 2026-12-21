    // ==========================================
    // CLIENTES & CREDIÁRIO
    // ==========================================
    let loadedClientes = [];
    let currentClientPage = 1;
    let currentClientesFilter = 'todos';
    let currentClientesSort = 'recentes';
    let clienteAtualId = null;
    let searchClientesTimer = null;
    let avulsoModalState = null;
    let avulsoSubmitting = false;

    function formatVendaFormaPagamentoClient(code, parcelas = 1) {
      const map = {
        DINHEIRO: 'Dinheiro',
        PIX: 'PIX',
        CARTAO_DEBITO: 'Débito',
        CARTAO_CREDITO: 'Crédito',
        CREDITO_LOJA: 'Crediário',
        MULTIPLO: 'Múltiplo'
      };
      const label = map[code] || code || '—';
      return Number(parcelas || 1) > 1 ? `${label} (${parcelas}x)` : label;
    }

    function applyClientesFilterAndSort() {
      const all = Array.isArray(loadedClientes) ? loadedClientes : [];
      const devedores = all.filter(c => Number(c.saldo_devedor || 0) > 0);
      const restituir = all.filter(c => Number(c.total_a_restituir || 0) > 0);
      const quites = all.filter(c => Number(c.saldo_devedor || 0) <= 0);

      const setCount = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
      setCount('countCliFilterTodos', all.length);
      setCount('countCliFilterDevedores', devedores.length);
      setCount('countCliFilterRestituir', restituir.length);
      setCount('countCliFilterQuites', quites.length);

      const btnRest = document.getElementById('btnCliFilterRestituir');
      if (btnRest) {
        btnRest.classList.toggle('hidden', restituir.length === 0 && currentClientesFilter !== 'restituir');
      }

      let filtered = all;
      if (currentClientesFilter === 'devedores') filtered = devedores;
      else if (currentClientesFilter === 'restituir') filtered = restituir;
      else if (currentClientesFilter === 'quites') filtered = quites;

      const sorted = filtered.slice();
      if (currentClientesSort === 'maior_saldo') {
        sorted.sort((a, b) => Number(b.saldo_devedor || 0) - Number(a.saldo_devedor || 0) || String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
      } else if (currentClientesSort === 'nome_az') {
        sorted.sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
      }

      document.querySelectorAll('#clientesFilterPills .cliente-filter-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.clientFilter === currentClientesFilter);
      });

      renderClientesTable(sorted);
    }

    function setClientesFilter(filter) {
      currentClientesFilter = filter || 'todos';
      applyClientesFilterAndSort();
    }
    window.setClientesFilter = setClientesFilter;

    function setClientesSort(sort) {
      currentClientesSort = sort || 'recentes';
      applyClientesFilterAndSort();
    }
    window.setClientesSort = setClientesSort;

    const brlClientFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

    function formatBrlClient(val) {
      return brlClientFormatter.format(Number(val || 0)).replace(/\u00A0/g, ' ');
    }

    function toCentsClient(value) {
      if (value === null || value === undefined || value === '') return null;
      const text = String(value).trim().replace(',', '.');
      if (!/^\d{1,9}(\.\d{0,2})?$/.test(text)) return null;
      const [whole, decimal = ''] = text.split('.');
      return Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
    }

    function formatDateBrClient(isoDate) {
      if (!isoDate) return '—';
      const dateStr = String(isoDate).slice(0, 10);
      return new Date(dateStr + 'T00:00:00').toLocaleDateString('pt-BR');
    }

    function formatFormaPagamentoClient(code) {
      const map = {
        DINHEIRO: 'Dinheiro',
        PIX: 'PIX',
        CARTAO_DEBITO: 'Cartão de Débito',
        CARTAO_CREDITO: 'Cartão de Crédito'
      };
      return map[code] || '';
    }

    function toggleParcelaGroupDetail(detailKey, triggerBtn = null) {
      const detailRow = document.querySelector(`tr[data-detail-for="${CSS.escape(detailKey)}"]`);
      if (!detailRow) return;
      const isHidden = detailRow.classList.toggle('hidden');
      const expanded = !isHidden;
      document.querySelectorAll(`[data-toggle-group="${CSS.escape(detailKey)}"]`).forEach(btn => {
        btn.setAttribute('aria-expanded', String(expanded));
      });
      if (triggerBtn) {
        triggerBtn.setAttribute('aria-expanded', String(expanded));
      }
    }
    window.toggleParcelaGroupDetail = toggleParcelaGroupDetail;

    function buildParcelasBreakdownHtml(parcelas, { allowIndividualPay = true } = {}) {
      const rowsHtml = parcelas.map(p => {
        const pid = p.parcela_id ?? p.id;
        const orig = Number(p.valor_original ?? p.valor ?? 0);
        const pago = Number(p.valor_pago ?? 0);
        const rest = Number(p.valor_restante ?? (p.status === 'PAGA' || p.status === 'CANCELADA' ? 0 : orig));
        const isOpen = p.status === 'PENDENTE' || p.status === 'ATRASADA';
        let statusTag = '';
        if (p.status === 'PAGA') {
          statusTag = `<span class="badge-payment" style="color: var(--action-green); background: var(--action-green-light); border: 1px solid var(--action-green-border); font-size: 10.5px; padding: 2px 6px;">Paga</span>`;
        } else if (p.status === 'CANCELADA') {
          statusTag = `<span class="badge-payment" style="font-size: 10.5px; padding: 2px 6px;">Cancelada</span>`;
        } else if (p.status === 'ATRASADA') {
          statusTag = `<span class="badge-payment" style="color: var(--danger-red); background: var(--danger-red-light); border: 1px solid var(--danger-red-border); font-size: 10.5px; padding: 2px 6px;">Atrasada</span>`;
        } else {
          statusTag = `<span class="badge-payment" style="color: var(--accent-yellow); background: var(--accent-yellow-light); border: 1px solid var(--accent-yellow-border); font-size: 10.5px; padding: 2px 6px;">Pendente</span>`;
        }

        const vendaDataFmt = p.venda_data ? parseSqliteDate(p.venda_data).toLocaleDateString('pt-BR') : '';
        return `
          <tr>
            <td style="white-space: nowrap;">
              <button type="button" class="btn-table-action" onclick="openSaleDetails(${p.venda_id})" style="padding: 2px 7px; font-size: 11px; font-weight: 700;" title="Ver detalhes da Venda #${p.venda_id}">
                Venda #${p.venda_id}
              </button>
              ${vendaDataFmt ? `<span style="font-size: 10.5px; color: var(--text-muted); margin-left: 3px;">${vendaDataFmt}</span>` : ''}
            </td>
            <td class="tabular-font" style="text-align: center; font-weight: 600; white-space: nowrap;">${p.numero_parcela}/${p.total_parcelas}</td>
            <td class="tabular-font" style="text-align: right; white-space: nowrap;">${formatBrlClient(orig)}</td>
            <td class="tabular-font" style="text-align: right; white-space: nowrap; color: ${pago > 0 ? 'var(--action-green)' : 'var(--text-light)'}; font-weight: ${pago > 0 ? '700' : '400'};">${pago > 0 ? formatBrlClient(pago) : '—'}</td>
            <td class="tabular-font" style="text-align: right; white-space: nowrap; font-weight: 800; color: ${isOpen && p.status === 'ATRASADA' ? 'var(--danger-red)' : 'var(--text-main)'};">${isOpen ? formatBrlClient(rest) : 'R$ 0,00'}</td>
            <td style="text-align: center; white-space: nowrap;">${statusTag}</td>
            <td style="text-align: right; white-space: nowrap;">
              ${allowIndividualPay && isOpen
                ? `<div class="crediario-actions-row">
                    <button type="button" class="btn-table-action" onclick="confirmarPagarParcela(${pid})" style="color: var(--action-green); border-color: rgba(43, 130, 91, 0.25); background: var(--action-green-light); font-weight: 700; padding: 3px 7px; font-size: 11px;" title="Dar baixa somente nesta parcela">
                      <svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> <span>Baixar</span>
                    </button>
                    ${currentUser?.cargo === 'ADMIN'
                      ? `<button type="button" class="btn-table-action" onclick="openRefundModal(${p.venda_id}, ${Number(p.venda_total || orig)}, 'CREDITO_LOJA', { origem: 'CREDIARIO_CLIENTE' })" style="color: var(--danger-red); border-color: #fecaca; background: #fff; font-weight: 700; padding: 3px 7px; font-size: 11px;" title="Estornar a Venda #${p.venda_id} e cancelar suas parcelas em aberto">
                          <svg class="ui-icon" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg> <span>Estornar</span>
                        </button>`
                      : ''}
                  </div>`
                : `<span style="font-size: 11px; color: var(--text-light);">${p.status === 'PAGA' ? 'Quitada' : '—'}</span>`}
            </td>
          </tr>
        `;
      }).join('');

      return `
        <div class="parcela-group-detail-box">
          <div class="parcela-group-detail-title">
            <span>Detalhamento das ${parcelas.length} parcelas agrupadas neste vencimento</span>
            <span>Clique em uma venda para ver os itens</span>
          </div>
          <table class="parcela-detail-subtable">
            <thead>
              <tr>
                <th>Venda</th>
                <th style="text-align: center;">Parc.</th>
                <th style="text-align: right;">Original</th>
                <th style="text-align: right;">Pago</th>
                <th style="text-align: right;">Restante</th>
                <th style="text-align: center;">Status</th>
                <th style="text-align: right;">Ação</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      `;
    }

    function searchClientesDebounced() {
      clearTimeout(searchClientesTimer);
      searchClientesTimer = setTimeout(() => loadClientes(), 350);
    }

    async function loadClientes(page = 1) {
      try {
        const token = localStorage.getItem('pdv_token');
        const busca = document.getElementById('searchClienteInput')?.value || '';
        const res = await window.api.getClientes({ busca, ativo: 1, page, limit: 50 }, token);
        if (!res.sucesso) throw new Error(res.erro);
        loadedClientes = res.clientes || [];
        if (busca && busca.trim() && typeof mergeAccentFilteredClientes === 'function') {
          loadedClientes = await mergeAccentFilteredClientes(loadedClientes, busca.trim(), token);
        }
        applyClientesFilterAndSort();
        currentClientPage = res.paginacao?.page || 1;
        let pager = document.getElementById('clientesPagination');
        if (!pager) {
          pager = document.createElement('div');
          pager.id = 'clientesPagination';
          pager.style.cssText = 'display:flex;gap:12px;align-items:center;justify-content:flex-end;padding:14px 2px 0 2px;';
          const tableEl = document.getElementById('clientesTableBody')?.closest('table');
          const scrollBox = tableEl?.closest('.table-scroll-container')?.parentElement || tableEl?.parentElement;
          if (scrollBox) {
            scrollBox.insertAdjacentElement('afterend', pager);
          }
        }
        const pages = res.paginacao?.total_pages || 1;
        pager.innerHTML = '<button type="button" class="btn-action-secondary" onclick="loadClientes(currentClientPage-1)" ' + (currentClientPage <= 1 ? 'disabled' : '') + '>Anterior</button><span style="font-size:13px;font-weight:600;color:var(--text-muted);">Página ' + currentClientPage + ' de ' + pages + '</span><button type="button" class="btn-action-secondary" onclick="loadClientes(currentClientPage+1)" ' + (currentClientPage >= pages ? 'disabled' : '') + '>Próxima</button>';

        // KPIs
        document.getElementById('kpiTotalClientes').textContent = res.metricas?.total_clientes ?? res.paginacao?.total ?? loadedClientes.length;
        const totalDevedor = res.metricas?.saldo_devedor_total ?? loadedClientes.reduce((acc, c) => acc + (c.saldo_devedor || 0), 0);
        document.getElementById('kpiTotalDevedores').textContent = `R$ ${totalDevedor.toFixed(2).replace('.', ',')}`;

        // Atualiza status de parcelas vencidas em background
        window.api.atualizarParcelasVencidas(token).catch(() => { });

        // Carrega lista de lembretes de vencimento próximo (7 dias) e atrasadas
        loadLembretesVencimento();
      } catch (err) {
        console.error('Erro ao carregar clientes:', err.message);
      }
    }

    function renderClientesTable(clientes) {
      const tbody = document.getElementById('clientesTableBody');
      if (!tbody) return;
      tbody.innerHTML = '';
      if (clientes.length === 0) {
        const emptyMsg = currentClientesFilter !== 'todos'
          ? 'Nenhum cliente encontrado para este filtro.'
          : 'Nenhum cliente cadastrado ainda.';
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 28px;">${emptyMsg}</td></tr>`;
        return;
      }
      clientes.forEach((c, idx) => {
        const saldo = Number(c.saldo_devedor || 0);
        const aRestituir = Number(c.total_a_restituir || 0);
        const initials = (c.nome || 'C').trim().split(/\s+/).slice(0, 2).map(w => w[0].toUpperCase()).join('');
        const avatarClass = idx % 2 === 0 ? 'client-avatar' : 'client-avatar alt';

        const cleanTel = c.telefone ? String(c.telefone).replace(/\D/g, '') : '';
        const telFmt = formatTelefoneDisplay(c.telefone);
        const btnWhats = cleanTel.length >= 10
          ? `<a href="https://wa.me/55${cleanTel}" target="_blank" class="btn-whatsapp-direct" title="Abrir WhatsApp">
               <svg class="ui-icon" style="width: 11px; height: 11px;" viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
               <span>WhatsApp</span>
             </a>`
          : '';

        const cpfFmt = c.cpf ? formatCpfDisplay(c.cpf) : '—';

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>
            <div class="client-identity-cell client-clickable-name" onclick="openClienteDetalhe(${c.id}, '${saldo > 0 ? 'parcelas' : 'historico'}')" title="Abrir ficha e crediário de ${escapeClienteHtml(c.nome)}">
              <div class="${avatarClass}" style="width: 34px; height: 34px; font-size: 12.5px;">${initials}</div>
              <div class="client-name-wrap">
                <strong title="${escapeClienteHtml(c.nome)}">${escapeClienteHtml(c.nome)}</strong>
                ${c.apelido ? `<span class="client-tag-alias" title="@${escapeClienteHtml(c.apelido)}">@${escapeClienteHtml(c.apelido)}</span>` : ''}
              </div>
            </div>
          </td>
          <td class="tabular-font" style="font-size: 12.5px; white-space: nowrap;">${cpfFmt}</td>
          <td style="white-space: nowrap;">
            <div class="tabular-font" style="font-size: 12.5px; font-weight: 600;">${telFmt || '<span style="color: var(--text-light);">—</span>'}</div>
            ${btnWhats}
          </td>
          <td class="tabular-font" style="text-align: center; font-weight: 700;">${c.total_compras || 0}</td>
          <td class="tabular-font" style="text-align: right; white-space: nowrap;">
            <div style="display: inline-flex; flex-direction: column; align-items: flex-end; gap: 4px;">
              <button type="button" class="client-saldo-btn" onclick="openClienteDetalhe(${c.id}, '${saldo > 0 ? 'parcelas' : 'historico'}')" title="${saldo > 0 ? 'Abrir parcelas em aberto' : 'Abrir histórico do cliente'}">
                ${saldo > 0
                ? `<span class="badge-payment" style="color: var(--danger-red); background: var(--danger-red-light); border: 1px solid var(--danger-red-border); font-weight: 700; border-radius: var(--radius-pill); padding: 3px 9px;">${formatBrlClient(saldo)}</span>`
                : `<span class="badge-payment" style="color: var(--action-green); background: var(--action-green-light); border: 1px solid var(--action-green-border); font-weight: 700; border-radius: var(--radius-pill); padding: 3px 9px;">${AppIcons.check} Quite</span>`}
              </button>
              ${aRestituir > 0
              ? `<button type="button" class="client-saldo-btn" onclick="openClienteDetalhe(${c.id}, 'historico')" title="Ver venda estornada com restituição pendente">
                  <span class="refund-status-pill is-pendente">Restituir ${formatBrlClient(aRestituir)}</span>
                </button>`
              : ''}
            </div>
          </td>
          <td style="text-align: right; white-space: nowrap;">
            <div class="crediario-actions-row">
              ${saldo > 0 ? `<button type="button" class="btn-table-action" onclick="openReceberAvulsoModal(${c.id})" style="color: var(--action-green); border-color: rgba(43, 130, 91, 0.28); background: var(--action-green-light); font-weight: 700;" title="Receber valor avulso do crediário">
                <svg class="ui-icon" viewBox="0 0 24 24"><rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg> <span>Receber</span>
              </button>` : ''}
              <button type="button" class="btn-table-action" onclick="openClienteDetalhe(${c.id})" title="Ver histórico, parcelas e estornos">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z"/><path d="M8 7h8M8 11h8M8 15h5"/></svg> <span>Ficha</span>
              </button>
              <button type="button" class="btn-table-action" onclick="openEditClienteModal(${c.id})" title="Editar dados cadastrais">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg> <span>Editar</span>
              </button>
            </div>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }

    // ==========================================
    // LEMBRETES DE VENCIMENTO PRÓXIMO (Até 7 dias)
    // ==========================================
    let loadedLembretes = [];
    let currentLembreteFilter = 'todos';

    function openLembretesModal() {
      const modal = document.getElementById('cardLembretesVencimento');
      if (modal) modal.classList.remove('hidden');
      loadLembretesVencimento();
    }

    function scrollParaLembretes() {
      openLembretesModal();
    }

    async function loadLembretesVencimento(filtro = currentLembreteFilter) {
      currentLembreteFilter = filtro;
      try {
        const token = authToken || localStorage.getItem('pdv_token');
        if (!window.api || typeof window.api.getLembretesVencimento !== 'function') return;
        const res = await window.api.getLembretesVencimento({ dias: 7 }, token);
        if (!res || !res.sucesso) throw new Error(res?.erro || 'Erro ao consultar lembretes');
        loadedLembretes = res.lembretes || [];

        // Atualiza contadores
        const total = loadedLembretes.length;
        const atrasadas = loadedLembretes.filter(l => l.status === 'ATRASADA' || l.dias_para_vencimento < 0);
        const proximos = loadedLembretes.filter(l => l.dias_para_vencimento >= 0 && l.status !== 'ATRASADA');

        const countTodosEl = document.getElementById('countLembretesTodos');
        if (countTodosEl) countTodosEl.textContent = total;
        const countProximosEl = document.getElementById('countLembretesProximos');
        if (countProximosEl) countProximosEl.textContent = proximos.length;
        const countAtrasadasEl = document.getElementById('countLembretesAtrasadas');
        if (countAtrasadasEl) countAtrasadasEl.textContent = atrasadas.length;
        const badgeCountEl = document.getElementById('badgeLembretesCount');
        if (badgeCountEl) badgeCountEl.textContent = total;
        const badgeBtnEl = document.getElementById('badgeLembretesBtnCount');
        if (badgeBtnEl) badgeBtnEl.textContent = total;

        // KPI Card de Vencimento Próximo
        const kpiCountEl = document.getElementById('kpiVencendoProximo');
        if (kpiCountEl) kpiCountEl.textContent = total;
        const totalValorLembretes = loadedLembretes.reduce((acc, l) => acc + (l.valor || 0), 0);
        const kpiValorEl = document.getElementById('kpiVencendoProximoValor');
        if (kpiValorEl) kpiValorEl.textContent = `R$ ${totalValorLembretes.toFixed(2).replace('.', ',')} a receber`;

        filtrarLembretesVencimento(currentLembreteFilter, false);
      } catch (err) {
        console.error('Erro ao carregar lembretes de vencimento:', err.message);
      }
    }

    function filtrarLembretesVencimento(filtro, updateLoaded = true) {
      currentLembreteFilter = filtro;
      document.getElementById('btnFilterLembreteTodos')?.classList.toggle('active', filtro === 'todos');
      document.getElementById('btnFilterLembreteProximos')?.classList.toggle('active', filtro === 'proximos');
      document.getElementById('btnFilterLembreteAtrasadas')?.classList.toggle('active', filtro === 'atrasadas');

      let lista = loadedLembretes;
      if (filtro === 'atrasadas') {
        lista = loadedLembretes.filter(l => l.status === 'ATRASADA' || l.dias_para_vencimento < 0);
      } else if (filtro === 'proximos') {
        lista = loadedLembretes.filter(l => l.dias_para_vencimento >= 0 && l.status !== 'ATRASADA');
      }
      renderLembretesTable(lista);
    }

    function renderLembretesTable(lembretes) {
      const tbody = document.getElementById('lembretesTableBody');
      if (!tbody) return;
      tbody.innerHTML = '';

      if (!lembretes || lembretes.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="6" style="text-align: center; color: var(--action-green); padding: 28px; background: var(--action-green-light); border-radius: 8px;">
              <div style="font-size: 24px; margin-bottom: 6px; color: var(--action-green);"><svg class="ui-icon" viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></div>
              <strong>Nenhuma parcela vencendo nos próximos 7 dias ou em atraso!</strong>
              <div style="font-size: 12px; color: var(--text-muted); margin-top: 4px;">Todas as parcelas do crediário estão em dia ou com vencimentos mais distantes.</div>
            </td>
          </tr>
        `;
        return;
      }

      lembretes.forEach((l, idx) => {
        const parcelasGrupo = Array.isArray(l.parcelas) && l.parcelas.length > 0
          ? l.parcelas
          : [{
              id: l.parcela_id,
              parcela_id: l.parcela_id,
              venda_id: l.venda_id,
              numero_parcela: l.numero_parcela,
              total_parcelas: l.total_parcelas,
              valor: l.valor,
              valor_original: l.valor_original ?? l.valor,
              valor_pago: l.valor_pago ?? 0,
              valor_restante: l.valor_restante ?? l.valor,
              status: l.status,
              venda_total: l.venda_total
            }];
        const qtdParcelas = parcelasGrupo.length;
        const agrupada = qtdParcelas > 1;
        const parcelaIds = Array.isArray(l.parcela_ids) && l.parcela_ids.length > 0
          ? l.parcela_ids
          : parcelasGrupo.map(p => p.parcela_id ?? p.id).filter(Boolean);
        const vendaIds = Array.isArray(l.venda_ids) && l.venda_ids.length > 0
          ? l.venda_ids
          : [...new Set(parcelasGrupo.map(p => p.venda_id).filter(Boolean))];
        const detailKey = `lembrete:${l.grupo_key || `${l.cliente_id}:${l.data_vencimento}:${idx}`}`;

        const tr = document.createElement('tr');
        tr.dataset.groupRowKey = detailKey;
        const dias = l.dias_para_vencimento;
        const atrasada = l.status === 'ATRASADA' || dias < 0;
        const valorRestante = Number(l.valor_restante ?? l.valor ?? 0);
        const valorOriginal = Number(l.valor_original ?? valorRestante);
        const valorPago = Number(l.valor_pago ?? 0);
        const parcialmentePaga = Boolean(l.parcialmente_paga) || (valorPago > 0 && valorRestante > 0 && valorRestante < valorOriginal);

        let badgePrazo = '';
        if (atrasada) {
          const diasAtraso = Math.max(1, Math.abs(dias));
          badgePrazo = `<span style="background: var(--danger-red-light); color: var(--danger-red); border: 1px solid rgba(199, 84, 96, 0.2); font-weight: 700; font-size: 11.5px; padding: 3px 8px; border-radius: 6px; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px;">
            <svg class="ui-icon" viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg> <span>Atrasada há ${diasAtraso} d</span>
          </span>`;
        } else if (dias === 0) {
          badgePrazo = `<span style="background: var(--accent-yellow-light); color: var(--accent-yellow); border: 1px solid rgba(179, 116, 34, 0.2); font-weight: 800; font-size: 11.5px; padding: 3px 8px; border-radius: 6px; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px;">
            <svg class="ui-icon" viewBox="0 0 24 24"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 3z"/></svg> <span>Vence HOJE!</span>
          </span>`;
        } else if (dias === 1) {
          badgePrazo = `<span style="background: var(--accent-yellow-light); color: var(--accent-yellow); border: 1px solid rgba(179, 116, 34, 0.2); font-weight: 700; font-size: 11.5px; padding: 3px 8px; border-radius: 6px; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px;">
            <svg class="ui-icon" viewBox="0 0 24 24"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg> <span>Vence Amanhã</span>
          </span>`;
        } else {
          badgePrazo = `<span style="background: var(--primary-rose-light); color: var(--primary-rose-text); border: 1px solid rgba(158, 82, 70, 0.25); font-weight: 600; font-size: 11.5px; padding: 3px 8px; border-radius: 6px; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px;">
            <svg class="ui-icon" viewBox="0 0 24 24"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg> <span>Vence em ${dias} dias</span>
          </span>`;
        }

        // Data vencimento formatada
        const dtFormatada = formatDateBrClient(l.data_vencimento);

        // Telefone e WhatsApp
        const telFormatado = formatTelefoneDisplay(l.cliente_telefone);
        const cleanTel = l.cliente_telefone ? String(l.cliente_telefone).replace(/\D/g, '') : '';
        const vendasResumo = vendaIds.map(v => `#${v}`).join(', ');
        const parcelaStr = agrupada
          ? `${qtdParcelas} parcelas • Vendas ${vendasResumo}`
          : `${l.numero_parcela}/${l.total_parcelas}`;

        const btnWhats = cleanTel.length >= 10
          ? `<button type="button" class="btn-table-action" data-reminder="${escapeClienteHtml(JSON.stringify({tel:cleanTel,nome:l.cliente_nome,valor:valorRestante,dataVenc:dtFormatada,parcelaStr,atrasada,quantidadeParcelas:qtdParcelas}))}" style="background: var(--action-green-light); color: var(--action-green); border-color: rgba(43, 130, 91, 0.25); padding: 2px 7px; font-size: 10.5px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; margin-top: 3px;" title="Enviar mensagem de cobrança no WhatsApp">
               <svg class="ui-icon" viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg> <span>WhatsApp</span>
             </button>`
          : '';

        const parcelaColHtml = agrupada
          ? `
            <div style="display: flex; align-items: center; gap: 5px; flex-wrap: wrap;">
              <strong style="font-size: 12.5px; color: var(--text-main);">${qtdParcelas} parcelas</strong>
              <span class="parcela-group-badge">${qtdParcelas}x</span>
            </div>
            <div style="font-size: 11px; color: var(--text-muted); font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums;">Vendas ${vendasResumo}</div>
            <button type="button" class="parcela-group-toggle-btn" data-toggle-group="${escapeClienteHtml(detailKey)}" aria-expanded="false" onclick="toggleParcelaGroupDetail(${escapeClienteHtml(JSON.stringify(detailKey))}, this)">
              <svg class="ui-icon chevron-icon" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
              <span>Ver parcelas (${qtdParcelas})</span>
            </button>
          `
          : `
            <strong style="font-size: 12.5px; color: var(--text-main);">Parcela ${parcelaStr}</strong>
            <div style="font-size: 11px; color: var(--text-muted); font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; white-space: nowrap;">Venda #${l.venda_id} (${l.venda_total ? formatBrlClient(l.venda_total) : '—'})</div>
          `;

        const darBaixaAction = agrupada
          ? `confirmarPagarGrupoParcelas(${JSON.stringify(parcelaIds)}, ${valorRestante}, ${escapeClienteHtml(JSON.stringify(dtFormatada))})`
          : `confirmarPagarParcela(${l.parcela_id})`;

        tr.innerHTML = `
          <td>
            <div style="display: flex; align-items: center; gap: 8px; cursor: pointer;" onclick="openClienteDetalhe(${l.cliente_id}, 'parcelas')" title="Abrir crediário de ${escapeClienteHtml(l.cliente_nome)}">
              <div style="width: 30px; height: 30px; border-radius: 6px; background: var(--primary-rose-light); color: var(--primary-rose-text); display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 700; flex-shrink: 0;">${AppIcons.user}</div>
              <div style="min-width: 0; flex: 1;">
                <strong style="color: var(--text-main); font-size: 13px; max-width: 190px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block;" title="${escapeClienteHtml(l.cliente_nome)}">${escapeClienteHtml(l.cliente_nome)}</strong>
                ${l.cliente_apelido ? `<span style="font-size: 10.5px; color: var(--text-muted); font-weight: 600;">@${escapeClienteHtml(l.cliente_apelido)}</span>` : ''}
                <div style="font-size: 10.5px; color: var(--text-muted); font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; white-space: nowrap;">
                  ${l.cliente_cpf ? `${formatCpfDisplay(l.cliente_cpf)}` : `Cliente #${l.cliente_id}`}
                </div>
              </div>
            </div>
          </td>
          <td style="white-space: nowrap;">
            <div style="font-size: 12px; font-weight: 600; color: var(--text-main); font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums;">${telFormatado || '<span style="color: var(--text-light);">—</span>'}</div>
            ${btnWhats}
          </td>
          <td>${parcelaColHtml}</td>
          <td style="white-space: nowrap;">
            <div class="tabular-font" style="font-size: 12.5px; font-weight: 700; color: ${atrasada ? 'var(--danger-red)' : 'var(--text-main)'}; margin-bottom: 4px;">
              ${dtFormatada}
            </div>
            <div style="display: flex; flex-direction: column; gap: 3px; align-items: flex-start;">
              ${badgePrazo}
              ${parcialmentePaga ? `<span class="parcela-parcial-badge">Abatido ${formatBrlClient(valorPago)}</span>` : ''}
            </div>
          </td>
          <td style="text-align: right; white-space: nowrap; font-size: 13.5px; font-weight: 800; color: ${atrasada ? 'var(--danger-red)' : 'var(--text-main)'}; font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums;">
            <div>${formatBrlClient(valorRestante)}</div>
            ${parcialmentePaga ? `<div style="font-size: 10.5px; font-weight: 600; color: var(--text-muted);">de ${formatBrlClient(valorOriginal)}</div>` : ''}
          </td>
          <td style="text-align: right; white-space: nowrap;">
            <div class="crediario-actions-row">
              <button type="button" class="btn-table-action" onclick="${darBaixaAction}" style="color: var(--action-green); border-color: rgba(43, 130, 91, 0.25); background: var(--action-green-light); font-weight: 700;" title="${agrupada ? `Dar baixa nas ${qtdParcelas} parcelas deste vencimento` : 'Confirmar recebimento e dar baixa'}">
                <svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> <span>Baixar</span>
              </button>
              <button type="button" class="btn-table-action" onclick="openReceberAvulsoModal(${l.cliente_id}, { dataVencimentoInicial: '${escapeClienteHtml(l.data_vencimento)}' })" style="color: var(--primary-rose-text); border-color: rgba(158, 82, 70, 0.25); background: var(--primary-rose-light); font-weight: 700;" title="Receber valor avulso / parcial do crediário">
                <svg class="ui-icon" viewBox="0 0 24 24"><rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg> <span>Avulso</span>
              </button>
              <button type="button" class="btn-table-action" onclick="openClienteDetalhe(${l.cliente_id}, 'parcelas')" style="color: var(--text-main);" title="Abrir ficha do cliente">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z"/><path d="M8 7h8M8 11h8M8 15h5"/></svg> <span>Ficha</span>
              </button>
            </div>
          </td>
        `;
        tbody.appendChild(tr);

        if (agrupada) {
          const detailTr = document.createElement('tr');
          detailTr.className = 'parcela-group-detail-row hidden';
          detailTr.dataset.detailFor = detailKey;
          detailTr.innerHTML = `<td colspan="6">${buildParcelasBreakdownHtml(parcelasGrupo, { allowIndividualPay: true })}</td>`;
          tbody.appendChild(detailTr);
        }
      });
    }

    function enviarLembreteWhatsApp(tel, nome, valor, dataVenc, parcelaStr, atrasada = false) {
      let texto;
      let clean = String(tel).replace(/\D/g, '');
      if (clean.length === 10 || clean.length === 11) {
        clean = '55' + clean;
      }
      const valorFmt = `R$ ${parseFloat(valor).toFixed(2).replace('.', ',')}`;
      const storeNomeMsg = getStoreNameForWhatsApp();
      const isMultiple = typeof parcelaStr === 'string' && parcelaStr.includes('parcelas');
      if (atrasada) {
        texto = isMultiple
          ? `Olá ${nome}! Tudo bem? Constatamos aqui na ${storeNomeMsg} que suas parcelas (${parcelaStr}) no valor total de ${valorFmt} venceram em ${dataVenc} e seguem em aberto. Caso precise de uma chave PIX ou suporte para regularização, por favor nos avise! Agradecemos desde já.`
          : `Olá ${nome}! Tudo bem? Constatamos aqui na ${storeNomeMsg} que a sua parcela (${parcelaStr}) no valor de ${valorFmt} venceu em ${dataVenc} e segue em aberto. Caso precise de uma chave PIX ou suporte para regularização, por favor nos avise! Agradecemos desde já.`;
      } else {
        texto = isMultiple
          ? `Olá ${nome}! Tudo bem? Passando para lembrar que suas parcelas (${parcelaStr}) da ${storeNomeMsg} no valor total de ${valorFmt} têm vencimento em ${dataVenc}. Caso queira efetuar o pagamento via PIX ou tirar dúvidas, estamos à disposição!`
          : `Olá ${nome}! Tudo bem? Passando para lembrar que a sua parcela (${parcelaStr}) da ${storeNomeMsg} no valor de ${valorFmt} tem vencimento em ${dataVenc}. Caso queira efetuar o pagamento via PIX ou tirar dúvidas, estamos à disposição!`;
      }
      const url = `https://wa.me/${clean}?text=${encodeURIComponent(texto)}`;
      window.open(url, '_blank');
    }

    function openNewClienteModal() {
      hideAlert('newClienteAlert');
      document.getElementById('editClienteId').value = '';
      document.getElementById('newClienteForm').reset();
      document.querySelector('#newClienteModal .modal-title').textContent = 'Cadastrar Novo Cliente';
      document.getElementById('btnSalvarClienteText').textContent = 'Salvar Cliente';
      document.getElementById('newClienteModal').classList.remove('hidden');
    }

    async function openEditClienteModal(id) {
      hideAlert('newClienteAlert');
      try {
        const token = localStorage.getItem('pdv_token');
        const res = await window.api.getClienteById(id, token);
        if (!res.sucesso) throw new Error(res.erro);
        const c = res.cliente;
        document.getElementById('editClienteId').value = c.id;
        document.getElementById('clienteNome').value = c.nome || '';
        document.getElementById('clienteApelido').value = c.apelido || '';
        document.getElementById('clienteCpf').value = c.cpf || '';
        document.getElementById('clienteTelefone').value = c.telefone || '';
        document.getElementById('clienteEndereco').value = c.endereco || '';
        document.querySelector('#newClienteModal .modal-title').textContent = 'Editar Cliente';
        document.getElementById('btnSalvarClienteText').textContent = 'Atualizar Cliente';
        document.getElementById('newClienteModal').classList.remove('hidden');
      } catch (err) {
        showAlert('dashAlert', 'Erro ao carregar cliente: ' + err.message);
      }
    }

    document.getElementById('newClienteForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert('newClienteAlert');
      const id = document.getElementById('editClienteId').value;
      const dados = {
        nome: document.getElementById('clienteNome').value.trim(),
        apelido: document.getElementById('clienteApelido').value.trim() || null,
        cpf: document.getElementById('clienteCpf').value.trim() || null,
        telefone: document.getElementById('clienteTelefone').value.trim() || null,
        endereco: document.getElementById('clienteEndereco').value.trim() || null
      };
      try {
        const token = localStorage.getItem('pdv_token');
        let res;
        if (id) {
          res = await window.api.updateCliente({ id: parseInt(id), dados }, token);
        } else {
          res = await window.api.createCliente(dados, token);
        }
        if (!res.sucesso) throw new Error(res.erro);
        closeModal('newClienteModal');
        showAlert('dashAlert', `Cliente "${dados.nome}" ${id ? 'atualizado' : 'cadastrado'} com sucesso!`, true);
        loadClientes();
      } catch (err) {
        showAlert('newClienteAlert', err.message);
      }
    });

    async function refreshClienteDetalheHeader(id = clienteAtualId) {
      if (!id) return null;
      const token = authToken || localStorage.getItem('pdv_token');
      const res = await window.api.getClienteById(id, token);
      if (!res.sucesso) throw new Error(res.erro);
      const c = res.cliente;
      const metaParts = [];
      if (c.apelido) metaParts.push(`<span>@${escapeClienteHtml(c.apelido)}</span>`);
      if (c.cpf) metaParts.push(`<span class="tabular-font">CPF: ${escapeClienteHtml(formatCpfDisplay(c.cpf))}</span>`);
      if (c.telefone) metaParts.push(`<span class="tabular-font">Tel: ${escapeClienteHtml(formatTelefoneDisplay(c.telefone))}</span>`);
      const saldoBadge = Number(c.saldo_devedor || 0) > 0
        ? `<span class="cliente-header-badge is-debt tabular-font">Saldo Devedor: ${formatBrlClient(c.saldo_devedor)}</span>`
        : `<span class="cliente-header-badge is-ok">Situação: Em dia</span>`;
      const restBadge = Number(c.total_a_restituir || 0) > 0
        ? `<span class="cliente-header-badge is-restituir tabular-font">A restituir: ${formatBrlClient(c.total_a_restituir)}</span>`
        : '';
      document.getElementById('clienteDetalheTitulo').textContent = `Cliente: ${c.nome}`;
      document.getElementById('clienteDetalheSubtitle').innerHTML = `${metaParts.join(' <span>•</span> ')} ${saldoBadge} ${restBadge}`;
      return c;
    }

    async function openClienteDetalhe(id, initialTab = 'historico') {
      clienteAtualId = id;
      try {
        await refreshClienteDetalheHeader(id);
        document.getElementById('clienteRecebimentosPanel')?.classList.add('hidden');
        document.getElementById('clienteDetalhePanel').classList.remove('hidden');
        await showClienteSubTab(initialTab);
        if (initialTab === 'historico') {
          loadParcelasCliente().catch(() => { });
        }
      } catch (err) {
        showAlert('dashAlert', 'Erro ao carregar dados do cliente: ' + err.message);
      }
    }

    function closeClienteDetalhe() {
      document.getElementById('clienteDetalhePanel').classList.add('hidden');
      clienteAtualId = null;
    }

    async function showClienteSubTab(tab) {
      document.getElementById('subTabHistorico').classList.add('hidden');
      document.getElementById('subTabParcelas').classList.add('hidden');
      document.getElementById('tabHistoricoBtn').classList.remove('active');
      document.getElementById('tabParcelasBtn').classList.remove('active');

      if (tab === 'historico') {
        document.getElementById('subTabHistorico').classList.remove('hidden');
        document.getElementById('tabHistoricoBtn').classList.add('active');
        await loadHistoricoCliente();
      } else {
        document.getElementById('subTabParcelas').classList.remove('hidden');
        document.getElementById('tabParcelasBtn').classList.add('active');
        await loadParcelasCliente();
      }
    }

    async function loadHistoricoCliente() {
      if (!clienteAtualId) return;
      try {
        const token = localStorage.getItem('pdv_token');
        const res = await window.api.getHistoricoCliente({ id: clienteAtualId, params: {} }, token);
        const tbody = document.getElementById('historicoClienteBody');
        if (!res.sucesso || !res.vendas?.length) {
          tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--text-muted); padding: 18px;">Nenhuma compra registrada.</td></tr>';
          return;
        }
        tbody.innerHTML = '';
        res.vendas.forEach(v => {
          const tr = document.createElement('tr');
          const dtFmt = parseSqliteDate(v.criado_em).toLocaleDateString('pt-BR');
          const isConcluida = v.status === 'CONCLUIDA';
          const isEstornada = v.status === 'ESTORNADA';
          const isAdmin = currentUser?.cargo === 'ADMIN';
          const saldoAberto = Number(v.saldo_aberto || 0);
          const statusLabel = v.status === 'CONCLUIDA' ? 'CONCLUÍDA' : v.status;
          const formaLabel = formatVendaFormaPagamentoClient(v.forma_pagamento, v.parcelas);
          const restStatusBadge = isEstornada && typeof renderRestituicaoStatusBadge === 'function'
            ? `<div style="margin-top: 4px;">${renderRestituicaoStatusBadge(v.status_restituicao, {
                valorARestituir: v.valor_a_restituir,
                valorRestituido: v.valor_restituido,
                valorDividaCancelada: v.valor_divida_cancelada
              })}</div>`
            : '';
          const canConfirmRest = isEstornada && isAdmin && (v.status_restituicao === 'PENDENTE' || v.status_restituicao === 'PARCIAL') && Number(v.saldo_a_restituir || 0) > 0;

          tr.innerHTML = `
            <td class="tabular-font" style="font-weight: 700; white-space: nowrap;">#${v.id}</td>
            <td class="tabular-font" style="white-space: nowrap;">${dtFmt}</td>
            <td style="white-space: nowrap;"><span class="badge-category">${escapeClienteHtml(formaLabel)}</span></td>
            <td class="tabular-font" style="text-align: right; white-space: nowrap;">
              <div style="font-weight: 800; color: ${isEstornada ? 'var(--danger-red)' : 'var(--action-green)'}; ${isEstornada ? 'text-decoration: line-through;' : ''}">${formatBrlClient(v.total_liquido)}</div>
              ${Number(v.total_desconto || 0) > 0 ? `<div style="font-size: 10.5px; color: var(--accent-yellow);">Desc. -${formatBrlClient(v.total_desconto)}</div>` : ''}
              ${isConcluida && saldoAberto > 0 ? `<div style="font-size: 10.5px; color: var(--text-muted);">Em aberto: ${formatBrlClient(saldoAberto)}</div>` : ''}
            </td>
            <td style="text-align: center; white-space: nowrap;">
              <span class="badge-status-${v.status.toLowerCase()}">${statusLabel}</span>
              ${restStatusBadge}
            </td>
            <td style="text-align: right; white-space: nowrap;">
              <div class="crediario-actions-row">
                ${isConcluida && isAdmin ? `<button type="button" class="btn-table-action" data-credit-order="${v.id}" title="Editar itens ou parcelas do pedido">${AppIcons.edit} <span>Editar</span></button>` : ''}
                ${isConcluida && isAdmin ? `<button type="button" class="btn-table-action" data-credit-refund="${v.id}" onclick="openRefundModal(${v.id}, ${v.total_liquido}, '${v.forma_pagamento}', { origem: 'CREDIARIO_CLIENTE' })" style="color: var(--danger-red); border-color: #fecaca; background: #fff; font-weight: 700;" title="Estornar venda no crediário e sincronizar com o Histórico de Vendas">
                  <svg class="ui-icon" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg> <span>Estornar</span>
                </button>` : ''}
                ${canConfirmRest ? `<button type="button" class="btn-table-action" data-credit-restituir="${v.id}" onclick="openConfirmRestituicaoModal(${v.id})" style="color: var(--action-green); border-color: var(--action-green-border); background: var(--action-green-light); font-weight: 700;" title="Confirmar restituição financeira ao cliente">
                  <svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> <span>Restituir</span>
                </button>` : ''}
                <button type="button" class="btn-table-action" onclick="openSaleDetails(${v.id})" title="Ver itens comprados, valores e comprovante da venda">
                  <svg class="ui-icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg> <span>Detalhes</span>
                </button>
              </div>
            </td>
          `;
          tbody.appendChild(tr);
        });
      } catch (err) {
        console.error('Erro ao carregar histórico:', err.message);
      }
    }

    function groupParcelasFallback(parcelas) {
      const map = new Map();
      (parcelas || []).forEach(p => {
        const isOpen = p.status === 'PENDENTE' || p.status === 'ATRASADA';
        const bucket = isOpen ? 'ABERTA' : p.status;
        const key = `${p.cliente_id ?? ''}:${p.data_vencimento}:${bucket}`;
        if (!map.has(key)) {
          map.set(key, {
            grupo_key: key,
            bucket,
            data_vencimento: p.data_vencimento,
            parcelas: []
          });
        }
        map.get(key).parcelas.push(p);
      });
      const order = { ABERTA: 0, PAGA: 1, CANCELADA: 2 };
      return Array.from(map.values()).map(g => {
        const items = g.parcelas;
        const sumOrig = items.reduce((s, i) => s + Math.round(Number(i.valor_original ?? i.valor ?? 0) * 100), 0) / 100;
        const sumPago = items.reduce((s, i) => s + Math.round(Number(i.valor_pago ?? 0) * 100), 0) / 100;
        const sumRest = items.reduce((s, i) => s + Math.round(Number(i.valor_restante ?? (g.bucket === 'ABERTA' ? i.valor : 0)) * 100), 0) / 100;
        const status = g.bucket === 'ABERTA' ? (items.some(i => i.status === 'ATRASADA') ? 'ATRASADA' : 'PENDENTE') : g.bucket;
        return {
          grupo_key: g.grupo_key,
          bucket: g.bucket,
          data_vencimento: g.data_vencimento,
          status,
          agrupada: items.length > 1,
          quantidade_parcelas: items.length,
          parcela_ids: items.map(i => i.id),
          venda_ids: [...new Set(items.map(i => i.venda_id))],
          valor_original: sumOrig,
          valor_pago: sumPago,
          valor_restante: sumRest,
          valor: g.bucket === 'ABERTA' ? sumRest : sumOrig,
          parcialmente_paga: g.bucket === 'ABERTA' && sumPago > 0 && sumRest > 0,
          parcelas: items
        };
      }).sort((a, b) => {
        const bo = (order[a.bucket] ?? 9) - (order[b.bucket] ?? 9);
        if (bo !== 0) return bo;
        return a.bucket === 'ABERTA'
          ? String(a.data_vencimento).localeCompare(String(b.data_vencimento))
          : String(b.data_vencimento).localeCompare(String(a.data_vencimento));
      });
    }

    function toggleHistoricoRecebimentosCliente(forceState = null) {
      const panel = document.getElementById('clienteRecebimentosPanel');
      if (!panel) return;
      if (forceState === true) panel.classList.remove('hidden');
      else if (forceState === false) panel.classList.add('hidden');
      else panel.classList.toggle('hidden');
    }
    window.toggleHistoricoRecebimentosCliente = toggleHistoricoRecebimentosCliente;

    function renderHistoricoRecebimentosCliente(recebimentos = []) {
      const countEl = document.getElementById('countRecebimentosCliente');
      if (countEl) countEl.textContent = String(recebimentos.length);
      const listEl = document.getElementById('clienteRecebimentosList');
      if (!listEl) return;
      if (!recebimentos.length) {
        listEl.innerHTML = '<div style="font-size: 12px; color: var(--text-muted); text-align: center; padding: 10px;">Nenhum recebimento registrado ainda.</div>';
        return;
      }
      listEl.innerHTML = recebimentos.map(rec => {
        const dt = rec.criado_em ? parseSqliteDate(rec.criado_em).toLocaleString('pt-BR') : '—';
        const forma = formatFormaPagamentoClient(rec.forma_pagamento);
        const alocacoesHtml = (rec.alocacoes || []).map(a => {
          const venc = formatDateBrClient(a.data_vencimento);
          const acao = a.quitou ? 'Quitada' : `Abatida (restou ${formatBrlClient(a.saldo_parcela_depois)})`;
          const estornadaTag = a.venda_status === 'ESTORNADA'
            ? ' <span style="color: var(--danger-red); font-weight: 700;">(Venda estornada)</span>'
            : '';
          return `<span style="display:inline-block; margin-right: 8px; font-size: 11px; color: var(--text-muted);">• Venda #${a.venda_id} (${a.numero_parcela}/${a.total_parcelas}, venc. ${venc}): <strong style="color: var(--action-green);">${formatBrlClient(a.valor_aplicado)}</strong> — ${acao}${estornadaTag}</span>`;
        }).join('');
        return `
          <div class="recebimento-history-item">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
              <div>
                <strong class="tabular-font" style="color: var(--action-green); font-size: 13px;">${formatBrlClient(rec.valor_total)}</strong>
                ${forma ? `<span class="badge-category" style="margin-left: 6px; font-size: 10.5px;">${escapeClienteHtml(forma)}</span>` : ''}
                ${rec.observacao ? `<span style="margin-left: 6px; color: var(--text-main); font-weight: 600;">${escapeClienteHtml(rec.observacao)}</span>` : ''}
              </div>
              <span class="tabular-font" style="font-size: 11px; color: var(--text-muted);">${dt} • ${escapeClienteHtml(rec.operador_nome || 'Operador')}</span>
            </div>
            ${alocacoesHtml ? `<div style="margin-top: 4px; display: flex; flex-wrap: wrap; gap: 2px;">${alocacoesHtml}</div>` : ''}
          </div>
        `;
      }).join('');
    }

    async function loadParcelasCliente() {
      if (!clienteAtualId) return;
      try {
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.getParcelasCliente({ id: clienteAtualId, status: null }, token);
        const tbody = document.getElementById('parcelasClienteBody');
        const grupos = Array.isArray(res?.parcelas_agrupadas)
          ? res.parcelas_agrupadas
          : groupParcelasFallback(res?.parcelas || []);
        const recebimentos = res?.recebimentos || [];

        renderHistoricoRecebimentosCliente(recebimentos);

        const openGroups = grupos.filter(g => g.bucket === 'ABERTA');
        const totalOpenCents = openGroups.reduce((acc, g) => acc + Math.round(Number(g.valor_restante ?? g.valor ?? 0) * 100), 0);
        const totalOpenParcelas = openGroups.reduce((acc, g) => acc + (g.quantidade_parcelas || 1), 0);

        const saldoEl = document.getElementById('parcelasResumoSaldo');
        if (saldoEl) {
          saldoEl.textContent = formatBrlClient(totalOpenCents / 100);
          saldoEl.style.color = totalOpenCents > 0 ? 'var(--danger-red)' : 'var(--action-green)';
        }
        const qtdEl = document.getElementById('parcelasResumoQtd');
        if (qtdEl) {
          if (openGroups.length === 0) {
            qtdEl.textContent = 'Nenhuma pendência em aberto';
          } else if (totalOpenParcelas > openGroups.length) {
            qtdEl.textContent = `${openGroups.length} vencimento${openGroups.length > 1 ? 's' : ''} (${totalOpenParcelas} parcelas em aberto)`;
          } else {
            qtdEl.textContent = `${openGroups.length} parcela${openGroups.length > 1 ? 's' : ''} em aberto`;
          }
        }
        const tabBadge = document.getElementById('tabParcelasCountBadge');
        if (tabBadge) {
          tabBadge.textContent = String(totalOpenParcelas);
          tabBadge.classList.toggle('hidden', totalOpenParcelas <= 0);
        }

        const btnAvulso = document.getElementById('btnOpenReceberAvulso');
        if (btnAvulso) {
          btnAvulso.disabled = totalOpenCents <= 0;
          btnAvulso.style.opacity = totalOpenCents <= 0 ? '0.5' : '1';
        }

        if (!res.sucesso || !grupos.length) {
          tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color: var(--text-muted); padding: 18px;">Nenhuma parcela registrada para este cliente.</td></tr>';
          return;
        }
        tbody.innerHTML = '';

        grupos.forEach((g, idx) => {
          const vencimento = formatDateBrClient(g.data_vencimento);
          const atrasada = g.status === 'ATRASADA';
          const cancelada = g.status === 'CANCELADA';
          const paga = g.status === 'PAGA';
          const aberta = !paga && !cancelada;
          const agrupada = g.quantidade_parcelas > 1;
          const detailKey = `cliente:${g.grupo_key || `${g.data_vencimento}:${g.status}:${idx}`}`;
          const valorExibido = aberta ? Number(g.valor_restante ?? g.valor ?? 0) : Number(g.valor_original ?? g.valor ?? 0);
          const valorOrig = Number(g.valor_original ?? valorExibido);
          const valorPago = Number(g.valor_pago ?? 0);
          const parcial = aberta && Boolean(g.parcialmente_paga);

          let statusBadge = '';
          if (cancelada) {
            statusBadge = '<span class="badge-payment">Cancelada</span>';
          } else if (paga) {
            statusBadge = `<span class="badge-payment" style="color: var(--action-green); background: var(--action-green-light); border: 1px solid var(--action-green-border); font-weight: 700; border-radius: var(--radius-pill); padding: 3px 8px;">${AppIcons.check} Paga</span>`;
          } else if (atrasada) {
            statusBadge = `<span class="badge-payment" style="color: var(--danger-red); background: var(--danger-red-light); border: 1px solid var(--danger-red-border); font-weight: 700; border-radius: var(--radius-pill); padding: 3px 8px;">Atrasada</span>`;
          } else {
            statusBadge = `<span class="badge-payment" style="color: var(--accent-yellow); background: var(--accent-yellow-light); border: 1px solid var(--accent-yellow-border); font-weight: 700; border-radius: var(--radius-pill); padding: 3px 8px;">Pendente</span>`;
          }

          const vendasResumo = (g.venda_ids || []).map(v => `#${v}`).join(', ');
          const singleParcela = g.parcelas[0];

          const origemHtml = agrupada
            ? `
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <strong style="color: var(--text-main);">${g.quantidade_parcelas} parcelas agrupadas</strong>
                <span class="parcela-group-badge">Mesmo vencimento</span>
              </div>
              <div class="tabular-font" style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">Vendas ${vendasResumo}</div>
              <button type="button" class="parcela-group-toggle-btn" data-toggle-group="${escapeClienteHtml(detailKey)}" aria-expanded="false" onclick="toggleParcelaGroupDetail(${escapeClienteHtml(JSON.stringify(detailKey))}, this)">
                <svg class="ui-icon chevron-icon" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
                <span>Ver parcelas (${g.quantidade_parcelas})</span>
              </button>
            `
            : `
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <button type="button" class="btn-table-action" onclick="openSaleDetails(${singleParcela.venda_id})" style="padding: 2px 7px; font-size: 12px; font-weight: 700;" title="Ver detalhes da Venda #${singleParcela.venda_id}">
                  Venda #${singleParcela.venda_id}
                </button>
                <span class="tabular-font" style="font-size: 12.5px; font-weight: 600; color: var(--text-main);">Parcela ${singleParcela.numero_parcela}/${singleParcela.total_parcelas}</span>
                <span class="tabular-font" style="font-size: 11px; color: var(--text-muted);">#${singleParcela.id}</span>
              </div>
            `;

          const acoesHtml = aberta
            ? (agrupada
                ? `<div class="crediario-actions-row">
                    <button type="button" class="btn-table-action" onclick="confirmarPagarGrupoParcelas(${JSON.stringify(g.parcela_ids)}, ${valorExibido}, ${escapeClienteHtml(JSON.stringify(vencimento))})" style="color: var(--action-green); border-color: rgba(43, 130, 91, 0.25); background: var(--action-green-light); font-weight: 700;" title="Dar baixa em todas as ${g.quantidade_parcelas} parcelas deste vencimento">
                      <svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> <span>Dar Baixa (${g.quantidade_parcelas})</span>
                    </button>
                  </div>`
                : `<div class="crediario-actions-row">
                    <button type="button" class="btn-table-action" onclick="confirmarPagarParcela(${singleParcela.id})" style="color: var(--action-green); border-color: rgba(43, 130, 91, 0.25); background: var(--action-green-light); font-weight: 700;" title="Confirmar recebimento e dar baixa">
                      <svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> <span>Dar Baixa</span>
                    </button>
                    ${currentUser?.cargo === 'ADMIN'
                      ? `<button type="button" class="btn-table-action" onclick="openRefundModal(${singleParcela.venda_id}, ${Number(singleParcela.venda_total || valorOrig)}, 'CREDITO_LOJA', { origem: 'CREDIARIO_CLIENTE' })" style="color: var(--danger-red); border-color: #fecaca; background: #fff; font-weight: 700;" title="Estornar a Venda #${singleParcela.venda_id} e cancelar suas parcelas em aberto">
                          <svg class="ui-icon" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg> <span>Estornar</span>
                        </button>`
                      : ''}
                  </div>`)
            : `<span style="color: var(--text-light); font-size: 12px; font-weight: 600;">${cancelada ? 'Cancelada' : 'Baixada'}</span>`;

          const tr = document.createElement('tr');
          tr.dataset.groupRowKey = detailKey;
          tr.innerHTML = `
            <td class="tabular-font" style="color: ${atrasada ? 'var(--danger-red)' : 'var(--text-main)'}; font-weight: ${atrasada ? '800' : '700'}; white-space: nowrap;">${vencimento}</td>
            <td>${origemHtml}</td>
            <td class="tabular-font" style="text-align: right; font-weight: 800; color: ${atrasada ? 'var(--danger-red)' : 'var(--text-main)'}; white-space: nowrap;">
              <div>${formatBrlClient(valorExibido)}</div>
              ${parcial ? `<div style="font-size: 11px; font-weight: 600; color: var(--text-muted);">de ${formatBrlClient(valorOrig)} (-${formatBrlClient(valorPago)})</div>` : ''}
            </td>
            <td style="text-align: center;">
              <div style="display: inline-flex; flex-direction: column; align-items: center; gap: 3px;">
                ${statusBadge}
                ${parcial ? `<span class="parcela-parcial-badge">Abatido parcialmente</span>` : ''}
              </div>
            </td>
            <td style="text-align: right; white-space: nowrap;">${acoesHtml}</td>
          `;
          tbody.appendChild(tr);

          if (agrupada) {
            const detailTr = document.createElement('tr');
            detailTr.className = 'parcela-group-detail-row hidden';
            detailTr.dataset.detailFor = detailKey;
            detailTr.innerHTML = `<td colspan="5">${buildParcelasBreakdownHtml(g.parcelas, { allowIndividualPay: aberta })}</td>`;
            tbody.appendChild(detailTr);
          }
        });
      } catch (err) {
        console.error('Erro ao carregar parcelas:', err.message);
      }
    }

    async function refreshAllCrediarioViews({ includeHistorico = false } = {}) {
      if (clienteAtualId) {
        await refreshClienteDetalheHeader(clienteAtualId).catch(() => { });
        await loadParcelasCliente().catch(() => { });
        const histVisible = !document.getElementById('subTabHistorico')?.classList.contains('hidden');
        if (includeHistorico || histVisible) {
          await loadHistoricoCliente().catch(() => { });
        }
      }
      await loadClientes(currentClientPage).catch(() => { });
      if (typeof loadLembretesVencimento === 'function') loadLembretesVencimento();
      if (typeof loadDashboardMetrics === 'function') loadDashboardMetrics(true).catch(() => { });
    }
    window.refreshAllCrediarioViews = refreshAllCrediarioViews;

    function confirmarPagarParcela(parcelaId) {
      showConfirmModal('Confirmar o recebimento e dar baixa nesta parcela?', AppIcons.check, async () => {
        try {
          const token = authToken || localStorage.getItem('pdv_token');
          const res = await window.api.pagarParcela({ parcelaId }, token);
          if (!res.sucesso) throw new Error(res.erro);
          showAlert('dashAlert', 'Parcela baixada com sucesso!', true);
          await refreshAllCrediarioViews();
        } catch (err) {
          showAlert('dashAlert', 'Erro ao dar baixa: ' + err.message);
        }
      }, 'Confirmar Pagamento', 'btn-modal-confirm');
    }

    function confirmarPagarGrupoParcelas(parcelaIds, totalValor, dataVencFmt) {
      const ids = Array.isArray(parcelaIds) ? parcelaIds : [];
      if (!ids.length) return;
      const msg = `Confirmar o recebimento das ${ids.length} parcelas agrupadas com vencimento em ${dataVencFmt}, no valor total de ${formatBrlClient(totalValor)}?`;
      showConfirmModal(msg, AppIcons.check, async () => {
        try {
          const token = authToken || localStorage.getItem('pdv_token');
          const res = await window.api.pagarParcelasLote({ parcelaIds: ids }, token);
          if (!res.sucesso) throw new Error(res.erro);
          showAlert('dashAlert', res.mensagem || `${ids.length} parcelas baixadas com sucesso!`, true);
          await refreshAllCrediarioViews();
        } catch (err) {
          showAlert('dashAlert', 'Erro ao dar baixa agrupada: ' + err.message);
        }
      }, 'Confirmar Baixa Agrupada', 'btn-modal-confirm');
    }
    window.confirmarPagarGrupoParcelas = confirmarPagarGrupoParcelas;

    // ==========================================
    // RECEBIMENTO AVULSO DO CREDIÁRIO
    // ==========================================
    async function openReceberAvulsoModal(clienteId, { dataVencimentoInicial = null } = {}) {
      if (!clienteId) return;
      try {
        const token = authToken || localStorage.getItem('pdv_token');
        const [cliRes, parcRes] = await Promise.all([
          window.api.getClienteById(clienteId, token),
          window.api.getParcelasCliente({ id: clienteId, status: null }, token)
        ]);
        if (!cliRes?.sucesso || !cliRes.cliente) throw new Error(cliRes?.erro || 'Cliente não encontrado.');
        if (!parcRes?.sucesso) throw new Error(parcRes?.erro || 'Erro ao carregar parcelas.');

        const cliente = cliRes.cliente;
        const openParcelas = (parcRes.parcelas || [])
          .filter(p => (p.status === 'PENDENTE' || p.status === 'ATRASADA') && Number(p.valor_restante ?? p.valor ?? 0) > 0)
          .map(p => ({
            ...p,
            valor_orig_cents: Math.round(Number(p.valor_original ?? p.valor ?? 0) * 100),
            valor_pago_cents: Math.round(Number(p.valor_pago ?? 0) * 100),
            restante_cents: Math.round(Number(p.valor_restante ?? p.valor ?? 0) * 100)
          }))
          .sort((a, b) => String(a.data_vencimento).localeCompare(String(b.data_vencimento)) || a.id - b.id);

        if (!openParcelas.length) {
          showToast('Este cliente não possui parcelas em aberto no crediário.', 'info');
          return;
        }

        const saldoTotalCents = openParcelas.reduce((acc, p) => acc + p.restante_cents, 0);
        const gruposAbertos = (parcRes.parcelas_agrupadas || groupParcelasFallback(openParcelas)).filter(g => g.bucket === 'ABERTA');

        avulsoModalState = {
          cliente,
          openParcelas,
          gruposAbertos,
          saldoTotalCents
        };

        document.getElementById('avulsoModalTitle').textContent = `Receber Valor Avulso — ${cliente.nome}`;
        document.getElementById('avulsoModalSubtitle').textContent = `${openParcelas.length} parcela${openParcelas.length > 1 ? 's' : ''} em aberto em ${gruposAbertos.length} vencimento${gruposAbertos.length > 1 ? 's' : ''} • Excedentes descontam automaticamente nas seguintes.`;
        document.getElementById('avulsoSaldoAtual').textContent = formatBrlClient(saldoTotalCents / 100);

        const alertEl = document.getElementById('receberAvulsoAlert');
        if (alertEl) { alertEl.innerHTML = ''; alertEl.classList.add('hidden'); }

        const valorInput = document.getElementById('avulsoValorInput');
        valorInput.value = '';
        valorInput.max = (saldoTotalCents / 100).toFixed(2);
        document.getElementById('avulsoFormaPagamento').value = '';
        syncAvulsoFormaPillsFromSelect();
        document.getElementById('avulsoObservacaoInput').value = '';

        // Seletor opcional de vencimento inicial (divulgação progressiva via <details>)
        const ordemContainer = document.getElementById('avulsoOrdemContainer');
        const ordemSelect = document.getElementById('avulsoDataInicialSelect');
        if (gruposAbertos.length > 1) {
          ordemSelect.innerHTML = `<option value="">Mais antigas primeiro (${formatDateBrClient(gruposAbertos[0].data_vencimento)}) — Padrão</option>` +
            gruposAbertos.slice(1).map(g =>
              `<option value="${escapeClienteHtml(g.data_vencimento)}">A partir de ${formatDateBrClient(g.data_vencimento)} (${formatBrlClient(g.valor_restante)})</option>`
            ).join('');
          if (dataVencimentoInicial && gruposAbertos.some(g => g.data_vencimento === dataVencimentoInicial) && dataVencimentoInicial !== gruposAbertos[0].data_vencimento) {
            ordemSelect.value = dataVencimentoInicial;
            ordemContainer.open = true;
          } else {
            ordemSelect.value = '';
            ordemContainer.open = false;
          }
          ordemContainer.classList.remove('hidden');
        } else {
          ordemSelect.innerHTML = '<option value="">Padrão</option>';
          ordemSelect.value = '';
          ordemContainer.open = false;
          ordemContainer.classList.add('hidden');
        }

        // Botões rápidos de preenchimento (em linha única limpa com estado ativo)
        const quickFillsEl = document.getElementById('avulsoQuickFills');
        const firstGroup = gruposAbertos[0];
        const firstGroupCents = Math.round(Number(firstGroup?.valor_restante ?? firstGroup?.valor ?? 0) * 100);
        const buttonsHtml = [];
        if (firstGroup && firstGroupCents > 0 && firstGroupCents < saldoTotalCents) {
          buttonsHtml.push(`<button type="button" class="avulso-quick-btn" data-quick-cents="${firstGroupCents}" onclick="setAvulsoValorRapido(${(firstGroupCents / 100).toFixed(2)})"><span>Próximo vencimento (${formatDateBrClient(firstGroup.data_vencimento)})</span><strong class="tabular-font">${formatBrlClient(firstGroupCents / 100)}</strong></button>`);
        }
        buttonsHtml.push(`<button type="button" class="avulso-quick-btn" data-quick-cents="${saldoTotalCents}" onclick="setAvulsoValorRapido(${(saldoTotalCents / 100).toFixed(2)})"><span>Quitar tudo</span><strong class="tabular-font">${formatBrlClient(saldoTotalCents / 100)}</strong></button>`);
        quickFillsEl.innerHTML = buttonsHtml.join('');

        updateReceberAvulsoPreview();
        document.getElementById('receberAvulsoModal').classList.remove('hidden');
        setTimeout(() => valorInput.focus(), 40);
      } catch (err) {
        showAlert('dashAlert', 'Erro ao abrir recebimento avulso: ' + err.message);
      }
    }
    window.openReceberAvulsoModal = openReceberAvulsoModal;

    function toggleAvulsoFormaPagamento(method) {
      const select = document.getElementById('avulsoFormaPagamento');
      if (!select) return;
      select.value = select.value === method ? '' : method;
      syncAvulsoFormaPillsFromSelect();
    }
    window.toggleAvulsoFormaPagamento = toggleAvulsoFormaPagamento;

    function syncAvulsoFormaPillsFromSelect() {
      const select = document.getElementById('avulsoFormaPagamento');
      const current = select ? select.value : '';
      document.querySelectorAll('#avulsoPaymentPills .avulso-pay-pill').forEach(btn => {
        const selected = btn.dataset.avulsoMethod === current && current !== '';
        btn.classList.toggle('selected', selected);
        btn.setAttribute('aria-pressed', String(selected));
      });
      const hint = document.getElementById('avulsoFormaHint');
      if (hint) {
        hint.textContent = current ? `Selecionado: ${formatFormaPagamentoClient(current)} (clique novamente para desmarcar)` : 'Toque para selecionar';
      }
    }
    window.syncAvulsoFormaPillsFromSelect = syncAvulsoFormaPillsFromSelect;

    function setAvulsoValorRapido(valorNum) {
      const input = document.getElementById('avulsoValorInput');
      if (!input) return;
      input.value = Number(valorNum).toFixed(2);
      updateReceberAvulsoPreview();
      input.focus();
    }
    window.setAvulsoValorRapido = setAvulsoValorRapido;

    function clearAvulsoValorInput() {
      const input = document.getElementById('avulsoValorInput');
      if (!input) return;
      input.value = '';
      updateReceberAvulsoPreview();
      input.focus();
    }
    window.clearAvulsoValorInput = clearAvulsoValorInput;

    function closeReceberAvulsoModal() {
      if (avulsoSubmitting) return;
      avulsoModalState = null;
      closeModal('receberAvulsoModal');
    }
    window.closeReceberAvulsoModal = closeReceberAvulsoModal;

    function updateReceberAvulsoPreview() {
      const state = avulsoModalState;
      const input = document.getElementById('avulsoValorInput');
      const currencyWrap = document.getElementById('avulsoCurrencyWrap');
      const clearBtn = document.getElementById('avulsoValorClearBtn');
      const alertEl = document.getElementById('receberAvulsoAlert');
      const btnConfirm = document.getElementById('btnConfirmarAvulso');
      const btnText = document.getElementById('btnConfirmarAvulsoText');
      const valDisplay = document.getElementById('avulsoValorInformado');
      const restDisplay = document.getElementById('avulsoSaldoRestante');
      const progressBar = document.getElementById('avulsoProgressBar');
      const progressLabel = document.getElementById('avulsoProgressLabel');
      const summaryEl = document.getElementById('avulsoPreviewSummary');
      const listEl = document.getElementById('avulsoPreviewList');
      const ordemSummaryEl = document.getElementById('avulsoOrdemSummaryText');
      if (!state || !input) return;

      const rawVal = input.value;
      const hasInput = String(rawVal || '').trim().length > 0;
      const valorCents = rawVal === '' ? 0 : toCentsClient(rawVal);

      if (clearBtn) clearBtn.classList.toggle('hidden', !hasInput);
      if (currencyWrap) currencyWrap.classList.remove('is-error');
      if (progressBar) progressBar.classList.remove('is-error');

      // Atualiza estado ativo dos botões rápidos
      document.querySelectorAll('#avulsoQuickFills .avulso-quick-btn').forEach(btn => {
        const targetCents = parseInt(btn.dataset.quickCents || '0', 10);
        btn.classList.toggle('active', valorCents !== null && valorCents > 0 && valorCents === targetCents);
      });

      // Atualiza rótulo da ordem de abatimento recolhida
      const dataInicial = document.getElementById('avulsoDataInicialSelect')?.value || '';
      if (ordemSummaryEl && state.gruposAbertos.length > 0) {
        ordemSummaryEl.textContent = dataInicial
          ? `A partir de ${formatDateBrClient(dataInicial)}`
          : `Mais antigas primeiro (${formatDateBrClient(state.gruposAbertos[0].data_vencimento)})`;
      }

      alertEl.innerHTML = '';
      alertEl.classList.add('hidden');

      if (valorCents === null || valorCents <= 0) {
        valDisplay.textContent = formatBrlClient(0);
        restDisplay.textContent = formatBrlClient(state.saldoTotalCents / 100);
        restDisplay.style.color = 'var(--text-main)';
        if (progressBar) progressBar.style.width = '0%';
        if (progressLabel) progressLabel.textContent = '0% do saldo';
        summaryEl.textContent = 'Aguardando valor';
        summaryEl.style.color = 'var(--text-muted)';

        const firstGroup = state.gruposAbertos[0];
        const nextHint = firstGroup
          ? `Próximo vencimento: <strong>${formatDateBrClient(firstGroup.data_vencimento)}</strong> (${formatBrlClient(firstGroup.valor_restante)} em ${firstGroup.quantidade_parcelas} parcela${firstGroup.quantidade_parcelas > 1 ? 's' : ''}).`
          : '';
        listEl.innerHTML = `<div class="avulso-preview-empty">${nextHint ? nextHint + '<br>' : ''}Digite um valor acima ou escolha um atalho para simular o abatimento.</div>`;
        btnConfirm.disabled = true;
        if (btnText) btnText.textContent = 'Confirmar Recebimento';
        return;
      }

      if (valorCents > state.saldoTotalCents) {
        if (currencyWrap) currencyWrap.classList.add('is-error');
        if (progressBar) {
          progressBar.style.width = '100%';
          progressBar.classList.add('is-error');
        }
        if (progressLabel) progressLabel.textContent = 'Acima do saldo';
        valDisplay.textContent = formatBrlClient(valorCents / 100);
        restDisplay.textContent = 'Excede saldo';
        restDisplay.style.color = 'var(--danger-red)';
        const maxValStr = (state.saldoTotalCents / 100).toFixed(2);
        alertEl.innerHTML = `
          <span>O valor informado (${formatBrlClient(valorCents / 100)}) excede o saldo em aberto (${formatBrlClient(state.saldoTotalCents / 100)}).</span>
          <button type="button" class="avulso-alert-fix-btn" onclick="setAvulsoValorRapido(${maxValStr})">Ajustar para ${formatBrlClient(state.saldoTotalCents / 100)}</button>
        `;
        alertEl.classList.remove('hidden');
        summaryEl.textContent = 'Valor acima do saldo devedor';
        summaryEl.style.color = 'var(--danger-red)';
        listEl.innerHTML = '<div class="avulso-preview-empty" style="color: var(--danger-red);">Reduza o valor ou clique em <strong>Ajustar</strong> para quitar o saldo exato em aberto.</div>';
        btnConfirm.disabled = true;
        if (btnText) btnText.textContent = 'Confirmar Recebimento';
        return;
      }

      const saldoAposCents = state.saldoTotalCents - valorCents;
      const pct = Math.min(100, Math.round((valorCents / state.saldoTotalCents) * 100));
      if (progressBar) progressBar.style.width = `${pct}%`;
      if (progressLabel) {
        progressLabel.textContent = saldoAposCents === 0 ? '100% — Quitação total' : `${pct}% do saldo`;
      }
      valDisplay.textContent = formatBrlClient(valorCents / 100);
      restDisplay.textContent = saldoAposCents === 0 ? 'Quite (R$ 0,00)' : formatBrlClient(saldoAposCents / 100);
      restDisplay.style.color = saldoAposCents === 0 ? 'var(--action-green)' : 'var(--text-main)';

      const ordered = dataInicial
        ? [
            ...state.openParcelas.filter(p => p.data_vencimento >= dataInicial),
            ...state.openParcelas.filter(p => p.data_vencimento < dataInicial)
          ]
        : state.openParcelas;

      let remaining = valorCents;
      const previewRows = [];
      let quitadas = 0;
      let abatidas = 0;

      for (const p of ordered) {
        if (remaining <= 0) break;
        const aplicado = Math.min(remaining, p.restante_cents);
        const depois = p.restante_cents - aplicado;
        const quitou = depois === 0;
        if (quitou) quitadas++;
        else abatidas++;

        previewRows.push({
          parcela: p,
          antes: p.restante_cents,
          aplicado,
          depois,
          quitou
        });
        remaining -= aplicado;
      }

      const resumoPartes = [];
      if (quitadas > 0) resumoPartes.push(`Quitará ${quitadas} parcela${quitadas > 1 ? 's' : ''}`);
      if (abatidas > 0) resumoPartes.push(`abaterá ${abatidas} parcela${abatidas > 1 ? 's' : ''}`);
      summaryEl.textContent = resumoPartes.join(' e ');
      summaryEl.style.color = 'var(--action-green)';

      listEl.innerHTML = previewRows.map(item => {
        const p = item.parcela;
        const venc = formatDateBrClient(p.data_vencimento);
        const badge = item.quitou
          ? `<span class="badge-payment" style="color: var(--action-green); background: var(--action-green-light); border: 1px solid var(--action-green-border); font-size: 10.5px; font-weight: 700; padding: 2px 7px;">Quitada</span>`
          : `<span class="badge-payment" style="color: var(--accent-yellow); background: var(--accent-yellow-light); border: 1px solid var(--accent-yellow-border); font-size: 10.5px; font-weight: 700; padding: 2px 7px;">Restará ${formatBrlClient(item.depois / 100)}</span>`;
        return `
          <div class="avulso-preview-row ${item.quitou ? '' : 'is-partial'}">
            <div style="min-width: 0;">
              <strong class="tabular-font" style="color: var(--text-main);">${venc}</strong>
              <span style="color: var(--text-muted); margin-left: 6px; font-size: 12px;">Venda #${p.venda_id} • ${p.numero_parcela}/${p.total_parcelas}</span>
            </div>
            <div style="display: flex; align-items: center; gap: 8px; white-space: nowrap;">
              <span class="tabular-font" style="color: var(--text-muted); font-size: 11.5px;">${formatBrlClient(item.antes / 100)}</span>
              <strong class="tabular-font" style="color: var(--action-green);">- ${formatBrlClient(item.aplicado / 100)}</strong>
              ${badge}
            </div>
          </div>
        `;
      }).join('');

      btnConfirm.disabled = false;
      if (btnText) {
        btnText.textContent = saldoAposCents === 0
          ? `Quitar ${formatBrlClient(valorCents / 100)}`
          : `Confirmar ${formatBrlClient(valorCents / 100)}`;
      }
    }
    window.updateReceberAvulsoPreview = updateReceberAvulsoPreview;

    async function submitReceberAvulso(event) {
      if (event) event.preventDefault();
      if (!avulsoModalState || avulsoSubmitting) return;

      const alertEl = document.getElementById('receberAvulsoAlert');
      const btnConfirm = document.getElementById('btnConfirmarAvulso');
      const btnText = document.getElementById('btnConfirmarAvulsoText');
      const valorCents = toCentsClient(document.getElementById('avulsoValorInput').value);
      if (valorCents === null || valorCents <= 0 || valorCents > avulsoModalState.saldoTotalCents) {
        updateReceberAvulsoPreview();
        return;
      }

      const formaPagamento = document.getElementById('avulsoFormaPagamento').value || null;
      const observacao = document.getElementById('avulsoObservacaoInput').value.trim() || null;
      const dataInicial = document.getElementById('avulsoDataInicialSelect')?.value || null;

      avulsoSubmitting = true;
      btnConfirm.disabled = true;
      btnText.textContent = 'Registrando...';

      try {
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.receberValorAvulsoCrediario({
          cliente_id: avulsoModalState.cliente.id,
          valor: valorCents / 100,
          forma_pagamento: formaPagamento,
          observacao,
          data_vencimento_inicial: dataInicial
        }, token);
        if (!res || !res.sucesso) {
          throw new Error(res?.erro || 'Erro ao registrar recebimento avulso.');
        }

        avulsoSubmitting = false;
        closeReceberAvulsoModal();
        showToast(res.mensagem || 'Recebimento avulso registrado com sucesso!', 'success');
        await refreshAllCrediarioViews();
      } catch (err) {
        if (alertEl) {
          alertEl.textContent = err.message;
          alertEl.classList.remove('hidden');
        }
      } finally {
        avulsoSubmitting = false;
        btnText.textContent = 'Confirmar Recebimento';
        if (avulsoModalState) {
          updateReceberAvulsoPreview();
        }
      }
    }
    window.submitReceberAvulso = submitReceberAvulso;
