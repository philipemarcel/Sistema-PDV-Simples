    // ==========================================
    // CATEGORIAS & CACHE
    // ==========================================
    async function loadCategories() {
      try {
        const res = await apiRequest('/api/categorias');
        categoriesList = res.categorias || [];
        const statCatEl = document.getElementById('statTotalCategories');
        if (statCatEl) statCatEl.textContent = categoriesList.length;

        const filterSelect = document.getElementById('filterCategorySelect');
        filterSelect.innerHTML = '<option value="">Todas as Categorias</option>';
        categoriesList.forEach(c => {
          filterSelect.innerHTML += `<option value="${c.id}">${escapeHtml(c.nome)}</option>`;
        });

        const modalSelect = document.getElementById('newProdCategoria');
        modalSelect.innerHTML = '';
        categoriesList.forEach(c => {
          modalSelect.innerHTML += `<option value="${c.id}">${escapeHtml(c.nome)}</option>`;
        });

        renderCategoriesList();
      } catch (err) {
        console.error('Falha ao carregar categorias:', err.message);
      }
    }

    function renderCategoriesList() {
      const tbody = document.getElementById('categoriesTableBody');
      if (!tbody) return;
      tbody.innerHTML = '';

      if (categoriesList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="2" style="text-align: center; color: var(--text-muted); padding: 16px;">Nenhuma categoria criada ainda.</td></tr>';
        return;
      }

      categoriesList.forEach(c => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${escapeHtml(c.nome)}</strong></td>
          <td style="text-align: right;">
            <button class="btn-table-action" onclick="deleteCategory(${c.id})" style="color: var(--danger-red);"><svg class="ui-icon" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg></button>
          </td>
        `;
        tbody.appendChild(tr);
      });
    }

    function openCategoriesModal() {
      hideAlert('categoriesAlert');
      renderCategoriesList();
      document.getElementById('categoriesModal').classList.remove('hidden');
    }

    document.getElementById('newCategoryForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert('categoriesAlert');
      const nome = document.getElementById('newCategoryNome').value.trim();

      try {
        await apiRequest('/api/categorias', {
          method: 'POST',
          body: { nome }
        });
        document.getElementById('newCategoryNome').value = '';
        await loadCategories();
        showAlert('categoriesAlert', 'Categoria criada com sucesso!', true);
      } catch (err) {
        showAlert('categoriesAlert', err.message);
      }
    });

    async function deleteCategory(id) {
      showConfirmModal('Deseja realmente excluir esta categoria?', AppIcons.trash, async () => {
        try {
          await apiRequest(`/api/categorias/${id}`, { method: 'DELETE' });
          await loadCategories();
          showAlert('categoriesAlert', 'Categoria excluída com sucesso!', true);
        } catch (err) {
          showAlert('categoriesAlert', err.message);
        }
      }, 'Sim, Excluir', 'btn-modal-cancel');
    }
