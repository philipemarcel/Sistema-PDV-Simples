    // ==========================================
    // OPERADORES & SUDO MODE (Módulo 1)
    // ==========================================
    async function loadUsersList() {
      try {
        const res = await apiRequest('/api/admin/usuarios');
        loadedUsers = res.usuarios || [];
        const statUsersEl = document.getElementById('statTotalUsers');
        if (statUsersEl) statUsersEl.textContent = loadedUsers.length;
        renderUsersTable(loadedUsers);
      } catch (err) {
        console.error('Falha ao buscar usuários:', err.message);
      }
    }

    function renderUsersTable(users) {
      const tbody = document.getElementById('usersTableBody');
      if (!tbody) return;
      tbody.innerHTML = '';

      users.forEach(u => {
        const isAtivo = u.ativo === 1;
        const tr = document.createElement('tr');
        tr.style.opacity = isAtivo ? '1' : '0.55';
        const roleBadge = u.cargo === 'ADMIN'
          ? `<span class="badge-category" style="background: var(--primary-rose-light); color: var(--primary-rose-text); border: 1px solid rgba(158, 82, 70, 0.35); font-weight: 700;">ADMIN</span>`
          : `<span class="badge-category" style="background: #faf6f2; color: var(--text-main); border: 1px solid var(--border-color); font-weight: 600;">CAIXA</span>`;

        tr.innerHTML = `
          <td><strong>${escapeHtml(u.nome)}</strong></td>
          <td><code class="tabular-font" style="background: #faf6f2; color: var(--text-main); border: 1px solid var(--border-color); padding: 3px 7px; border-radius: 6px;">@${escapeHtml(u.username)}</code></td>
          <td>${roleBadge}</td>
          <td><span style="color: ${isAtivo ? 'var(--action-green)' : 'var(--text-light)'}; font-weight: 700;">${isAtivo ? '● Ativo' : '○ Inativo'}</span></td>
          <td style="text-align: right; display: flex; gap: 6px; justify-content: flex-end;">
            <button class="btn-table-action" data-ui-action="openPasswordModal" data-ui-args="${escapeHtml(JSON.stringify([u.id,u.username]))}">
              <svg class="ui-icon" viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>
              <span>Alterar Senha</span>
            </button>
            ${isAtivo ? `<button class="btn-table-action" data-ui-action="confirmarInativarUsuario" data-ui-args="${escapeHtml(JSON.stringify([u.id,u.username]))}" style="color: var(--accent-yellow); border-color: var(--accent-yellow-border);" title="Inativar login do operador">
              <svg class="ui-icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
              <span>Inativar</span>
            </button>` : ''}
            <button class="btn-table-action" data-ui-action="confirmarExcluirUsuario" data-ui-args="${escapeHtml(JSON.stringify([u.id,u.username]))}" style="color: var(--danger-red); border-color: var(--danger-red-border);" title="Apagar operador definitivamente">
              <svg class="ui-icon" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>
              <span>Excluir</span>
            </button>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }

    function filterUsers() {
      const rawQuery = document.getElementById('filterUserInput').value || '';
      const filtered = loadedUsers.filter(u =>
        typeof matchesSearchText === 'function'
          ? (matchesSearchText(u.nome, rawQuery) || matchesSearchText(u.username, rawQuery))
          : (u.nome.toLowerCase().includes(rawQuery.toLowerCase()) || u.username.toLowerCase().includes(rawQuery.toLowerCase()))
      );
      renderUsersTable(filtered);
    }

    function openPasswordModal(userId, username) {
      hideAlert('modalAlert');
      document.getElementById('targetUserId').value = userId;
      document.getElementById('targetUserNameText').textContent = `Alterando senha do operador @${username}`;
      document.getElementById('adminPasswordCheck').value = '';
      document.getElementById('newPasswordInput').value = '';
      document.getElementById('changePasswordModal').classList.remove('hidden');
    }

    document.getElementById('changePasswordForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert('modalAlert');
      const targetUserId = document.getElementById('targetUserId').value;
      const senhaAdminAtual = document.getElementById('adminPasswordCheck').value;
      const novaSenha = document.getElementById('newPasswordInput').value;

      try {
        const res = await apiRequest(`/api/admin/usuarios/${targetUserId}/senha`, {
          method: 'PUT',
          body: { senhaAdminAtual, novaSenha }
        });
        closeModal('changePasswordModal');
        showAlert('dashAlert', res.mensagem, true);
      } catch (err) {
        showAlert('modalAlert', err.message);
      }
    });

    function openNewUserModal() {
      hideAlert('newUserAlert');
      document.getElementById('newUserForm').reset();
      document.getElementById('newUserModal').classList.remove('hidden');
    }

    document.getElementById('newUserForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert('newUserAlert');
      const nome = document.getElementById('newNome').value.trim();
      const username = document.getElementById('newUsername').value.trim();
      const cargo = document.getElementById('newCargo').value;
      const senha = document.getElementById('newSenha').value;

      try {
        await apiRequest('/api/admin/usuarios', {
          method: 'POST',
          body: { nome, username, cargo, senha }
        });
        closeModal('newUserModal');
        showAlert('dashAlert', 'Novo operador cadastrado com sucesso!', true);
        loadUsersList();
      } catch (err) {
        showAlert('newUserAlert', err.message);
      }
    });


    // ==========================================
    // USUÁRIOS — inativação e exclusão com modal customizado
    // ==========================================
    function confirmarInativarUsuario(userId, username) {
      showConfirmModal(`Deseja realmente inativar o operador @${username}? Ele não poderá mais fazer login.`, AppIcons.ban, async () => {
        try {
          const token = localStorage.getItem('pdv_token');
          const res = await window.api.deactivateUsuario({ targetUserId: userId }, token);
          if (!res.sucesso) throw new Error(res.erro);
          showAlert('dashAlert', res.mensagem, true);
          loadUsersList();
        } catch (err) {
          showAlert('dashAlert', 'Erro ao inativar usuário: ' + err.message);
        }
      }, 'Sim, Inativar', 'btn-modal-confirm');
    }

    function confirmarExcluirUsuario(userId, username) {
      showConfirmModal(`Deseja realmente apagar o operador @${username}? O usuário será removido permanentemente do sistema, mas seu nome continuará salvo no histórico de vendas e relatórios.`, AppIcons.trash, async () => {
        try {
          const token = localStorage.getItem('pdv_token');
          const res = await window.api.deleteUsuario({ targetUserId: userId }, token);
          if (!res.sucesso) throw new Error(res.erro);
          showAlert('dashAlert', res.mensagem, true);
          loadUsersList();
        } catch (err) {
          if (err.message && err.message.includes('No handler registered')) {
            showAlert('dashAlert', 'Para concluir a exclusão definitiva, feche a aplicação e execute npm start novamente (o processo principal do Electron precisa ser reiniciado para carregar os novos comandos).');
          } else {
            showAlert('dashAlert', 'Erro ao excluir usuário: ' + err.message);
          }
        }
      }, 'Sim, Apagar Operador', 'btn-modal-confirm');
    }
