    async function executarGerarBackup() {
      const btn = document.getElementById('btnGerarBackup');
      const btnText = document.getElementById('btnGerarBackupText');
      const statusBox = document.getElementById('backupStatusGerar');

      statusBox.className = 'alert-banner hidden';
      btn.disabled = true;
      btnText.textContent = 'Gerando backup... Aguarde';

      try {
        const token = localStorage.getItem('pdv_token');
        const res = await window.api.gerarBackup(token);
        if (res.cancelado) {
          btn.disabled = false;
          btnText.textContent = 'Gerar Backup Agora';
          return;
        }
        if (!res.sucesso) {
          throw new Error(res.erro || 'Falha ao gerar backup.');
        }

        const tamMb = (res.tamanho / (1024 * 1024)).toFixed(2);
        const stats = res.manifesto?.stats || {};

        statusBox.className = 'alert-banner alert-success';
        statusBox.innerHTML = `
          <strong><svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> Cópia de segurança gerada com sucesso!</strong><br>
          <div style="font-size: 13px; margin-top: 4px; line-height: 1.5;">
            Local: <strong>${res.caminho}</strong><br>
            Tamanho do arquivo: <strong>${tamMb} MB</strong><br>
            Produtos: <strong>${stats.produtos ?? 0}</strong> • Vendas: <strong>${stats.vendas ?? 0}</strong> • Fotos: <strong>${stats.imagens ?? 0}</strong>
          </div>
        `;
        statusBox.classList.remove('hidden');
      } catch (err) {
        statusBox.className = 'alert-banner alert-error';
        statusBox.textContent = 'Erro ao gerar backup: ' + err.message;
        statusBox.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btnText.textContent = 'Gerar Backup Agora';
      }
    }

    async function executarRestaurarBackup() {
      const btn = document.getElementById('btnRestaurarBackup');
      const btnText = document.getElementById('btnRestaurarBackupText');
      const statusBox = document.getElementById('backupStatusRestaurar');

      showConfirmModal('Deseja realmente restaurar um backup dos dados?\n\nEsta operação substituirá integralmente os dados do banco atual e as fotos dos produtos pelo conteúdo do arquivo de backup selecionado.', AppIcons.alert, async () => {
        statusBox.className = 'alert-banner hidden';
        btn.disabled = true;
        btnText.textContent = 'Restaurando dados... Aguarde';

        try {
          const token = localStorage.getItem('pdv_token');
          const res = await window.api.restaurarBackup(token);

          if (res.cancelado) {
            btn.disabled = false;
            btnText.textContent = 'Selecionar Arquivo & Restaurar';
            return;
          }
          if (!res.sucesso) {
            throw new Error(res.erro || 'Falha ao restaurar backup.');
          }

          const stats = res.manifesto?.stats || {};
          statusBox.className = 'alert-banner alert-success';
          statusBox.innerHTML = `
            <strong><svg class="ui-icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg> Cópia de segurança restaurada com sucesso!</strong><br>
            <div style="font-size: 13px; margin-top: 4px; line-height: 1.5;">
              Produtos: <strong>${stats.produtos ?? '-'}</strong> • Vendas: <strong>${stats.vendas ?? '-'}</strong> • Fotos: <strong>${stats.imagens ?? '-'}</strong><br>
              <em>Reiniciando a interface do sistema...</em>
            </div>
          `;
          statusBox.classList.remove('hidden');

          setTimeout(() => {
            window.location.reload();
          }, 1500);

        } catch (err) {
          statusBox.className = 'alert-banner alert-error';
          statusBox.textContent = 'Erro ao restaurar backup: ' + err.message;
          statusBox.classList.remove('hidden');
          btn.disabled = false;
          btnText.textContent = 'Selecionar Arquivo & Restaurar';
        }
      }, 'Sim, Restaurar Backup', 'btn-modal-confirm');
    }


    // ==========================================
    // ROTINAS DE BACKUP AUTOMÁTICO (3H & FECHAMENTO)
    // ==========================================
    function canManageBackups() {
      return Boolean(
        typeof currentUser !== 'undefined'
        && currentUser
        && (currentUser.cargo === 'ADMIN' || currentUser.cargo === 'GERENCIADOR')
      );
    }

    async function loadAutoBackupData() {
      if (!canManageBackups()) return;
      await Promise.all([
        loadAutoBackupStatus(),
        carregarListaBackupsAutomaticos()
      ]);
    }

    async function loadAutoBackupStatus() {
      if (!canManageBackups()) return;
      try {
        const token = localStorage.getItem('pdv_token');
        if (!window.api || !window.api.getAutoBackupStatus) return;
        const res = await window.api.getAutoBackupStatus(token);
        if (!res || !res.sucesso) return;

        // Atualiza campo de pasta
        const inputPath = document.getElementById('inputAutoBackupPath');
        if (inputPath) inputPath.value = res.pastaDestino || '';

        const badgeType = document.getElementById('autoBackupDirTypeBadge');
        const btnReset = document.getElementById('btnResetAutoBackupDir');
        if (badgeType) {
          if (res.isCustomDir) {
            badgeType.textContent = 'Pasta Customizada';
            badgeType.style.background = '#fef3c7';
            badgeType.style.color = '#92400e';
          } else {
            badgeType.textContent = 'Pasta Padrão';
            badgeType.style.background = '#e2e8f0';
            badgeType.style.color = 'var(--text-muted)';
          }
        }
        if (btnReset) {
          btnReset.style.display = res.isCustomDir ? 'inline-flex' : 'none';
        }

        // Atualiza KPIs
        const elData = document.getElementById('kpiAutoBackupUltimaData');
        const elTipo = document.getElementById('kpiAutoBackupUltimoTipo');
        if (elData && elTipo) {
          if (res.ultimoBackup && res.ultimoBackup.data) {
            const dt = new Date(res.ultimoBackup.data);
            const dataFmt = isNaN(dt.getTime()) ? res.ultimoBackup.data : dt.toLocaleString('pt-BR');
            elData.textContent = dataFmt;
            let tipoLabel = `Periódico (${res.intervaloHoras} Horas)`;
            if (res.ultimoBackup.tipo === 'FECHAMENTO') tipoLabel = 'Ao Fechar o Programa';
            else if (res.ultimoBackup.tipo === 'MANUAL') tipoLabel = 'Disparo Manual';
            else if (res.ultimoBackup.tipo === 'DIARIO') tipoLabel = `Diário (${res.horarioDiario})`;
            const tamMb = ((res.ultimoBackup.tamanho || 0) / (1024 * 1024)).toFixed(2);
            elTipo.textContent = `${tipoLabel} • ${tamMb} MB`;
          } else {
            elData.textContent = 'Nenhum backup registrado';
            elTipo.textContent = 'Aguardando próxima rotina';
          }
        }

        const elTotalQtd = document.getElementById('kpiAutoBackupTotalQtd');
        if (elTotalQtd) {
          elTotalQtd.textContent = `${res.totalBackups || 0} ${res.totalBackups === 1 ? 'arquivo' : 'arquivos'}`;
        }

        const elEspaco = document.getElementById('kpiAutoBackupEspacoTotal');
        if (elEspaco) {
          const espacoMb = ((res.espacoTotalBytes || 0) / (1024 * 1024)).toFixed(2);
          elEspaco.textContent = `${espacoMb} MB`;
        }
      } catch (err) {
        console.warn('[FRONTEND] Erro ao carregar status do backup automático:', err);
      }
    }

    async function carregarListaBackupsAutomaticos() {
      if (!canManageBackups()) return;
      const tbody = document.getElementById('tbodyAutoBackups');
      if (!tbody) return;

      try {
        const token = localStorage.getItem('pdv_token');
        if (!window.api || !window.api.listAutoBackups) return;
        const res = await window.api.listAutoBackups(token);
        if (!res || !res.sucesso) {
          tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--danger-red); padding: 16px;">Falha ao carregar lista de backups automáticos.</td></tr>`;
          return;
        }

        const backups = res.backups || [];
        if (backups.length === 0) {
          tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 20px;">Nenhum backup automático gerado até o momento. As rotinas serão listadas aqui.</td></tr>`;
          return;
        }

        tbody.innerHTML = backups.map(b => {
          const dt = new Date(b.criadoEm);
          const dataFmt = isNaN(dt.getTime()) ? '-' : dt.toLocaleString('pt-BR');
          const tamMb = ((b.tamanho || 0) / (1024 * 1024)).toFixed(2);
          let badgeTipo = `<span style="background: #ecfdf5; color: #065f46; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 6px; display: inline-block;">${escapeHtml(b.tipo === 'DIARIO' ? 'Diário' : (/^\d+H$/.test(b.tipo) ? b.tipo.replace('H',' Horas') : 'Periódico'))}</span>`;
          if (b.tipo === 'FECHAMENTO') {
            badgeTipo = `<span style="background: #fdf2f8; color: #9d174d; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 6px; display: inline-block;">Fechamento</span>`;
          } else if (b.tipo === 'MANUAL') {
            badgeTipo = `<span style="background: #eff6ff; color: #1e40af; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 6px; display: inline-block;">Manual</span>`;
          }


          return `
            <tr>
              <td style="padding: 10px 14px; font-weight: 600; font-family: monospace; font-size: 12px; color: var(--text-main);">
                ${escapeHtml(b.nome)}
              </td>
              <td style="padding: 10px 14px; text-align: center;">
                ${badgeTipo}
              </td>
              <td style="padding: 10px 14px; text-align: center; color: var(--text-muted);">
                ${dataFmt}
              </td>
              <td style="padding: 10px 14px; text-align: right; font-weight: 700; color: var(--text-main);">
                ${tamMb} MB
              </td>
              <td style="padding: 10px 14px; text-align: center;">
                <button type="button" class="btn-action-secondary" style="height: 28px; font-size: 11.5px; padding: 0 8px; color: var(--danger-red); border-color: #fecaca;"
                  data-ui-action="restaurarBackupAutomaticoEspecifico" data-ui-args="${escapeHtml(JSON.stringify([b.caminho,b.nome]))}">
                  <svg class="ui-icon" style="width: 12px; height: 12px;" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>
                  Restaurar
                </button>
              </td>
            </tr>
          `;
        }).join('');

      } catch (err) {
        console.error('[FRONTEND] Erro ao listar backups:', err);
        tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--danger-red); padding: 16px;">Erro ao carregar lista de backups: ${escapeHtml(err.message)}</td></tr>`;
      }
    }

    async function executarAutoBackupManual() {
      const btn = document.getElementById('btnAutoBackupAgora');
      const btnText = document.getElementById('btnAutoBackupAgoraText');
      const statusBox = document.getElementById('statusAutoBackupAction');

      if (btn) btn.disabled = true;
      if (btnText) btnText.textContent = 'Gerando backup...';
      if (statusBox) statusBox.className = 'alert-banner hidden';

      try {
        const token = localStorage.getItem('pdv_token');
        const res = await window.api.executarAutoBackupAgora(token);
        if (!res || !res.sucesso) {
          throw new Error(res?.erro || 'Falha ao executar cópia de segurança.');
        }

        const tamMb = ((res.backup?.tamanho || 0) / (1024 * 1024)).toFixed(2);
        showToast(`Backup automático executado com sucesso! Arquivo: ${res.backup?.nomeArquivo} (${tamMb} MB)`, 'success');

        await loadAutoBackupData();
      } catch (err) {
        showToast('Erro ao executar backup: ' + err.message, 'error');
      } finally {
        if (btn) btn.disabled = false;
        if (btnText) btnText.textContent = 'Executar Backup Agora';
      }
    }

    async function alterarPastaAutoBackup() {
      try {
        const token = localStorage.getItem('pdv_token');
        const res = await window.api.selecionarPastaAutoBackup(token);
        if (res.cancelado) return;
        if (!res.sucesso) {
          showToast('Erro ao selecionar pasta: ' + (res.erro || 'Desconhecido'), 'error');
          return;
        }
        showToast('Pasta de backup atualizada com sucesso!', 'success');
        await loadAutoBackupData();
      } catch (err) {
        showToast('Erro ao alterar pasta de backup: ' + err.message, 'error');
      }
    }

    async function restaurarPastaPadraoAutoBackup() {
      try {
        const token = localStorage.getItem('pdv_token');
        const res = await window.api.resetPastaAutoBackup(token);
        if (!res.sucesso) {
          showToast('Erro ao restaurar pasta padrão: ' + (res.erro || 'Desconhecido'), 'error');
          return;
        }
        showToast('Pasta de backup restaurada para o padrão com sucesso!', 'success');
        await loadAutoBackupData();
      } catch (err) {
        showToast('Erro ao restaurar pasta padrão: ' + err.message, 'error');
      }
    }

    async function abrirPastaAutoBackups() {
      try {
        const token = localStorage.getItem('pdv_token');
        const res = await window.api.abrirPastaAutoBackup(token);
        if (!res.sucesso) {
          showMessageModal('Não foi possível abrir a pasta de backups: ' + (res.erro || 'Erro ao abrir diretório'));
        }
      } catch (err) {
        showMessageModal('Erro ao abrir pasta: ' + err.message);
      }
    }

    function restaurarBackupAutomaticoEspecifico(caminhoArquivo, nomeArquivo) {
      showConfirmModal(
        `Deseja realmente restaurar o backup automático selecionado?\n\nArquivo: ${nomeArquivo}\n\nATENÇÃO: Todos os dados atuais do banco e fotos serão substituídos pelo estado deste backup.`,
        AppIcons.alert,
        async () => {
          const statusBox = document.getElementById('statusAutoBackupAction');
          if (statusBox) {
            statusBox.className = 'alert-banner alert-info';
            statusBox.textContent = 'Restaurando backup selecionado... Aguarde.';
            statusBox.classList.remove('hidden');
          }

          try {
            const token = localStorage.getItem('pdv_token');
            const res = await window.api.restaurarAutoBackup(caminhoArquivo, token);
            if (!res.sucesso) {
              throw new Error(res.erro || 'Falha na restauração do backup automático.');
            }

            if (statusBox) {
              statusBox.className = 'alert-banner alert-success';
              statusBox.innerHTML = `<strong>Backup restaurado com sucesso!</strong> Reiniciando aplicação...`;
              statusBox.classList.remove('hidden');
            }

            setTimeout(() => {
              window.location.reload();
            }, 1500);
          } catch (err) {
            if (statusBox) {
              statusBox.className = 'alert-banner alert-error';
              statusBox.textContent = 'Erro ao restaurar backup: ' + err.message;
              statusBox.classList.remove('hidden');
            }
          }
        },
        'Sim, Restaurar Este Backup',
        'btn-modal-confirm'
      );
    }

    // Registra listeners de eventos do processo principal Electron
    if (window.api && window.api.onAutoBackupCompleted) {
      window.api.onAutoBackupCompleted((data) => {
        console.log('[FRONTEND] Evento recebido: backup automático concluído:', data);
        if (canManageBackups() && typeof loadAutoBackupData === 'function') {
          loadAutoBackupData();
        }
      });
    }

    if (window.api && window.api.onAppClosingStatus) {
      window.api.onAppClosingStatus((msg) => {
        const overlay = document.getElementById('appClosingOverlay');
        const msgEl = document.getElementById('appClosingOverlayMsg');
        if (msg?.includes('continua aberto')) {
          if (overlay) { overlay.style.display = 'none'; overlay.classList.add('hidden'); }
          showToastNotification(msg, 'error');
          return;
        }
        if (overlay) {
          overlay.style.display = 'flex';
          overlay.classList.remove('hidden');
        }
        if (msgEl && msg) {
          msgEl.textContent = msg;
        }
      });
    }

    async function desligarServidor() {
      const nomeSistema = (window.currentCustomization && window.currentCustomization.storeName) ? window.currentCustomization.storeName : 'Phystems';
      showConfirmModal(`Deseja realmente encerrar o sistema ${nomeSistema} PDV?\n\nUma cópia de segurança automática será gerada antes de fechar.`, AppIcons.power, () => {
        const overlay = document.getElementById('appClosingOverlay');
        if (overlay) {
          overlay.style.display = 'flex';
          overlay.classList.remove('hidden');
        }
        window.close();
      }, 'Sim, Encerrar', 'btn-modal-confirm');
    }
