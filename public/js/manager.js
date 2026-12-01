    // ============================================================================
    // MÓDULO MASTER: GERENCIADOR DE SISTEMA (NÍVEL SUPERIOR AO ADMIN)
    // ============================================================================
    window._activeGerenciadorSubTab = 'visual';

    function openModal(id) {
      const modal = document.getElementById(id);
      if (modal) {
        modal.classList.remove('hidden');
        modal.style.display = 'flex';
      }
    }

    function abrirModalLoginGerenciador() {
      const modal = document.getElementById('modalLoginGerenciador');
      if (modal) {
        modal.classList.remove('hidden');
        modal.style.display = 'flex';
      }
      const alertEl = document.getElementById('gerenciadorLoginAlert');
      if (alertEl) {
        alertEl.classList.add('hidden');
        alertEl.textContent = '';
      }
      const userInput = document.getElementById('gerenciadorUsername');
      if (userInput && !userInput.value) {
        userInput.value = 'gerenciador';
      }
      const passInput = document.getElementById('gerenciadorPassword');
      if (passInput) passInput.value = '';
      setTimeout(() => passInput?.focus(), 120);
    }

    function fecharModalLoginGerenciador() {
      const modal = document.getElementById('modalLoginGerenciador');
      if (modal) {
        modal.classList.add('hidden');
        modal.style.display = 'none';
      }
    }

    async function executarLoginGerenciador(e) {
      if (e) e.preventDefault();
      const alertEl = document.getElementById('gerenciadorLoginAlert');
      const btn = document.getElementById('btnSubmitLoginGerenciador');
      const username = document.getElementById('gerenciadorUsername')?.value.trim();
      const senha = document.getElementById('gerenciadorPassword')?.value;

      if (!username || !senha) {
        if (alertEl) {
          alertEl.textContent = 'Informe o usuário mestre e a senha de acesso.';
          alertEl.classList.remove('hidden');
        }
        return;
      }

      if (btn) btn.disabled = true;
      if (alertEl) alertEl.classList.add('hidden');

      try {
        if (!window.api?.loginGerenciador) {
          throw new Error('Serviço de gerenciador não disponível no ambiente.');
        }
        const res = await window.api.loginGerenciador({ username, senha });
        if (!res || !res.sucesso) {
          throw new Error(res?.erro || 'Credenciais de Gerenciador de Sistema inválidas.');
        }

        authToken = res.dados.token;
        currentUser = res.dados.usuario;
        localStorage.setItem('pdv_token', authToken);

        fecharModalLoginGerenciador();
        renderApp();
        showToastNotification('Autenticado com sucesso como Gerenciador de Sistema (Nível Master)!');
        switchTab('customizacao');
      } catch (err) {
        console.error('[LOGIN_GERENCIADOR_ERROR]', err);
        if (alertEl) {
          alertEl.textContent = err.message || 'Falha ao autenticar gerenciador.';
          alertEl.classList.remove('hidden');
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    function switchGerenciadorSubTab(subTab) {
      window._activeGerenciadorSubTab = subTab;
      const allPills = ['visual', 'backup', 'logs', 'licenca', 'seguranca', 'patches'];
      allPills.forEach(p => {
        const pillBtn = document.getElementById(`pillGerenciador${p.charAt(0).toUpperCase() + p.slice(1)}`);
        const subDiv = document.getElementById(`subTabGerenciador${p.charAt(0).toUpperCase() + p.slice(1)}`);
        if (pillBtn) {
          if (p === subTab) pillBtn.classList.add('active');
          else pillBtn.classList.remove('active');
        }
        if (subDiv) {
          if (p === subTab) subDiv.classList.remove('hidden');
          else subDiv.classList.add('hidden');
        }
      });

      const scrollArea = document.getElementById('mainScrollArea');
      if (scrollArea && scrollArea.scrollTop > 120) {
        scrollArea.scrollTop = 0;
      }

      if (subTab === 'visual') {
        if (typeof renderCustomizacaoView === 'function') renderCustomizacaoView();
      } else if (subTab === 'backup') {
        carregarGerenciadorBackup();
      } else if (subTab === 'logs') {
        carregarGerenciadorLogs();
      } else if (subTab === 'licenca') {
        carregarGerenciadorLicenca();
      } else if (subTab === 'seguranca') {
        carregarGerenciadorSeguranca();
      } else if (subTab === 'patches') {
        carregarGerenciadorPatches();
      }
    }

    async function carregarGerenciadorBackup() {
      if (!window.api?.getBackupRotinaConfig) return;
      try {
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.getBackupRotinaConfig(token);
        if (res && res.sucesso && res.config) {
          const cfg = res.config;
          const selInt = document.getElementById('cfgBackupIntervalo');
          if (selInt) selInt.value = String(cfg.intervalo_horas || 3);

          const inpHorario = document.getElementById('cfgBackupHorarioDiario');
          if (inpHorario) inpHorario.value = cfg.horario_diario || '22:00';

          const inpRetencao = document.getElementById('cfgBackupRetencaoMax');
          if (inpRetencao) inpRetencao.value = cfg.max_arquivos_retencao || 30;

          const chkFechar = document.getElementById('cfgBackupAoFechar');
          if (chkFechar) chkFechar.checked = Boolean(cfg.backup_ao_fechar);
        }

        if (window.api?.getAutoBackupStatus) {
          const st = await window.api.getAutoBackupStatus(token);
          const pathDisplay = document.getElementById('gerenciadorBackupPathDisplay');
          if (pathDisplay && st && st.pastaDestino) {
            pathDisplay.textContent = st.pastaDestino;
          }
        }
      } catch (err) {
        console.error('[LOAD_BACKUP_ROUTINE_ERROR]', err);
      }
    }

    async function salvarGerenciadorBackup() {
      if (!window.api?.saveBackupRotinaConfig) return;
      const intervalo = document.getElementById('cfgBackupIntervalo')?.value;
      const horario = document.getElementById('cfgBackupHorarioDiario')?.value;
      const retencao = document.getElementById('cfgBackupRetencaoMax')?.value;
      const aoFechar = document.getElementById('cfgBackupAoFechar')?.checked ? 1 : 0;
      const token = authToken || localStorage.getItem('pdv_token');

      try {
        showToastNotification('Salvando rotina de backup...');
        const res = await window.api.saveBackupRotinaConfig({
          intervalo_horas: Number(intervalo) || 3,
          horario_diario: horario || '22:00',
          max_arquivos_retencao: Number(retencao) || 30,
          backup_ao_fechar: aoFechar
        }, token);

        if (!res || !res.sucesso) throw new Error(res?.erro || 'Erro ao salvar rotina de backup');
        showToastNotification('Parâmetros de rotina de backup salvos e ativados com sucesso!');
      } catch (err) {
        console.error('[SAVE_BACKUP_ROUTINE_ERROR]', err);
        showToastNotification(err.message || 'Erro ao salvar backup.', 'error');
      }
    }

    async function selecionarPastaDestinoGerenciador() {
      if (!window.api?.selecionarPastaAutoBackup) return;
      try {
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.selecionarPastaAutoBackup(token);
        if (res && res.sucesso && res.pastaDestino) {
          const pathDisplay = document.getElementById('gerenciadorBackupPathDisplay');
          if (pathDisplay) pathDisplay.textContent = res.pastaDestino;
          showToastNotification('Pasta de destino do backup atualizada com sucesso!');
        }
      } catch (err) {
        showToastNotification(err.message || 'Erro ao alterar pasta.', 'error');
      }
    }

    async function abrirPastaBackupGerenciador() {
      if (!window.api?.abrirPastaAutoBackup) return;
      try {
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.abrirPastaAutoBackup(token);
        if (res && !res.sucesso) {
          showToastNotification(res.erro || 'Não foi possível abrir a pasta de backups.', 'error');
        }
      } catch (err) {
        showToastNotification(err.message || 'Erro ao abrir pasta.', 'error');
      }
    }

    async function dispararBackupTesteGerenciador() {
      const btn = document.getElementById('btnDispararBackupTeste');
      if (btn) btn.disabled = true;
      try {
        showToastNotification('Executando cópia de segurança de teste...');
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.executarAutoBackupAgora(token);
        if (res && res.sucesso) {
          showToastNotification(`✓ Backup gerado com sucesso: ${res.backup?.nomeArquivo || ''}`);
        } else {
          throw new Error(res?.erro || 'Falha ao executar backup de teste');
        }
      } catch (err) {
        showToastNotification(err.message || 'Erro ao executar backup.', 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    let _searchLogsDebounce = null;
    function filtrarLogsBuscaDebounce() {
      clearTimeout(_searchLogsDebounce);
      _searchLogsDebounce = setTimeout(() => {
        carregarGerenciadorLogs();
      }, 300);
    }

    window._gerenciadorLogsCache = [];
    window._logSendoInvestigado = null;

    let logsCurrentPage=1, logsRequestId=0;
    function mudarPaginaLogs(delta) { carregarGerenciadorLogs(Math.max(1,logsCurrentPage+delta)); }
    function logActorLabel(log) { return log.usuario_nome ? `${log.usuario_nome} (${log.usuario_cargo || 'OP'})` : log.detalhesObj?.ator?.tipo === 'GERENCIADOR' || log.usuario_id === 0 ? 'Gerenciador (Master)' : log.detalhesObj?.ator?.tipo === 'ANONIMO' ? 'Não autenticado' : 'Sistema / Auto'; }
    function logStackText(error) {
      if(!error)return 'Sem rastreamento técnico neste registro.';
      const cause=error.cause ? '\n\nCausa original:\n'+logStackText(error.cause) : '';
      return (error.stack || (error.message ? error.message+'\nSem rastreamento técnico neste registro.' : 'Sem rastreamento técnico neste registro.'))+cause;
    }
    async function carregarGerenciadorLogs(page = 1) {
      if (!window.api?.getSystemLogs) return;
      const requestId=++logsRequestId;
      const selectedPage=Math.max(1,Math.trunc(Number(page))||1),pageSize=100;
      const tipo = document.getElementById('logFiltroTipo')?.value || 'TODOS';
      const busca = document.getElementById('logInputBusca')?.value || '';
      const tbody = document.getElementById('logsTableBody');
      const token = authToken || localStorage.getItem('pdv_token');

      try {
        const res = await window.api.getSystemLogs({ tipo, busca, limit: pageSize, offset:(selectedPage-1)*pageSize }, token);
        if(requestId!==logsRequestId)return;
        if (!res || !res.sucesso) throw new Error(res?.erro || 'Erro ao buscar logs');
        const totalFiltered=res.totalFiltrado??res.total??0;
        const pages=Math.max(1,Math.ceil(totalFiltered/pageSize));
        if(selectedPage>pages)return carregarGerenciadorLogs(pages);
        logsCurrentPage=selectedPage;
        document.getElementById('logsPaginationInfo').textContent=totalFiltered ? `${(selectedPage-1)*pageSize+1}–${Math.min(selectedPage*pageSize,totalFiltered)} de ${totalFiltered} registros · Página ${selectedPage} de ${pages}` : 'Nenhum registro';
        document.getElementById('logsPreviousPage').disabled=selectedPage<=1;
        document.getElementById('logsNextPage').disabled=selectedPage>=pages;
        const fallbackInfo=document.getElementById('logsFallbackInfo');
        fallbackInfo.classList.toggle('hidden',!res.arquivoAlternativo);
        fallbackInfo.textContent=res.arquivoAlternativo ? 'Há diagnósticos salvos fora do banco: '+res.arquivoAlternativo : '';

        const totalEl = document.getElementById('logStatTotal');
        if (totalEl) totalEl.textContent = res.total || 0;

        const errosEl = document.getElementById('logStatErros24h');
        if (errosEl) errosEl.textContent = res.erros24h || 0;

        if (!tbody) return;
        const logs = res.logs || [];
        window._gerenciadorLogsCache = logs;

        if (logs.length === 0) {
          tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 28px; color: var(--text-muted);">Nenhum registro encontrado para os filtros selecionados.</td></tr>`;
          return;
        }

        tbody.innerHTML = logs.map(l => {
          const nivel = (l.nivel || 'INFO').toUpperCase();
          const modulo = (l.modulo || 'SISTEMA').toUpperCase();
          const moduloLower = modulo.toLowerCase().replace(/[^a-z0-9_-]/g,'');

          let badgeClass = 'badge-log-info';
          if (nivel === 'CRITICO') {
            badgeClass = 'badge-log-critico';
          } else if (nivel === 'ERRO') {
            badgeClass = 'badge-log-erro';
          } else if (nivel === 'AVISO') {
            badgeClass = 'badge-log-aviso';
          }

          const moduloBadgeClass = `badge-modulo badge-modulo-${moduloLower}`;

          const d = parseSqliteDate(l.criado_em);
          const dateFormatted = isNaN(d) ? l.criado_em : d.toLocaleString('pt-BR');
          const userLabel = logActorLabel(l);

          let resumoMensagem = l.mensagem || '';
          if (!resumoMensagem && l.detalhesObj?.mensagem) {
            resumoMensagem = l.detalhesObj.mensagem;
          } else if (!resumoMensagem && typeof l.detalhes === 'string') {
            resumoMensagem = l.detalhes.length > 120 ? l.detalhes.substring(0, 120) + '...' : l.detalhes;
          }

          const isErro = (nivel === 'CRITICO' || nivel === 'ERRO');

          return `
            <tr>
              <td style="font-family: 'JetBrains Mono', monospace; font-size: 11.5px; color: var(--text-muted); white-space: nowrap;">${dateFormatted}</td>
              <td>
                <div style="display: flex; flex-direction: column; gap: 4px; align-items: flex-start;">
                  <span class="badge-log ${badgeClass}">${escapeHtml(nivel)}</span>
                  <span class="${moduloBadgeClass}">[${escapeHtml(modulo)}]</span>
                </div>
              </td>
              <td>
                <span style="font-family: 'JetBrains Mono', monospace; font-size: 11.5px; font-weight: 700; color: var(--text-main);">${escapeHtml(l.acao || 'EVENTO')}</span>
              </td>
              <td style="font-weight: 600; font-size: 12px; color: var(--text-main);">${escapeHtml(userLabel)}</td>
              <td style="font-size: 12px; color: var(--text-main); word-break: break-word;">
                <div>${escapeHtml(resumoMensagem || '--')}</div>
                ${l.ocorrencias>1 ? `<small>${l.ocorrencias} ocorrências agrupadas</small>` : ''}
                ${l.hasStack ? `<span style="display: inline-block; margin-top: 4px; font-size: 10px; background: #fee2e2; color: #dc2626; font-weight: 800; padding: 2px 6px; border-radius: 4px; border: 1px solid #fca5a5;">RASTREIO DISPONÍVEL</span>` : ''}
              </td>
              <td style="text-align: center;">
                <button type="button" class="btn-investigar-log ${isErro ? 'btn-investigar-erro' : ''}" onclick="abrirModalInvestigarLog(${l.id})" title="Investigar diagnóstico detalhado deste evento">
                  <svg class="ui-icon" viewBox="0 0 24 24" style="width: 13px; height: 13px;"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  <span>${isErro ? 'Investigar' : 'Detalhes'}</span>
                </button>
              </td>
            </tr>
          `;
        }).join('');
      } catch (err) {
        console.error('[LOAD_LOGS_ERROR]', err);
        if(requestId!==logsRequestId)return;
        if (tbody) {
          tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 24px; color: var(--danger-red);">Erro ao carregar logs: ${escapeHtml(err.message)}</td></tr>`;
        }
      }
    }

    function abrirModalInvestigarLog(logId) {
      const log = (window._gerenciadorLogsCache || []).find(x => x.id === logId);
      if (!log) return;
      window._logSendoInvestigado = log;

      const nivel = (log.nivel || 'INFO').toUpperCase();
      const nivelBadge = document.getElementById('logModalNivelBadge');
      if (nivelBadge) {
        nivelBadge.textContent = nivel;
        nivelBadge.className = 'badge-log ' + (
          nivel === 'CRITICO' ? 'badge-log-critico' :
          nivel === 'ERRO' ? 'badge-log-erro' :
          nivel === 'AVISO' ? 'badge-log-aviso' : 'badge-log-info'
        );
      }

      const modTag = document.getElementById('logModalModuloTag');
      if (modTag) {
        const mod = (log.modulo || 'SISTEMA').toUpperCase();
        modTag.textContent = `[${mod}]`;
        modTag.className = `badge-modulo badge-modulo-${mod.toLowerCase()}`;
      }

      const acaoTitle = document.getElementById('logModalAcaoTitle');
      if (acaoTitle) acaoTitle.textContent = log.acao || 'EVENTO';

      const idEl = document.getElementById('logModalId');
      if (idEl) idEl.textContent = `#${log.id}`;

      const dataEl = document.getElementById('logModalData');
      if (dataEl) {
        const d = parseSqliteDate(log.criado_em);
        dataEl.textContent = isNaN(d) ? log.criado_em : d.toLocaleString('pt-BR');
      }

      const opEl = document.getElementById('logModalOperador');
      if (opEl) {
        opEl.textContent = logActorLabel(log);
      }

      const origEl = document.getElementById('logModalOrigem');
      if (origEl) {
        const pid = log.detalhesObj?.ambiente?.processo_pid ? ` • PID: ${log.detalhesObj.ambiente.processo_pid}` : '';
        origEl.textContent = `${log.detalhesObj?.ambiente?.processo || 'Local'}${pid} · ${log.ocorrencias || 1} ocorrência(s)${log.detalhesObj?.ultima_ocorrencia ? ' · Última: '+parseSqliteDate(log.detalhesObj.ultima_ocorrencia).toLocaleString('pt-BR') : ''}`;
      }

      const msgEl = document.getElementById('logModalMensagem');
      let mensagemCompleta = log.detalhesObj?.mensagem || log.detalhes || '--';
      if (msgEl) msgEl.textContent = mensagemCompleta;

      // Seção de Erro e Stack Trace
      const errSec = document.getElementById('logModalErrorSection');
      const stackPre = document.getElementById('logModalStackTrace');
      const errCodeEl = document.getElementById('logModalErrorCode');

      const erroObj = log.detalhesObj?.erro || (log.detalhesObj?.stack ? {stack:log.detalhesObj.stack} : null);
      const hasStack = log.hasStack;
      if (erroObj || hasStack || nivel === 'ERRO' || nivel === 'CRITICO') {
        if (errSec) errSec.classList.remove('hidden');
        if (errCodeEl) {
          errCodeEl.textContent = erroObj?.code ? `CODE: ${erroObj.code}` : (erroObj?.name || 'FALHA REGISTRADA');
        }
        if (stackPre) {
          stackPre.textContent = logStackText(erroObj);
        }
      } else {
        if (errSec) errSec.classList.add('hidden');
      }

      // Seção de Contexto e Parâmetros
      const ctxSec = document.getElementById('logModalContextSection');
      const ctxPre = document.getElementById('logModalContextJson');
      const contexto = {...(log.detalhesObj?.contexto || {}), ...(log.detalhesObj?.operacao ? {operacao:log.detalhesObj.operacao} : {}), ...(log.detalhesObj?.ultima_operacao ? {ultimaOperacao:log.detalhesObj.ultima_operacao,operacoesRecentes:log.detalhesObj.operacoes_recentes} : {})};
      if (contexto && (typeof contexto === 'object' ? Object.keys(contexto).length > 0 : String(contexto).trim().length > 0)) {
        if (ctxSec) ctxSec.classList.remove('hidden');
        if (ctxPre) {
          ctxPre.textContent = typeof contexto === 'object' ? JSON.stringify(contexto, null, 2) : String(contexto);
        }
      } else {
        if (ctxSec) ctxSec.classList.add('hidden');
      }

      // Seção de Ambiente
      const envSec = document.getElementById('logModalEnvSection');
      const envPlat = document.getElementById('logModalEnvPlatform');
      const envPid = document.getElementById('logModalEnvPid');
      const envHeap = document.getElementById('logModalEnvHeap');
      const ambiente = log.detalhesObj?.ambiente;

      if (ambiente) {
        if (envSec) envSec.classList.remove('hidden');
        if (envPlat) envPlat.textContent = `${ambiente.plataforma || 'win32'} (${ambiente.node_version ? 'Node ' + ambiente.node_version : ''})`;
        if (envPid) envPid.textContent = ambiente.processo_pid || '--';
        if (envHeap) envHeap.textContent = ambiente.memoria_heap_usada_mb ? `${ambiente.memoria_heap_usada_mb} MB` : '--';
        document.getElementById('logModalEnvVersion').textContent=ambiente.app_version || 'Não registrada';
        document.getElementById('logModalEnvElectron').textContent=ambiente.electron_version || 'Não registrada';
      } else {
        if (envSec) envSec.classList.add('hidden');
      }

      const btnCopiar = document.getElementById('btnCopiarDiagnosticoText');
      if (btnCopiar) btnCopiar.textContent = 'Copiar Diagnóstico Completo';

      const modal = document.getElementById('modalDetalhesLog');
      if (modal) modal.classList.remove('hidden');
    }

    function fecharModalInvestigarLog() {
      const modal = document.getElementById('modalDetalhesLog');
      if (modal) modal.classList.add('hidden');
      window._logSendoInvestigado = null;
    }

    function copiarDiagnosticoLogAtual() {
      const log = window._logSendoInvestigado;
      if (!log) return;

      const d = parseSqliteDate(log.criado_em);
      const dataFmt = isNaN(d) ? log.criado_em : d.toLocaleString('pt-BR');
      const erroObj = log.detalhesObj?.erro || (log.detalhesObj?.stack ? {stack:log.detalhesObj.stack} : null);
      const contexto = log.detalhesObj?.contexto;
      const ambiente = log.detalhesObj?.ambiente;

      const relatorioLinhas = [
        '======================================================',
        'RELATÓRIO DE DIAGNÓSTICO TÉCNICO - PDV SIMPLES',
        '======================================================',
        `ID DO REGISTRO: #${log.id}`,
        `DATA / HORA: ${dataFmt}`,
        `SEVERIDADE: ${log.nivel || 'INFO'}`,
        `MÓDULO: [${log.modulo || 'SISTEMA'}]`,
        `AÇÃO: ${log.acao || 'EVENTO'}`,
        `OPERADOR: ${logActorLabel(log)}`,
        `PROCESSO: ${log.detalhesObj?.ambiente?.processo || 'Local'}`,
        `OCORRÊNCIAS: ${log.ocorrencias || 1}`,
        '',
        'MENSAGEM:',
        log.detalhesObj?.mensagem || log.detalhes || '--',
        ''
      ];

      if (erroObj || log.nivel === 'ERRO' || log.nivel === 'CRITICO') {
        relatorioLinhas.push('------------------------------------------------------');
        relatorioLinhas.push('RASTREIO DE EXCEÇÃO (STACK TRACE):');
        if (erroObj?.name) relatorioLinhas.push(`Tipo: ${erroObj.name}`);
        if (erroObj?.code) relatorioLinhas.push(`Código: ${erroObj.code}`);
        relatorioLinhas.push('Stack:');
        relatorioLinhas.push(logStackText(erroObj));
        relatorioLinhas.push('');
      }

      if (contexto) {
        relatorioLinhas.push('------------------------------------------------------');
        relatorioLinhas.push('PARÂMETROS & CONTEXTO DA REQUISIÇÃO:');
        relatorioLinhas.push(typeof contexto === 'object' ? JSON.stringify(contexto, null, 2) : String(contexto));
        relatorioLinhas.push('');
      }

      if (ambiente) {
        relatorioLinhas.push('------------------------------------------------------');
        relatorioLinhas.push('AMBIENTE TÉCNICO:');
        relatorioLinhas.push(`Plataforma: ${ambiente.plataforma || 'win32'}`);
        relatorioLinhas.push(`PID: ${ambiente.processo_pid || '--'}`);
        relatorioLinhas.push(`Heap Usado: ${ambiente.memoria_heap_usada_mb ? ambiente.memoria_heap_usada_mb + ' MB' : '--'}`);
        relatorioLinhas.push(`Node: ${ambiente.node_version || '--'}`);
        relatorioLinhas.push(`Versão do programa: ${ambiente.app_version || 'Não registrada'}`);
        relatorioLinhas.push(`Electron: ${ambiente.electron_version || 'Não registrada'}`);
        relatorioLinhas.push('');
      }

      relatorioLinhas.push('======================================================');

      const textoFinal = relatorioLinhas.join('\n');
      navigator.clipboard.writeText(textoFinal).then(() => {
        const btn = document.getElementById('btnCopiarDiagnosticoText');
        if (btn) btn.textContent = '✓ Diagnóstico Copiado!';
        showToastNotification('✓ Diagnóstico técnico copiado para a área de transferência!');
        setTimeout(() => {
          if (btn) btn.textContent = 'Copiar Diagnóstico Completo';
        }, 2500);
      }).catch(err => {
        showToastNotification('Não foi possível copiar o relatório.', 'error');
      });
    }

    window.abrirModalInvestigarLog = abrirModalInvestigarLog;
    window.fecharModalInvestigarLog = fecharModalInvestigarLog;
    window.copiarDiagnosticoLogAtual = copiarDiagnosticoLogAtual;

    function limparLogsAntigosGerenciador() {
      showConfirmModal(
        'Deseja realmente limpar todos os registros de auditoria com mais de 30 dias para liberar espaço no banco de dados?',
        AppIcons.trash || AppIcons.alert,
        async () => {
          try {
            showToastNotification('Limpando registros antigos...');
            const token = authToken || localStorage.getItem('pdv_token');
            const res = await window.api.limparSystemLogs(30, token);
            if (res && res.sucesso) {
              showToastNotification(`✓ Limpeza concluída: ${res.registrosRemovidos || 0} registros removidos.`);
              carregarGerenciadorLogs();
            } else {
              throw new Error(res?.erro || 'Erro ao limpar logs');
            }
          } catch (err) {
            showToastNotification(err.message || 'Erro ao limpar logs.', 'error');
          }
        }
      );
    }

    async function carregarGerenciadorLicenca() {
      if (!window.api?.getLicencaInfo) return;
      try {
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.getLicencaInfo(token);
        if (!res || !res.sucesso || !res.licenca) return;
        const lic = res.licenca;
        const stEl = document.getElementById('licencaStatusText');
        if (stEl) stEl.textContent = `LICENÇA ${lic.status || 'ATIVA'}`;

        const tipoEl = document.getElementById('licencaTipoText');
        if (tipoEl) tipoEl.textContent = lic.tipo || 'Profissional Vitalícia';

        const chaveEl = document.getElementById('licencaChaveTag');
        if (chaveEl) chaveEl.textContent = lic.chave || 'PDV-PRO-2026-X89F-7K2M-991A';

        const titEl = document.getElementById('licencaTitularText');
        if (titEl) titEl.textContent = lic.titular || 'PDV Simples Phystems';

        const docEl = document.getElementById('licencaDocText');
        if (docEl) docEl.textContent = lic.documento || '12.345.678/0001-90';

        const valEl = document.getElementById('licencaValidadeText');
        if (valEl) valEl.textContent = lic.valida_ate || 'Vitalícia';

        const hwEl = document.getElementById('licencaHardwareIdText');
        if (hwEl) hwEl.textContent = lic.hardware_id || 'HW-PDV-9842-A1';
      } catch (err) {
        console.error('[LOAD_LICENSE_ERROR]', err);
      }
    }

    function copiarChaveLicenca() {
      const tag = document.getElementById('licencaChaveTag');
      if (!tag) return;
      navigator.clipboard.writeText(tag.textContent.trim()).then(() => {
        showToastNotification('Chave serial copiada para a área de transferência!');
      }).catch(() => {
        showToastNotification('Não foi possível copiar a chave automaticamente.', 'error');
      });
    }

    async function ativarNovaLicencaGerenciador() {
      const chave = document.getElementById('inputNovaChaveSerial')?.value.trim();
      const titular = document.getElementById('inputNovoTitularLicenca')?.value.trim();
      const doc = document.getElementById('inputNovoDocLicenca')?.value.trim();

      if (!chave) {
        showToastNotification('Informe a nova chave de licença serial.', 'error');
        return;
      }

      const btn = document.getElementById('btnAtivarLicenca');
      if (btn) btn.disabled = true;

      try {
        showToastNotification('Validando chave de licença...');
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.ativarLicenca({ chave, titular, documento: doc }, token);
        if (!res || !res.sucesso) throw new Error(res?.erro || 'Chave de licença inválida');

        showToastNotification('Chave de licença ativada com sucesso!');
        const inpChave = document.getElementById('inputNovaChaveSerial');
        if (inpChave) inpChave.value = '';
        const inpTit = document.getElementById('inputNovoTitularLicenca');
        if (inpTit) inpTit.value = '';
        const inpDoc = document.getElementById('inputNovoDocLicenca');
        if (inpDoc) inpDoc.value = '';
        carregarGerenciadorLicenca();
      } catch (err) {
        console.error('[ACTIVATE_LICENSE_ERROR]', err);
        showToastNotification(err.message || 'Erro ao ativar licença.', 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    function carregarGerenciadorSeguranca() {
      carregarGerenciadorDiagnostico();
    }

    async function atualizarSenhaMestreGerenciador(e) {
      if (e) e.preventDefault();
      const senhaAtual = document.getElementById('masterSenhaAtual')?.value;
      const novaSenha = document.getElementById('masterNovaSenha')?.value;
      const confirmaSenha = document.getElementById('masterConfirmaSenha')?.value;

      if (!senhaAtual || !novaSenha) {
        showToastNotification('Preencha a senha atual e a nova senha.', 'error');
        return;
      }
      if (novaSenha.length < 6) {
        showToastNotification('A nova senha mestre deve ter pelo menos 6 caracteres.', 'error');
        return;
      }
      if (novaSenha !== confirmaSenha) {
        showToastNotification('A confirmação não coincide com a nova senha digitada.', 'error');
        return;
      }

      const btn = document.getElementById('btnSalvarSenhaMaster');
      if (btn) btn.disabled = true;

      try {
        showToastNotification('Atualizando senha mestre...');
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.updateSenhaGerenciador({ senhaAtual, novaSenha }, token);
        if (!res || !res.sucesso) throw new Error(res?.erro || 'Erro ao alterar senha mestre');

        showToastNotification('Senha mestre do Gerenciador de Sistema atualizada com sucesso!');
        const curPass = document.getElementById('masterSenhaAtual');
        if (curPass) curPass.value = '';
        const newPass = document.getElementById('masterNovaSenha');
        if (newPass) newPass.value = '';
        const confPass = document.getElementById('masterConfirmaSenha');
        if (confPass) confPass.value = '';
      } catch (err) {
        console.error('[UPDATE_MASTER_PASSWORD_ERROR]', err);
        showToastNotification(err.message || 'Erro ao atualizar senha mestre.', 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    async function carregarGerenciadorDiagnostico() {
      if (!window.api?.getSystemDiagnostics) return;
      try {
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.getSystemDiagnostics(token);
        if (!res || !res.sucesso || !res.diagnostico) return;
        const d = res.diagnostico;

        const sizeEl = document.getElementById('diagDbSize');
        if (sizeEl) sizeEl.textContent = `${d.dbSizeMb || 0} MB`;

        const integEl = document.getElementById('diagIntegrity');
        if (integEl) integEl.textContent = (d.integrityCheck || 'ok').toUpperCase();

        const venEl = document.getElementById('diagVendasCount');
        if (venEl) venEl.textContent = d.contadores?.vendas || 0;

        const prodEl = document.getElementById('diagProdutosCount');
        if (prodEl) prodEl.textContent = d.contadores?.produtos || 0;

        if (d.ambiente) {
          const platEl = document.getElementById('diagPlatform');
          if (platEl) platEl.textContent = `${d.ambiente.platform} (${d.ambiente.arch})`;

          const pidEl = document.getElementById('diagPid');
          if (pidEl) pidEl.textContent = d.ambiente.pid || '--';

          const nodeEl = document.getElementById('diagNode');
          if (nodeEl) nodeEl.textContent = d.ambiente.nodeVersion || '--';
        }
      } catch (err) {
        console.error('[LOAD_DIAGNOSTICS_ERROR]', err);
      }
    }

    // ============================================================================
    // MÓDULO DE ATUALIZAÇÕES INCREMENTAIS & PATCHES (ZERO DATA LOSS)
    // ============================================================================
    let _currentSelectedPatchPath = null;
    let _currentInspectedPatchInfo = null;

    async function carregarGerenciadorPatches() {
      try {
        const versionEl = document.getElementById('patchCurrentVersionDisplay');
        const dateEl = document.getElementById('patchLastAppliedDateDisplay');
        const tbody = document.getElementById('patchHistoryTableBody');

        const token = authToken || localStorage.getItem('pdv_token');
        let res = null;
        if (window.api?.getPatchHistorico) {
          res = await window.api.getPatchHistorico(token);
        }

        const data = res?.dados || { version: '1.0.0', history: [] };
        if (versionEl) versionEl.textContent = `v${data.version || '1.0.0'}`;
        if (dateEl) {
          dateEl.textContent = data.lastPatchDate ? `Último patch em ${new Date(data.lastPatchDate).toLocaleString('pt-BR')}` : 'Versão original instalada';
        }

        // Carrega configurações de atualização online do GitHub
        await carregarConfiguracaoAtualizacaoOnline();

        if (tbody) {
          const list = data.history || [];
          if (list.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" style="padding: 24px; text-align: center; color: var(--text-muted);">Nenhum patch instalado ainda. O sistema está rodando a versão base.</td></tr>`;
          } else {
            tbody.innerHTML = list.map(item => `
              <tr style="border-bottom: 1px solid var(--border-color);">
                <td style="padding: 10px; font-weight: 700; color: var(--primary-rose);"><span style="background: var(--primary-rose-light); padding: 2px 8px; border-radius: 6px;">v${item.versao}</span></td>
                <td style="padding: 10px; font-family: monospace; font-size: 11.5px; color: var(--text-muted);">${item.patch_id}</td>
                <td style="padding: 10px; color: var(--text-main); font-weight: 500;">${escapeHtml(item.descricao || 'Patch de atualização')}</td>
                <td style="padding: 10px; color: var(--text-muted);">${item.arquivos_modificados} arquivos</td>
                <td style="padding: 10px; color: var(--text-muted);">${item.aplicado_em ? new Date(item.aplicado_em).toLocaleString('pt-BR') : '--'}</td>
                <td style="padding: 10px;">
                  <span style="font-size: 11.5px; font-weight: 700; color: ${item.sucesso ? '#16a34a' : '#dc2626'};">
                    ${item.sucesso ? '✓ Aplicado' : '✕ Falha'}
                  </span>
                </td>
              </tr>
            `).join('');
          }
        }
      } catch (err) {
        console.error('[CARREGAR_PATCHES_ERRO]', err);
      }
    }

    async function selecionarEInspecionarPatch() {
      try {
        if (!window.api?.selecionarArquivoPatch) {
          showToastNotification('Gerenciador de patches não suportado neste ambiente.', 'warning');
          return;
        }

        const res = await window.api.selecionarArquivoPatch();
        if (res.cancelado || !res.sucesso) return;

        _currentSelectedPatchPath = res.caminho;
        _currentInspectedPatchInfo = res.info;

        const fnEl = document.getElementById('patchSelectedFilename');
        if (fnEl) {
          const name = res.caminho.split(/[/\\]/).pop();
          fnEl.textContent = `Arquivo: ${name}`;
          fnEl.style.color = 'var(--text-main)';
          fnEl.style.fontWeight = '700';
        }

        const box = document.getElementById('patchInspectionBox');
        if (box) box.classList.remove('hidden');

        document.getElementById('inspectPatchIdTitle').textContent = res.info.patchId || 'Patch Verificado';
        document.getElementById('inspectPatchVersionBadge').textContent = `v${res.info.version}`;
        document.getElementById('inspectPatchDescription').textContent = res.info.description;
        document.getElementById('inspectPatchFilesCount').textContent = `${res.info.arquivosCount} arquivos de código`;
        document.getElementById('inspectPatchSize').textContent = res.info.tamanhoFormatado;

        showToastNotification(`Pacote de atualização v${res.info.version} inspecionado e pronto para instalar!`);
      } catch (err) {
        console.error('[INSPECIONAR_PATCH_ERRO]', err);
        showToastNotification(err.message || 'Erro ao inspecionar patch.', 'error');
      }
    }

    async function confirmarEAplicarPatch() {
      if (!_currentSelectedPatchPath) {
        showToastNotification('Selecione primeiro um arquivo de patch.', 'warning');
        return;
      }

      const btn = document.getElementById('btnConfirmarAplicarPatch');
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<span>${AppIcons.clock} Instalando atualização e gerando backup...</span>`;
      }

      try {
        const token = authToken || localStorage.getItem('pdv_token');
        showToastNotification('Criando backup preventivo do SQLite e aplicando patch...');
        
        const res = await window.api.aplicarPatch(_currentSelectedPatchPath, token);
        if (!res || !res.sucesso) {
          throw new Error(res?.erro || 'Falha ao aplicar patch.');
        }

        showToastNotification(`Patch v${res.versao} instalado com sucesso! Seus dados e configurações estão 100% seguros.`);
        
        await carregarGerenciadorPatches();

        // Diálogo para reiniciar aplicação
        showConfirmModal(`A atualização para a versão v${res.versao} foi concluída com sucesso!\n\nSeu banco de dados e tema personalizado foram preservados.\n\nDeseja reiniciar o sistema agora para carregar as alterações?`, AppIcons.refresh, () => {
          if (window.api?.reiniciarApp) {
            window.api.reiniciarApp();
          } else {
            window.location.reload();
          }
        }, 'Reiniciar');
      } catch (err) {
        console.error('[APLICAR_PATCH_ERRO]', err);
        showToastNotification(err.message || 'Erro ao aplicar patch.', 'error');
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = `<svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> <span>Instalar Atualização e Reiniciar com Segurança</span>`;
        }
      }
    }

    async function gerarNovoPatchPacote() {
      const versao = document.getElementById('inputPatchVersionTarget')?.value.trim() || '1.1.0';
      const descricao = document.getElementById('inputPatchDescTarget')?.value.trim() || 'Atualização incremental de código';

      const btn = document.getElementById('btnGerarPatchPacote');
      if (btn) btn.disabled = true;

      try {
        showToastNotification(`Empacotando patch v${versao}...`);
        const token = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.gerarPatch({ version: versao, description: descricao }, token);
        if (!res || !res.sucesso) {
          throw new Error(res?.erro || 'Erro ao gerar patch');
        }

        showToastNotification(`Pacote .phypatch (${res.tamanhoFormatado}) gerado com sucesso em dist/patches!`);
        showMessageModal(`Pacote de atualização gerado com sucesso!\n\nArquivo: ${res.outputPath}\nTamanho: ${res.tamanhoFormatado}\nArquivos incluídos: ${res.arquivosCount}\n\nVocê pode distribuir este arquivo aos clientes para atualizações leves e seguras.`);
      } catch (err) {
        console.error('[GERAR_PATCH_ERRO]', err);
        showToastNotification(err.message || 'Erro ao gerar pacote de patch.', 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    // ============================================================================
    // MÓDULO DE ATUALIZAÇÕES ONLINE VIA GITHUB RELEASES
    // ============================================================================
    window._latestAvailableUpdateAsset = null;
    window._latestAvailableUpdateInfo = null;
    window._lastOnlineUpdateConfig = null;

    function aplicarUiTokenGithubConfig(config = {}) {
      window._lastOnlineUpdateConfig = config;
      const tokenInput = document.getElementById('inputGithubToken');
      const hiddenBox = document.getElementById('githubTokenHiddenStatus');
      const statusText = document.getElementById('githubTokenStatusText');
      const inputWrap = document.getElementById('githubTokenInputWrap');
      const btnClear = document.getElementById('btnClearGithubTokenOverride');
      const btnCancel = document.getElementById('btnCancelGithubTokenOverride');

      if (tokenInput) tokenInput.value = '';
      const hasConfiguredAuth = Boolean(config.hasCustomToken || config.hasBundledToken || config.tokenConfigured);

      if (hasConfiguredAuth && hiddenBox && inputWrap) {
        hiddenBox.classList.remove('hidden');
        inputWrap.classList.add('hidden');
        if (statusText) {
          if (config.hasCustomToken) {
            statusText.textContent = 'Token personalizado salvo (oculto)';
          } else if (config.hasBundledToken) {
            statusText.textContent = 'Autenticação somente leitura integrada (oculta)';
          } else {
            statusText.textContent = 'Autenticação de ambiente ativa (oculta)';
          }
        }
        if (btnClear) btnClear.classList.toggle('hidden', !config.hasCustomToken);
        if (btnCancel) btnCancel.classList.remove('hidden');
      } else {
        if (hiddenBox) hiddenBox.classList.add('hidden');
        if (inputWrap) inputWrap.classList.remove('hidden');
        if (btnClear) btnClear.classList.add('hidden');
        if (btnCancel) btnCancel.classList.add('hidden');
      }
    }

    function alternarEdicaoTokenGithub(editing) {
      const tokenInput = document.getElementById('inputGithubToken');
      const hiddenBox = document.getElementById('githubTokenHiddenStatus');
      const inputWrap = document.getElementById('githubTokenInputWrap');
      const btnCancel = document.getElementById('btnCancelGithubTokenOverride');

      if (editing) {
        if (hiddenBox) hiddenBox.classList.add('hidden');
        if (inputWrap) inputWrap.classList.remove('hidden');
        if (btnCancel) btnCancel.classList.remove('hidden');
        if (tokenInput) {
          tokenInput.value = '';
          tokenInput.focus();
        }
      } else {
        aplicarUiTokenGithubConfig(window._lastOnlineUpdateConfig || {});
      }
    }

    async function limparTokenPersonalizadoGithub() {
      try {
        if (!window.api?.salvarConfigAtualizacaoOnline) return;
        const authTokenVal = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.salvarConfigAtualizacaoOnline({ clearCustomToken: true }, authTokenVal);
        if (res?.sucesso) {
          aplicarUiTokenGithubConfig(res.config || {});
          showToastNotification('Token personalizado removido.');
        }
      } catch (err) {
        console.error('[LIMPAR_TOKEN_GITHUB_ERRO]', err);
        showToastNotification(err.message || 'Erro ao remover token personalizado.', 'error');
      }
    }

    async function carregarConfiguracaoAtualizacaoOnline() {
      try {
        if (!window.api?.getConfigAtualizacaoOnline) return;
        const res = await window.api.getConfigAtualizacaoOnline();
        const config = res?.config || {};

        const repoInput = document.getElementById('inputGithubRepo');
        const chkAuto = document.getElementById('chkAutoCheckUpdates');
        const lastCheckEl = document.getElementById('onlineUpdateLastCheckText');

        if (repoInput && config.githubRepo) repoInput.value = config.githubRepo;
        aplicarUiTokenGithubConfig(config);
        if (chkAuto) chkAuto.checked = config.autoCheckOnStartup !== false;

        if (lastCheckEl) {
          if (config.lastCheckAt) {
            const dt = new Date(config.lastCheckAt).toLocaleString('pt-BR');
            const st = config.lastCheckStatus || '';
            lastCheckEl.textContent = `Última verificação: ${dt} (${st})`;
          } else {
            lastCheckEl.textContent = 'Última verificação: Nenhuma realizada ainda';
          }
        }
      } catch (err) {
        console.error('[CARREGAR_CONFIG_UPDATE_ERRO]', err);
      }
    }

    async function salvarConfiguracaoAtualizacaoOnline() {
      try {
        if (!window.api?.salvarConfigAtualizacaoOnline) return;
        const repo = document.getElementById('inputGithubRepo')?.value.trim() || 'philipemarcel/Sistema-PDV-Simples';
        const token = document.getElementById('inputGithubToken')?.value.trim() || '';
        const autoCheck = document.getElementById('chkAutoCheckUpdates')?.checked ?? true;

        const payload = {
          githubRepo: repo,
          autoCheckOnStartup: autoCheck
        };
        if (token) {
          payload.githubToken = token;
        }

        const authTokenVal = authToken || localStorage.getItem('pdv_token');
        const res = await window.api.salvarConfigAtualizacaoOnline(payload, authTokenVal);

        if (res?.sucesso) {
          aplicarUiTokenGithubConfig(res.config || {});
          showToastNotification('Configurações de atualização do GitHub salvas com sucesso!');
        }
      } catch (err) {
        console.error('[SALVAR_CONFIG_UPDATE_ERRO]', err);
        showToastNotification(err.message || 'Erro ao salvar configurações do GitHub.', 'error');
      }
    }

    async function verificarAtualizacoesOnlineManual() {
      const btn = document.getElementById('btnCheckOnlineUpdate');
      const btnText = document.getElementById('btnCheckOnlineUpdateText');
      const cardAvailable = document.getElementById('onlineUpdateAvailableCard');
      const msgUpToDate = document.getElementById('onlineUpdateUpToDateMsg');

      if (btn) btn.disabled = true;
      if (btnText) btnText.textContent = 'Consultando GitHub...';
      if (cardAvailable) cardAvailable.classList.add('hidden');
      if (msgUpToDate) msgUpToDate.classList.add('hidden');

      try {
        showToastNotification('Conectando ao GitHub para verificar atualizações...');
        const repo = document.getElementById('inputGithubRepo')?.value.trim();
        const token = document.getElementById('inputGithubToken')?.value.trim() || '';

        const res = await window.api.verificarAtualizacoesOnline({
          repo,
          ...(token ? { token } : {})
        });

        if (!res || !res.sucesso) {
          throw new Error(res?.erro || 'Falha ao consultar releases no GitHub.');
        }

        await carregarConfiguracaoAtualizacaoOnline();

        if (res.hasUpdate) {
          window._latestAvailableUpdateInfo = res;
          window._latestAvailableUpdateAsset = res.asset;

          if (cardAvailable) {
            cardAvailable.classList.remove('hidden');
            const vBadge = document.getElementById('onlineUpdateVersionBadge');
            const rTitle = document.getElementById('onlineUpdateReleaseTitle');
            const cLog = document.getElementById('onlineUpdateChangelog');
            const aName = document.getElementById('onlineUpdateAssetName');
            const aSize = document.getElementById('onlineUpdateAssetSize');

            if (vBadge) vBadge.textContent = `v${res.latestVersion}`;
            if (rTitle) rTitle.textContent = res.releaseName;
            if (cLog) cLog.textContent = res.releaseNotes;
            if (aName) aName.textContent = res.asset?.name || 'Pacote de atualização';
            if (aSize) aSize.textContent = res.asset?.sizeFormatted || '--';
          }

          showToastNotification(`Nova versão v${res.latestVersion} disponível no GitHub!`);
        } else {
          if (msgUpToDate) msgUpToDate.classList.remove('hidden');
          if (res.aviso) {
            showToastNotification(res.aviso, 'info', 6000);
          } else {
            showToastNotification('O sistema já está rodando a versão mais recente.', 'info');
          }
        }
      } catch (err) {
        console.error('[VERIFICAR_UPDATE_ONLINE_ERRO]', err);
        showToastNotification(err.message || 'Erro ao verificar atualizações online.', 'error');
      } finally {
        if (btn) btn.disabled = false;
        if (btnText) btnText.textContent = 'Verificar Atualizações no GitHub';
      }
    }

    async function iniciarDownloadEAtualizacaoOnline() {
      const asset = window._latestAvailableUpdateAsset;
      if (!asset) {
        showToastNotification('Nenhum pacote de atualização disponível para download.', 'warning');
        return;
      }

      const btn = document.getElementById('btnDownloadOnlineUpdate');
      const progressBox = document.getElementById('onlineUpdateProgressBox');
      const progressBar = document.getElementById('onlineUpdateProgressBar');
      const progressPercent = document.getElementById('onlineUpdateProgressPercent');
      const progressLabel = document.getElementById('onlineUpdateProgressLabel');

      if (btn) btn.disabled = true;
      if (progressBox) progressBox.classList.remove('hidden');

      let unsubProgress = null;
      if (window.api?.onUpdateDownloadProgress) {
        unsubProgress = window.api.onUpdateDownloadProgress((p) => {
          if (progressBar) progressBar.style.width = `${p.percent}%`;
          if (progressPercent) progressPercent.textContent = `${p.percent}%`;
          if (progressLabel) progressLabel.textContent = `Baixando atualização... ${p.percent}%`;
        });
      }

      try {
        showToastNotification(`Iniciando download do pacote ${asset.name}...`);
        const dlRes = await window.api.baixarAtualizacaoOnline(asset);

        if (!dlRes || !dlRes.sucesso) {
          throw new Error(dlRes?.erro || 'Falha no download da atualização.');
        }

        if (progressLabel) progressLabel.textContent = 'Download concluído! Aplicando atualização...';
        showToastNotification('Download concluído! Aplicando atualização com backup preventivo...');

        const token = authToken || localStorage.getItem('pdv_token');
        const applyRes = await window.api.aplicarAtualizacaoOnline(dlRes.filePath, token);

        if (!applyRes || !applyRes.sucesso) {
          throw new Error(applyRes?.erro || 'Falha ao aplicar atualização baixada.');
        }

        showToastNotification(`Atualização para v${applyRes.versao || 'mais recente'} instalada com sucesso!`);
        await carregarGerenciadorPatches();

        showConfirmModal(
          `A atualização foi instalada com sucesso!\n\nSeus dados, produtos, vendas e tema estão 100% seguros.\n\nDeseja reiniciar o sistema agora para carregar as novas funcionalidades?`,
          AppIcons.refresh,
          () => {
            if (window.api?.reiniciarApp) window.api.reiniciarApp();
            else window.location.reload();
          },
          'Reiniciar Agora'
        );
      } catch (err) {
        console.error('[DOWNLOAD_ATUALIZACAO_ERRO]', err);
        showToastNotification(err.message || 'Erro ao baixar ou aplicar atualização.', 'error');
      } finally {
        if (typeof unsubProgress === 'function') unsubProgress();
        if (btn) btn.disabled = false;
        if (progressBox) progressBox.classList.add('hidden');
      }
    }

    function abrirModalAtualizacaoOnline(info) {
      if (!info) return;
      window._latestAvailableUpdateInfo = info;
      window._latestAvailableUpdateAsset = info.asset;

      const modal = document.getElementById('modalAtualizacaoOnline');
      if (!modal) return;

      const titleEl = document.getElementById('modalOnlineUpdateTitle');
      const badgeEl = document.getElementById('modalOnlineUpdateVersionBadge');
      const notesEl = document.getElementById('modalOnlineUpdateNotes');
      const nameEl = document.getElementById('modalOnlineUpdateAssetName');
      const sizeEl = document.getElementById('modalOnlineUpdateAssetSize');

      if (titleEl) titleEl.textContent = info.releaseName || 'Nova Versão Disponível';
      if (badgeEl) badgeEl.textContent = `v${info.latestVersion}`;
      if (notesEl) notesEl.textContent = info.releaseNotes || 'Sem notas detalhadas.';
      if (nameEl) nameEl.textContent = info.asset?.name || 'Pacote de Atualização';
      if (sizeEl) sizeEl.textContent = info.asset?.sizeFormatted || '--';

      const progressBox = document.getElementById('modalOnlineUpdateProgressContainer');
      if (progressBox) progressBox.classList.add('hidden');

      const btn = document.getElementById('btnModalBaixarEInstalarUpdate');
      if (btn) btn.disabled = false;

      modal.classList.remove('hidden');
      modal.style.display = 'flex';
    }

    function fecharModalAtualizacaoOnline() {
      const modal = document.getElementById('modalAtualizacaoOnline');
      if (modal) {
        modal.classList.add('hidden');
        modal.style.display = 'none';
      }
    }

    async function executarDownloadEAtualizacaoOnline() {
      const asset = window._latestAvailableUpdateAsset;
      if (!asset) {
        showToastNotification('Nenhum ativo de atualização selecionado.', 'warning');
        return;
      }

      const btn = document.getElementById('btnModalBaixarEInstalarUpdate');
      const btnText = document.getElementById('btnModalBaixarEInstalarText');
      const progressBox = document.getElementById('modalOnlineUpdateProgressContainer');
      const progressBar = document.getElementById('modalOnlineUpdateProgressBar');
      const progressPercent = document.getElementById('modalOnlineUpdateProgressPercent');
      const progressLabel = document.getElementById('modalOnlineUpdateProgressLabel');

      if (btn) btn.disabled = true;
      if (btnText) btnText.textContent = 'Baixando...';
      if (progressBox) progressBox.classList.remove('hidden');

      let unsubProgress = null;
      if (window.api?.onUpdateDownloadProgress) {
        unsubProgress = window.api.onUpdateDownloadProgress((p) => {
          if (progressBar) progressBar.style.width = `${p.percent}%`;
          if (progressPercent) progressPercent.textContent = `${p.percent}%`;
          if (progressLabel) progressLabel.textContent = `Baixando... ${p.percent}%`;
        });
      }

      try {
        const dlRes = await window.api.baixarAtualizacaoOnline(asset);
        if (!dlRes?.sucesso) throw new Error(dlRes?.erro || 'Falha no download da atualização.');

        if (progressLabel) progressLabel.textContent = 'Aplicando atualização no banco e arquivos...';
        const token = authToken || localStorage.getItem('pdv_token');
        const applyRes = await window.api.aplicarAtualizacaoOnline(dlRes.filePath, token);
        if (!applyRes?.sucesso) throw new Error(applyRes?.erro || 'Falha ao aplicar atualização.');

        fecharModalAtualizacaoOnline();
        showConfirmModal(
          `A versão v${applyRes.versao || 'nova'} foi instalada com sucesso!\n\nDeseja reiniciar o sistema agora para concluir a aplicação?`,
          AppIcons.refresh,
          () => {
            if (window.api?.reiniciarApp) window.api.reiniciarApp();
            else window.location.reload();
          },
          'Reiniciar Agora'
        );
      } catch (err) {
        console.error('[MODAL_DOWNLOAD_UPDATE_ERRO]', err);
        showToastNotification(err.message || 'Erro ao aplicar atualização.', 'error');
      } finally {
        if (typeof unsubProgress === 'function') unsubProgress();
        if (btn) btn.disabled = false;
        if (btnText) btnText.textContent = 'Baixar e Atualizar Agora';
        if (progressBox) progressBox.classList.add('hidden');
      }
    }

    // ============================================================================
    // EXPOSIÇÃO GLOBAL E EVENT LISTENERS DO GERENCIADOR DE SISTEMA
    // ============================================================================
    window.openModal = openModal;
    window.abrirModalLoginGerenciador = abrirModalLoginGerenciador;
    window.fecharModalLoginGerenciador = fecharModalLoginGerenciador;
    window.executarLoginGerenciador = executarLoginGerenciador;
    window.switchGerenciadorSubTab = switchGerenciadorSubTab;
    window.carregarGerenciadorBackup = carregarGerenciadorBackup;
    window.salvarGerenciadorBackup = salvarGerenciadorBackup;
    window.selecionarPastaDestinoGerenciador = selecionarPastaDestinoGerenciador;
    window.abrirPastaBackupGerenciador = abrirPastaBackupGerenciador;
    window.dispararBackupTesteGerenciador = dispararBackupTesteGerenciador;
    window.filtrarLogsBuscaDebounce = filtrarLogsBuscaDebounce;
    window.carregarGerenciadorLogs = carregarGerenciadorLogs;
    window.limparLogsAntigosGerenciador = limparLogsAntigosGerenciador;
    window.carregarGerenciadorLicenca = carregarGerenciadorLicenca;
    window.copiarChaveLicenca = copiarChaveLicenca;
    window.ativarNovaLicencaGerenciador = ativarNovaLicencaGerenciador;
    window.carregarGerenciadorSeguranca = carregarGerenciadorSeguranca;
    window.atualizarSenhaMestreGerenciador = atualizarSenhaMestreGerenciador;
    window.carregarGerenciadorDiagnostico = carregarGerenciadorDiagnostico;
    window.carregarGerenciadorPatches = carregarGerenciadorPatches;
    window.selecionarEInspecionarPatch = selecionarEInspecionarPatch;
    window.confirmarEAplicarPatch = confirmarEAplicarPatch;
    window.gerarNovoPatchPacote = gerarNovoPatchPacote;

    // Atualizações Online via GitHub Releases
    window.carregarConfiguracaoAtualizacaoOnline = carregarConfiguracaoAtualizacaoOnline;
    window.salvarConfiguracaoAtualizacaoOnline = salvarConfiguracaoAtualizacaoOnline;
    window.verificarAtualizacoesOnlineManual = verificarAtualizacoesOnlineManual;
    window.alternarEdicaoTokenGithub = alternarEdicaoTokenGithub;
    window.limparTokenPersonalizadoGithub = limparTokenPersonalizadoGithub;
    window.iniciarDownloadEAtualizacaoOnline = iniciarDownloadEAtualizacaoOnline;
    window.abrirModalAtualizacaoOnline = abrirModalAtualizacaoOnline;
    window.fecharModalAtualizacaoOnline = fecharModalAtualizacaoOnline;
    window.executarDownloadEAtualizacaoOnline = executarDownloadEAtualizacaoOnline;

    // Funções de Personalização Visual
    window.salvarPersonalizacaoVisual = salvarPersonalizacaoVisual;
    window.restaurarTemaFabricaPrompt = restaurarTemaFabricaPrompt;
    window.selecionarEUploadaLogo = selecionarEUploadaLogo;
    window.restaurarLogoPadrao = restaurarLogoPadrao;
    window.selecionarEUploadaLoginBg = selecionarEUploadaLoginBg;
    window.restaurarLoginBgPadrao = restaurarLoginBgPadrao;
    window.autoCalibrarContrasteWCAG = autoCalibrarContrasteWCAG;
    window.aplicarTemaSugeridoLogo = aplicarTemaSugeridoLogo;
    window.aplicarPresetTema = aplicarPresetTema;
    window.selecionarCorExtraida = selecionarCorExtraida;
    window.onCustomizerFieldChange = onCustomizerFieldChange;
    window.onCustomizerHexInputChange = onCustomizerHexInputChange;
    window.onCustomizerColorPickerChange = onCustomizerColorPickerChange;
    window.renderCustomizacaoView = renderCustomizacaoView;
    window.applyThemeToUI = applyThemeToUI;
    window.loadAndApplyCustomTheme = loadAndApplyCustomTheme;
    window.renderPresetsGrid = renderPresetsGrid;
    window.renderExtractedSwatches = renderExtractedSwatches;
    window.updateWcagBadge = updateWcagBadge;
    window.updateLiveMockup = updateLiveMockup;

    // Inicialização robusta e listeners do Modal de Acesso Master
    function initGerenciadorModalListeners() {
      const btnOpen = document.getElementById('btnOpenModalLoginGerenciador');
      if (btnOpen) {
        btnOpen.addEventListener('click', (e) => {
          e.preventDefault();
          abrirModalLoginGerenciador();
        });
      }

      document.querySelectorAll('.brand-secret-trigger').forEach(el => {
        el.addEventListener('click', (e) => {
          e.preventDefault();
          abrirModalLoginGerenciador();
        });
      });

      const form = document.getElementById('gerenciadorLoginForm');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          executarLoginGerenciador(e);
        });
      }

      window.addEventListener('keydown', (e) => {
        // Atalho discreto mestre: Ctrl + Shift + G abre o gerenciador de sistema
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'G' || e.key === 'g')) {
          e.preventDefault();
          abrirModalLoginGerenciador();
        }
      });

      // Listener para aviso silencioso de atualizações disponíveis ao iniciar
      if (window.api?.onUpdateAvailable) {
        window.api.onUpdateAvailable((info) => {
          if (!info || !info.hasUpdate) return;
          showToast(`Nova versão v${info.latestVersion} disponível no GitHub!`, 'info', 8000, 'Atualização Disponível');
          abrirModalAtualizacaoOnline(info);
        });
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initGerenciadorModalListeners);
    } else {
      initGerenciadorModalListeners();
    }

    window.selectPaymentMethod = selectPaymentMethod;
    window.updateCheckoutCalculations = updateCheckoutCalculations;
    window.updateMultiploCalculations = updateMultiploCalculations;