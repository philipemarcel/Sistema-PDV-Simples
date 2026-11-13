    // ==========================================
    // CLIENTES & CREDIÁRIO
    // ==========================================
    let loadedClientes = [];
    let currentClientPage = 1;
    let clienteAtualId = null;
    let searchClientesTimer = null;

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
        renderClientesTable(loadedClientes);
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
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 28px;">Nenhum cliente cadastrado ainda.</td></tr>';
        return;
      }
      clientes.forEach((c, idx) => {
        const saldo = c.saldo_devedor || 0;
        const initials = (c.nome || 'C').trim().split(/\s+/).slice(0, 2).map(w => w[0].toUpperCase()).join('');
        const avatarClass = idx % 2 === 0 ? 'client-avatar' : 'client-avatar alt';

        const cleanTel = c.telefone ? String(c.telefone).replace(/\D/g, '') : '';
        const telFmt = formatTelefoneDisplay(c.telefone);
        const btnWhats = cleanTel.length >= 10
          ? `<a href="https://wa.me/55${cleanTel}" target="_blank" class="btn-whatsapp-direct" title="Abrir WhatsApp">
               <svg class="ui-icon" style="width: 12px; height: 12px;" viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
               <span>WhatsApp</span>
             </a>`
          : '';

        const cpfFmt = c.cpf ? formatCpfDisplay(c.cpf) : '—';

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>
            <div class="client-identity-cell">
              <div class="${avatarClass}">${initials}</div>
              <div class="client-name-wrap">
                <strong title="${escapeClienteHtml(c.nome)}">${escapeClienteHtml(c.nome)}</strong>
                ${c.apelido ? `<span class="client-tag-alias" title="@${escapeClienteHtml(c.apelido)}">@${escapeClienteHtml(c.apelido)}</span>` : ''}
              </div>
            </div>
          </td>
          <td class="tabular-font" style="font-size: 13px;">${cpfFmt}</td>
          <td>
            <div class="tabular-font" style="font-size: 13px; font-weight: 600;">${telFmt || '<span style="color: var(--text-light);">—</span>'}</div>
            ${btnWhats}
          </td>
          <td class="tabular-font" style="text-align: center; font-weight: 700;">${c.total_compras || 0}</td>
          <td class="tabular-font" style="text-align: right;">
            ${saldo > 0
            ? `<span class="badge-payment" style="color: var(--danger-red); background: var(--danger-red-light); border: 1px solid var(--danger-red-border); font-weight: 700; border-radius: var(--radius-pill); padding: 4px 10px;">R$ ${saldo.toFixed(2).replace('.', ',')}</span>`
            : `<span class="badge-payment" style="color: var(--action-green); background: var(--action-green-light); border: 1px solid var(--action-green-border); font-weight: 700; border-radius: var(--radius-pill); padding: 4px 10px;">${AppIcons.check} Quite</span>`}
          </td>
          <td style="text-align: right;">
            <div style="display: inline-flex; gap: 6px; justify-content: flex-end;">
              <button class="btn-table-action" onclick="openClienteDetalhe(${c.id})" title="Ver histórico e parcelas">
                <svg class="ui-icon" viewBox="0 0 24 24"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z"/><path d="M8 7h8M8 11h8M8 15h5"/></svg> <span>Histórico</span>
              </button>
              <button class="btn-table-action" onclick="openEditClienteModal(${c.id})" title="Editar dados cadastrais">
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
            <td colspan="7" style="text-align: center; color: var(--action-green); padding: 28px; background: var(--action-green-light); border-radius: 8px;">
              <div style="font-size: 24px; margin-bottom: 6px; color: var(--action-green);"><svg class="ui-icon" viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></div>
              <strong>Nenhuma parcela vencendo nos próximos 7 dias ou em atraso!</strong>
              <div style="font-size: 12px; color: var(--text-muted); margin-top: 4px;">Todas as parcelas do crediário estão em dia ou com vencimentos mais distantes.</div>
            </td>
          </tr>
        `;
        return;
      }

      lembretes.forEach(l => {
        const tr = document.createElement('tr');
        const dias = l.dias_para_vencimento;
        const atrasada = l.status === 'ATRASADA' || dias < 0;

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
        const dtVenc = new Date(l.data_vencimento + 'T00:00:00');
        const dtFormatada = dtVenc.toLocaleDateString('pt-BR');

        // Telefone e WhatsApp
        const telFormatado = formatTelefoneDisplay(l.cliente_telefone);
        const cleanTel = l.cliente_telefone ? String(l.cliente_telefone).replace(/\D/g, '') : '';
        const parcelaStr = `${l.numero_parcela}/${l.total_parcelas}`;

        const btnWhats = cleanTel.length >= 10
          ? `<button type="button" class="btn-table-action" data-reminder="${escapeClienteHtml(JSON.stringify({tel:cleanTel,nome:l.cliente_nome,valor:l.valor,dataVenc:dtFormatada,parcelaStr,atrasada}))}" style="background: var(--action-green-light); color: var(--action-green); border-color: rgba(43, 130, 91, 0.25); padding: 3px 8px; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; margin-top: 4px;" title="Enviar mensagem de cobrança no WhatsApp">
               <svg class="ui-icon" viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg> <span>Cobrar no WhatsApp</span>
             </button>`
          : '';

        tr.innerHTML = `
          <td>
            <div style="display: flex; align-items: center; gap: 8px;">
              <div style="width: 32px; height: 32px; border-radius: 6px; background: var(--primary-rose-light); color: var(--primary-rose-text); display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 700; flex-shrink: 0;">${AppIcons.user}</div>
              <div style="min-width: 0; flex: 1;">
                <strong style="color: var(--text-main); font-size: 13.5px; max-width: 220px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block;" title="${escapeClienteHtml(l.cliente_nome)}">${escapeClienteHtml(l.cliente_nome)}</strong>
                ${l.cliente_apelido ? `<span style="font-size: 11px; background: var(--bg-hover); color: var(--text-muted); padding: 1px 5px; border-radius: 4px; font-weight: 600; margin-top: 1px; display: inline-block; max-width: 150px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="@${escapeClienteHtml(l.cliente_apelido)}">@${escapeClienteHtml(l.cliente_apelido)}</span>` : ''}
                <div style="font-size: 11px; color: var(--text-muted); font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; margin-top: 1px;">
                  ${l.cliente_cpf ? `CPF: ${formatCpfDisplay(l.cliente_cpf)}` : `Cliente #${l.cliente_id}`}
                </div>
              </div>
            </div>
          </td>
          <td>
            <div>
              <span style="font-size: 13px; font-weight: 600; color: var(--text-main); font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums;">${telFormatado || '<span style="color: var(--text-light);">Sem telefone</span>'}</span>
            </div>
            ${btnWhats}
          </td>
          <td>
            <strong style="font-size: 13px; color: var(--text-main);">Parcela ${parcelaStr}</strong>
            <div style="font-size: 11.5px; color: var(--text-muted); font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums;">Venda #${l.venda_id} (R$ ${l.venda_total ? l.venda_total.toFixed(2).replace('.', ',') : '—'})</div>
          </td>
          <td style="font-size: 13px; font-weight: 600; color: ${atrasada ? 'var(--danger-red)' : 'var(--text-main)'}; font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums;">
            ${dtFormatada}
          </td>
          <td>
            ${badgePrazo}
          </td>
          <td style="text-align: right; font-size: 14.5px; font-weight: 800; color: ${atrasada ? 'var(--danger-red)' : 'var(--text-main)'}; font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums;">
            R$ ${parseFloat(l.valor).toFixed(2).replace('.', ',')}
          </td>
          <td style="text-align: right; white-space: nowrap;">
            <button type="button" class="btn-table-action" onclick="confirmarPagarParcela(${l.parcela_id})" style="color: var(--action-green); border-color: rgba(43, 130, 91, 0.25); background: var(--action-green-light); font-weight: 700; padding: 5px 10px; margin-right: 4px;" title="Confirmar recebimento e dar baixa">
              <svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> <span>Dar Baixa</span>
            </button>
            <button type="button" class="btn-table-action" onclick="openClienteDetalhe(${l.cliente_id})" style="padding: 5px 8px; color: var(--text-main);" title="Ver histórico completo do cliente">
              <svg class="ui-icon" viewBox="0 0 24 24"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z"/><path d="M8 7h8M8 11h8M8 15h5"/></svg> <span>Histórico</span>
            </button>
          </td>
        `;
        tbody.appendChild(tr);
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
      if (atrasada) {
        texto = `Olá ${nome}! Tudo bem? Constatamos aqui na ${storeNomeMsg} que a sua parcela (${parcelaStr}) no valor de ${valorFmt} venceu em ${dataVenc} e segue em aberto. Caso precise de uma chave PIX ou suporte para regularização, por favor nos avise! Agradecemos desde já.`;
      } else {
        texto = `Olá ${nome}! Tudo bem? Passando para lembrar que a sua parcela (${parcelaStr}) da ${storeNomeMsg} no valor de ${valorFmt} tem vencimento em ${dataVenc}. Caso queira efetuar o pagamento via PIX ou tirar dúvidas, estamos à disposição!`;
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

    async function openClienteDetalhe(id) {
      clienteAtualId = id;
      try {
        const token = localStorage.getItem('pdv_token');
        const res = await window.api.getClienteById(id, token);
        if (!res.sucesso) throw new Error(res.erro);
        const c = res.cliente;
        const cpfFmt = c.cpf ? `CPF: ${c.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')} • ` : '';
        const telFmt = c.telefone ? `Tel: ${c.telefone} • ` : '';
        const saldoFmt = c.saldo_devedor > 0 ? `Saldo Devedor: R$ ${c.saldo_devedor.toFixed(2).replace('.', ',')}` : 'Situação: Em dia';
        document.getElementById('clienteDetalheTitulo').textContent = `Cliente: ${c.nome}`;
        document.getElementById('clienteDetalheSubtitle').textContent = `${c.apelido ? '@' + c.apelido + ' • ' : ''}${cpfFmt}${telFmt}${saldoFmt}`;
        document.getElementById('clienteDetalhePanel').classList.remove('hidden');
        showClienteSubTab('historico');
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
          tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color: var(--text-muted); padding: 16px;">Nenhuma compra registrada.</td></tr>';
          return;
        }
        tbody.innerHTML = '';
        res.vendas.forEach(v => {
          const tr = document.createElement('tr');
          const dtFmt = parseSqliteDate(v.criado_em).toLocaleDateString('pt-BR');
          tr.innerHTML = `
            <td class="tabular-font" style="font-weight: 700;">#${v.id}</td>
            <td class="tabular-font">${dtFmt}</td>
            <td><span class="badge-category">${v.forma_pagamento}${v.parcelas > 1 ? ' (' + v.parcelas + 'x)' : ''}</span></td>
            <td class="tabular-font" style="text-align: right;">R$ ${v.total_bruto.toFixed(2).replace('.', ',')}</td>
            <td class="tabular-font" style="text-align: right; color: var(--accent-yellow);">${v.total_desconto > 0 ? '- R$ ' + v.total_desconto.toFixed(2).replace('.', ',') : '—'}</td>
            <td class="tabular-font" style="text-align: right; font-weight: 800; color: var(--action-green);">R$ ${v.total_liquido.toFixed(2).replace('.', ',')}</td>
            <td style="text-align: center;"><span class="badge-status-${v.status.toLowerCase()}">${v.status}</span></td>
            <td style="text-align: right;">
              ${v.status === 'CONCLUIDA' && currentUser?.cargo === 'ADMIN' ? `<button type="button" class="btn-table-action" data-credit-order="${v.id}">${AppIcons.edit} <span>Editar pedido</span></button>` : ''}
              <button class="btn-table-action" onclick="openSaleDetails(${v.id})" title="Ver itens comprados, valores e comprovante da venda">
                <svg class="ui-icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg> <span>Detalhes</span>
              </button>
            </td>
          `;
          tbody.appendChild(tr);
        });
      } catch (err) {
        console.error('Erro ao carregar histórico:', err.message);
      }
    }

    async function loadParcelasCliente() {
      if (!clienteAtualId) return;
      try {
        const token = localStorage.getItem('pdv_token');
        const res = await window.api.getParcelasCliente({ id: clienteAtualId, status: null }, token);
        const tbody = document.getElementById('parcelasClienteBody');
        if (!res.sucesso || !res.parcelas?.length) {
          tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color: var(--text-muted); padding: 16px;">Nenhuma parcela em aberto.</td></tr>';
          return;
        }
        tbody.innerHTML = '';
        res.parcelas.forEach(p => {
          const vencimento = new Date(p.data_vencimento + 'T00:00:00').toLocaleDateString('pt-BR');
          const atrasada = p.status === 'ATRASADA';
          const cancelada = p.status === 'CANCELADA';
          const paga = p.status === 'PAGA';
          const tr = document.createElement('tr');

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

          tr.innerHTML = `
            <td class="tabular-font" style="font-weight: 700;">#${p.id}</td>
            <td class="tabular-font">Venda #${p.venda_id}</td>
            <td class="tabular-font" style="text-align: center;">${p.numero_parcela}/${p.total_parcelas}</td>
            <td class="tabular-font" style="text-align: right; font-weight: 800; color: ${atrasada ? 'var(--danger-red)' : 'var(--text-main)'};">R$ ${p.valor.toFixed(2).replace('.', ',')}</td>
            <td class="tabular-font" style="color: ${atrasada ? 'var(--danger-red)' : 'inherit'}; font-weight: ${atrasada ? '700' : '400'};">${vencimento}</td>
            <td style="text-align: center;">${statusBadge}</td>
            <td style="text-align: right;">
              ${!paga && !cancelada ? `<button type="button" class="btn-table-action" onclick="confirmarPagarParcela(${p.id})" style="color: var(--action-green); border-color: rgba(43, 130, 91, 0.25); background: var(--action-green-light); font-weight: 700; padding: 5px 10px;" title="Confirmar recebimento e dar baixa">
                <svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> <span>Dar Baixa</span>
              </button>` : '<span style="color: var(--text-light); font-size: 12px; font-weight: 600;">Baixada</span>'}
            </td>
          `;
          tbody.appendChild(tr);
        });
      } catch (err) {
        console.error('Erro ao carregar parcelas:', err.message);
      }
    }

    function confirmarPagarParcela(parcelaId) {
      showConfirmModal('Confirmar o recebimento e dar baixa nesta parcela?', AppIcons.check, async () => {
        try {
          const token = localStorage.getItem('pdv_token');
          const res = await window.api.pagarParcela({ parcelaId }, token);
          if (!res.sucesso) throw new Error(res.erro);
          showAlert('dashAlert', 'Parcela baixada com sucesso!', true);
          await loadParcelasCliente();
          await loadClientes();
          if (typeof loadLembretesVencimento === 'function') loadLembretesVencimento();
          if (typeof loadDashboardMetrics === 'function') loadDashboardMetrics(true).catch(() => { });
        } catch (err) {
          showAlert('dashAlert', 'Erro ao dar baixa: ' + err.message);
        }
      }, 'Confirmar Pagamento', 'btn-modal-confirm');
    }
