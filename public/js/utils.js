    /**
     * Sistema de Notificações em Popup Centralizado (Modal Não Focado com Temporizador)
     * Sem emojis, utilizando a biblioteca AppIcons (SVG) e paleta oficial da identidade visual.
     * @param {string} msg - Texto da mensagem
     * @param {'success'|'error'|'warning'|'info'} [type='info'] - Tipo visual do popup
     * @param {number} [duration] - Duração em ms (padrão: 3600ms para sucesso, 4800ms para erro)
     * @param {string} [customTitle] - Título customizado opcional
     */
    function showToast(msg, type = 'info', duration = null, customTitle = null) {
      if (!msg) return null;
      const container = document.getElementById('appToastContainer');
      if (!container) return null;

      const normalizedType = ['success', 'error', 'warning', 'info'].includes(type) ? type : (type ? 'success' : 'error');

      // Definição de títulos e ícones SVG padrão (zero emojis)
      let title = customTitle;
      let iconSvg = '';
      if (!title) {
        if (normalizedType === 'success') title = 'Alteração Realizada';
        else if (normalizedType === 'error') title = 'Atenção / Erro';
        else if (normalizedType === 'warning') title = 'Aviso do Sistema';
        else title = 'Informação';
      }

      if (normalizedType === 'success') {
        iconSvg = AppIcons.checkCircle || AppIcons.check;
      } else if (normalizedType === 'error') {
        iconSvg = AppIcons.alert;
      } else if (normalizedType === 'warning') {
        iconSvg = AppIcons.alert;
      } else {
        iconSvg = AppIcons.sparkles || AppIcons.dashboard || AppIcons.shield;
      }

      const toastDuration = duration || (normalizedType === 'error' ? 4800 : (normalizedType === 'warning' ? 4200 : 3600));

      const toast = document.createElement('div');
      toast.className = `toast-popup toast-${normalizedType}`;
      toast.setAttribute('role', normalizedType === 'error' ? 'alert' : 'status');

      toast.innerHTML = `
        <div class="toast-icon-wrapper">${iconSvg}</div>
        <div class="toast-content">
          <div class="toast-header-row">
            <span class="toast-title">${escapeHtml(title)}</span>
          </div>
          <div class="toast-message">${escapeHtml(msg).replace(/\n/g, '<br>')}</div>
        </div>
        <button type="button" class="toast-close-btn" title="Fechar notificação">${AppIcons.close}</button>
        <div class="toast-timer-track">
          <div class="toast-timer-bar" style="animation-duration: ${toastDuration}ms;"></div>
        </div>
      `;

      let remainingMs = toastDuration;
      let startTime = Date.now();
      let timeoutId = null;

      const dismiss = () => {
        if (toast.classList.contains('toast-closing')) return;
        toast.classList.add('toast-closing');
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        setTimeout(() => {
          if (toast.parentNode) {
            toast.parentNode.removeChild(toast);
          }
        }, 260);
      };

      const startTimer = () => {
        startTime = Date.now();
        timeoutId = setTimeout(dismiss, remainingMs);
      };

      const pauseTimer = () => {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
          remainingMs -= (Date.now() - startTime);
          if (remainingMs < 600) remainingMs = 600;
        }
      };

      toast.addEventListener('mouseenter', pauseTimer);
      toast.addEventListener('mouseleave', startTimer);

      const closeBtn = toast.querySelector('.toast-close-btn');
      if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          dismiss();
        });
      }

      // Manter no máximo 3 notificações simultâneas para evitar sobreposição
      while (container.children.length >= 3) {
        const oldest = container.firstElementChild;
        if (oldest) container.removeChild(oldest);
        else break;
      }

      container.appendChild(toast);
      startTimer();
      return toast;
    }
    window.showToast = showToast;

    function showAlert(elemId, msg, isSuccess = false) {
      // Notificação exclusivamente via popup flutuante centralizado com temporizador
      if (msg) {
        showToast(msg, isSuccess ? 'success' : 'error');
      }
    }

    function showToastNotification(msg, type = 'success') {
      if (!msg) return null;
      const normalizedType = ['success', 'error', 'warning', 'info'].includes(type) ? type : (type === 'error' ? 'error' : 'success');
      return showToast(msg, normalizedType);
    }
    window.showToastNotification = showToastNotification;

    function escapeHtml(str) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }
    window.escapeHtml = escapeHtml;

    function hideAlert(elemId) {
      const el = document.getElementById(elemId);
      if (el) el.style.display = 'none';
    }


    // ============================================================================
    // SISTEMA AVANÇADO DE VALIDAÇÃO BOOTSTRAP 5 ("Preencha este campo")
    // ============================================================================
    /**
     * Define o estado inválido (is-invalid) em um campo, criando ou atualizando
     * o elemento .invalid-feedback estilizado de acordo com o padrão Bootstrap 5.
     */
    function setFieldInvalid(el, customMessage = null) {
      if (!el) return;
      el.classList.add('is-invalid');
      el.classList.remove('is-valid');

      const notched = el.closest('.input-notched');
      if (notched) notched.classList.add('has-error');

      // Determinar a mensagem de erro elegante e contextual
      let errorMsg = customMessage;
      if (!errorMsg) {
        const form = el.closest('form');
        const labelEl = form ? form.querySelector(`label[for="${el.id}"]`) : null;
        const fallbackLabel = notched ? notched.querySelector('label') : null;
        const targetLabel = labelEl || fallbackLabel;
        const labelText = targetLabel ? targetLabel.textContent.replace(/[*:]/g, '').trim() : '';

        if (el.validity && el.validity.valueMissing) {
          if (el.tagName === 'SELECT') {
            errorMsg = labelText ? `Por favor, selecione: ${labelText}.` : 'Por favor, selecione uma opção válida.';
          } else {
            errorMsg = labelText ? `Por favor, preencha: ${labelText}.` : 'Por favor, preencha este campo obrigatório.';
          }
        } else if (el.validity && el.validity.typeMismatch) {
          errorMsg = 'Formato inválido. Por favor, corrija os dados.';
        } else if (el.validity && el.validity.rangeUnderflow) {
          errorMsg = `O valor mínimo permitido é ${el.min}.`;
        } else if (el.validity && el.validity.rangeOverflow) {
          errorMsg = `O valor máximo permitido é ${el.max}.`;
        } else if (el.validity && el.validity.tooShort) {
          errorMsg = `Mínimo de ${el.getAttribute('minlength') || 6} caracteres necessários.`;
        } else if (el.validationMessage) {
          errorMsg = el.validationMessage;
        } else {
          errorMsg = labelText ? `Por favor, preencha: ${labelText}.` : 'Por favor, preencha este campo obrigatório.';
        }
      }

      // Procurar ou criar o container .invalid-feedback
      const parentContainer = notched || el.parentElement;
      let feedbackEl = parentContainer.querySelector(`.invalid-feedback[data-for="${el.id || el.name}"]`) ||
                       parentContainer.querySelector('.invalid-feedback');

      if (!feedbackEl) {
        feedbackEl = document.createElement('div');
        feedbackEl.className = 'invalid-feedback';
        if (el.id) feedbackEl.setAttribute('data-for', el.id);
        parentContainer.appendChild(feedbackEl);
      }

      feedbackEl.textContent = errorMsg;
      feedbackEl.style.display = 'block';

      // Limpar erro automaticamente em tempo real assim que o usuário começar a digitar/selecionar
      const clearListener = () => {
        const hasReq = el.hasAttribute('required') || el.required;
        const valOk = !hasReq || (el.value && el.value.trim() !== '');
        if (valOk && (!el.checkValidity || el.checkValidity())) {
          setFieldValid(el);
          el.removeEventListener('input', clearListener);
          el.removeEventListener('change', clearListener);
        }
      };
      el.addEventListener('input', clearListener);
      el.addEventListener('change', clearListener);
    }

    /**
     * Remove o estado inválido do campo e oculta a mensagem de feedback.
     */
    function setFieldValid(el) {
      if (!el) return;
      el.classList.remove('is-invalid');
      const notched = el.closest('.input-notched');
      if (notched) notched.classList.remove('has-error');

      const parentContainer = notched || el.parentElement;
      const feedbackEl = parentContainer.querySelector(`.invalid-feedback[data-for="${el.id || el.name}"]`) ||
                         parentContainer.querySelector('.invalid-feedback');
      if (feedbackEl) {
        feedbackEl.style.display = 'none';
        feedbackEl.textContent = '';
      }
    }

    /**
     * Limpa todos os estados de validação de um formulário ou container modal.
     */
    function clearFormValidation(container) {
      if (!container) return;
      const invalidFields = container.querySelectorAll('.is-invalid');
      invalidFields.forEach(el => setFieldValid(el));

      const feedbacks = container.querySelectorAll('.invalid-feedback');
      feedbacks.forEach(fb => {
        fb.style.display = 'none';
        fb.textContent = '';
      });

      const notchedHasError = container.querySelectorAll('.input-notched.has-error');
      notchedHasError.forEach(n => n.classList.remove('has-error'));

      container.classList.remove('was-validated');
    }

    /**
     * Valida um formulário completo aplicando estilos sofisticados do Bootstrap.
     * @returns {boolean} True se válido, False se houver campos obrigatórios pendentes.
     */
    function validateFormBootstrap(form) {
      if (!form) return true;

      const elements = Array.from(form.elements).filter(el => {
        return (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') &&
               el.type !== 'hidden' && !el.disabled && !el.classList.contains('hidden') && el.offsetParent !== null;
      });

      let firstInvalid = null;
      let invalidCount = 0;

      for (const el of elements) {
        const isRequired = el.hasAttribute('required') || el.required;
        const isEmpty = !el.value || el.value.trim() === '';
        let isInvalid = false;

        if (isRequired && isEmpty) {
          isInvalid = true;
        } else if (!el.checkValidity()) {
          isInvalid = true;
        }

        if (isInvalid) {
          invalidCount++;
          if (!firstInvalid) firstInvalid = el;
          setFieldInvalid(el);
        } else {
          setFieldValid(el);
        }
      }

      if (invalidCount > 0) {
        form.classList.add('was-validated');
        if (firstInvalid) {
          firstInvalid.focus();
          try {
            firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } catch (e) {}
        }
        return false;
      }

      form.classList.remove('was-validated');
      return true;
    }

    // Intercepta todos os eventos de validação nativa do navegador (bloqueia o balão feio nativo "Preencha este campo")
    document.addEventListener('invalid', function (e) {
      e.preventDefault();
      setFieldInvalid(e.target);
    }, true);

    // Intercepta o envio de qualquer formulário na fase de captura para aplicar validação Bootstrap antes dos handlers locais
    document.addEventListener('submit', function (e) {
      const form = e.target;
      if (form && form.tagName === 'FORM') {
        if (!validateFormBootstrap(form)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return false;
        }
      }
    }, true);

    // Limpa validações automaticamente quando o formulário for resetado
    document.addEventListener('reset', function (e) {
      if (e.target && typeof clearFormValidation === 'function') {
        clearFormValidation(e.target);
      }
    }, true);

    window.setFieldInvalid = setFieldInvalid;
    window.setFieldValid = setFieldValid;
    window.clearFormValidation = clearFormValidation;
    window.validateFormBootstrap = validateFormBootstrap;

    // ==========================================
    // CONTROLE DOS BOTÕES DE LIMPEZA DE BUSCA ('X')
    // ==========================================
    function clearPosProductSearch() {
      const input = document.getElementById('posProductSearch');
      if (input) {
        input.value = '';
        input.focus();
      }
      const btn = document.getElementById('btnClearPosProductSearch');
      if (btn) btn.style.display = 'none';
      if (typeof searchProductsForPos === 'function') {
        searchProductsForPos({ immediate: true });
      }
    }

    function clearSearchProductInput() {
      const input = document.getElementById('searchProductInput');
      if (input) {
        input.value = '';
        input.focus();
      }
      const btn = document.getElementById('btnClearSearchProduct');
      if (btn) btn.style.display = 'none';
      if (typeof loadProductsList === 'function') {
        loadProductsList();
      }
    }

    function clearFilterUserInput() {
      const input = document.getElementById('filterUserInput');
      if (input) {
        input.value = '';
        input.focus();
      }
      const btn = document.getElementById('btnClearFilterUser');
      if (btn) btn.style.display = 'none';
      if (typeof filterUsers === 'function') {
        filterUsers();
      }
    }

    function clearSearchClienteInput() {
      const input = document.getElementById('searchClienteInput');
      if (input) {
        input.value = '';
        input.focus();
      }
      const btn = document.getElementById('btnClearSearchCliente');
      if (btn) btn.style.display = 'none';
      if (typeof loadClientes === 'function') {
        loadClientes();
      }
    }

    function clearSearchCvProdutos() {
      const input = document.getElementById('inputSearchCvProdutos');
      if (input) {
        input.value = '';
        input.focus();
      }
      const btn = document.getElementById('btnClearSearchCvProdutos');
      if (btn) btn.style.display = 'none';
      if (typeof filterCvProducts === 'function') {
        filterCvProducts('');
      }
    }

    function initSearchClearButtons() {
      const configs = [
        { inputId: 'posProductSearch', btnId: 'btnClearPosProductSearch' },
        { inputId: 'searchProductInput', btnId: 'btnClearSearchProduct' },
        { inputId: 'filterUserInput', btnId: 'btnClearFilterUser' },
        { inputId: 'searchClienteInput', btnId: 'btnClearSearchCliente' },
        { inputId: 'checkoutClienteSearch', btnId: 'btnClearClienteSearch' },
        { inputId: 'inputSearchCvProdutos', btnId: 'btnClearSearchCvProdutos' },
        { inputId: 'promoProductSearch', btnId: 'btnClearPromoProductSearch' }
      ];

      configs.forEach(cfg => {
        const input = document.getElementById(cfg.inputId);
        const btn = document.getElementById(cfg.btnId);
        if (!input || !btn) return;

        const updateVisibility = () => {
          const hasVal = Boolean(input.value && input.value.trim().length > 0);
          btn.style.display = hasVal ? 'inline-flex' : 'none';
        };

        input.removeEventListener('input', updateVisibility);
        input.removeEventListener('keyup', updateVisibility);
        input.removeEventListener('change', updateVisibility);

        input.addEventListener('input', updateVisibility);
        input.addEventListener('keyup', updateVisibility);
        input.addEventListener('change', updateVisibility);

        updateVisibility();
      });
    }


    function closeModal(id) {
      const modal = document.getElementById(id);
      if (modal) {
        modal.classList.add('hidden');
        if (typeof clearFormValidation === 'function') {
          clearFormValidation(modal);
        }
      }
    }


    // ==========================================
    // MODAL CUSTOMIZADO (substitui alert/confirm)
    // ==========================================
    function showConfirmModal(msg, icon, onConfirm, okLabel = 'Confirmar', okClass = 'btn-modal-confirm') {
      window.AppModalDialogs.confirm(msg, icon, onConfirm, okLabel, okClass);
    }


    function formatCpfDisplay(cpf) {
      if (!cpf) return '';
      const digits = String(cpf).replace(/\D/g, '');
      if (digits.length === 11) {
        return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
      }
      return cpf;
    }

    function formatTelefoneDisplay(tel) {
      if (!tel) return '';
      const digits = String(tel).replace(/\D/g, '');
      if (digits.length === 11) {
        return digits.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
      }
      if (digits.length === 10) {
        return digits.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
      }
      return tel;
    }

    function escapeClienteHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }


    // ============================================================================
    // SISTEMA UNIVERSAL DE TABELAS:
    // 1. Barra de rolagem horizontal sincronizada na parte superior de todas as tabelas
    // 2. Classificação interativa em 3 estados ao clicar nos cabeçalhos:
    //    - 1º clique: Ordem Crescente (A-Z / Menor -> Maior / Mais antigo -> Mais recente)
    //    - 2º clique: Ordem Decrescente (Z-A / Maior -> Menor / Mais recente -> Mais antigo)
    //    - 3º clique: Padrão (Itens adicionados por último primeiro, mais antigo no final)
    // ============================================================================
    (function initUniversalTableEnhancer() {
      const SORT_ICONS = {
        default: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>',
        asc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>',
        desc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
      };

      const NON_SORTABLE_HEADERS = new Set([
        '',
        'foto',
        'imagem',
        'ações',
        'acoes',
        'ações de segurança',
        'acoes de seguranca',
        'investigação',
        'investigacao',
        'remover'
      ]);

      function getCleanHeaderLabel(th) {
        if (!th) return '';
        const clone = th.cloneNode(true);
        const icons = clone.querySelectorAll('.th-sort-icon, svg');
        icons.forEach(el => el.remove());
        return (clone.textContent || '').replace(/\s+/g, ' ').trim();
      }

      function isDataRow(tr) {
        if (!tr || tr.tagName !== 'TR') return false;
        const cells = tr.children;
        if (!cells || cells.length === 0) return false;
        if (cells.length === 1 && cells[0].hasAttribute('colspan')) {
          const span = parseInt(cells[0].getAttribute('colspan'), 10) || 1;
          if (span > 1) return false;
        }
        return true;
      }

      function ensureDefaultRowOrder(tbody) {
        if (!tbody) return;
        const rows = Array.from(tbody.children).filter(isDataRow);
        if (rows.length === 0) return;

        // Se qualquer linha de dados ainda não possui índice padrão, significa que a tabela
        // acabou de receber novos dados do sistema (que já vêm ordenados do mais recente ao mais antigo).
        const hasUnindexedRow = rows.some(tr => tr.dataset.defaultOrderIndex === undefined);
        if (hasUnindexedRow) {
          rows.forEach((tr, idx) => {
            tr.dataset.defaultOrderIndex = String(idx);
          });
          const table = tbody.closest('table');
          if (table && table.tHead) {
            resetTableHeadersSortState(table);
          }
        }
      }

      function resetTableHeadersSortState(table, exceptTh = null) {
        if (!table || !table.tHead) return;
        const headers = table.tHead.querySelectorAll('th.sortable-th');
        headers.forEach(th => {
          if (th === exceptTh) return;
          th.dataset.sortState = 'default';
          const iconEl = th.querySelector('.th-sort-icon');
          if (iconEl) iconEl.innerHTML = SORT_ICONS.default;
          const label = getCleanHeaderLabel(th);
          th.title = `Classificar por "${label}": 1º clique (A-Z / Crescente) • 2º clique (Z-A / Decrescente) • 3º clique (Padrão: mais recentes primeiro)`;
        });
      }

      function parseCellSortValue(td, headerLabel = '') {
        if (!td) return { isEmpty: true, num: null, str: '' };

        const rawText = (td.textContent || '').replace(/\s+/g, ' ').trim();
        const lowerText = rawText.toLowerCase();
        const lowerHeader = (headerLabel || '').toLowerCase();

        // Células vazias ou marcadores de ausência de valor
        if (
          !rawText ||
          rawText === '—' ||
          rawText === '--' ||
          rawText === '-' ||
          lowerText === 'não def.' ||
          lowerText === 'nao def.' ||
          lowerText === 'indeterminado'
        ) {
          return { isEmpty: true, num: null, str: '' };
        }

        // Caso especial: "Quite" na coluna Saldo Devedor equivale a R$ 0,00
        if (lowerText === 'quite') {
          return { isEmpty: false, num: 0, str: 'quite' };
        }

        // 1. Datas no padrão brasileiro: DD/MM/YYYY [HH:MM[:SS]]
        const dateMatch = rawText.match(/(\d{2})\/(\d{2})\/(\d{4})(?:[,\s]+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
        if (dateMatch && (
          lowerHeader.includes('data') ||
          lowerHeader.includes('validade') ||
          lowerHeader.includes('vigência') ||
          lowerHeader.includes('vigencia') ||
          lowerHeader.includes('vencimento') ||
          lowerHeader.includes('horário') ||
          lowerHeader.includes('horario') ||
          /^\d{2}\/\d{2}\/\d{4}/.test(rawText)
        )) {
          const day = parseInt(dateMatch[1], 10);
          const month = parseInt(dateMatch[2], 10) - 1;
          const year = parseInt(dateMatch[3], 10);
          const hour = parseInt(dateMatch[4] || '0', 10);
          const min = parseInt(dateMatch[5] || '0', 10);
          const sec = parseInt(dateMatch[6] || '0', 10);
          const ts = new Date(year, month, day, hour, min, sec).getTime();
          if (!Number.isNaN(ts)) {
            return { isEmpty: false, num: ts, str: rawText };
          }
        }

        // 2. Valores monetários (extrai o primeiro valor R$ principal da célula)
        const currencyMatch = rawText.match(/([+-])?\s*R\$\s*([\d.]+,\d{1,2}|\d+(?:[.,]\d+)?)/i);
        if (currencyMatch) {
          const sign = currencyMatch[1] === '-' ? -1 : 1;
          const numStr = currencyMatch[2];
          let parsed = NaN;
          if (numStr.includes(',')) {
            parsed = parseFloat(numStr.replace(/\./g, '').replace(',', '.'));
          } else {
            parsed = parseFloat(numStr);
          }
          if (!Number.isNaN(parsed)) {
            return { isEmpty: false, num: sign * parsed, str: rawText };
          }
        }

        // 3. Porcentagens (ex: "+116.7%", "45,2%", "15% OFF")
        const pctMatch = rawText.match(/^([+-]?\d+(?:[.,]\d+)?)\s*%(?:\s*OFF)?$/i);
        if (pctMatch) {
          const parsed = parseFloat(pctMatch[1].replace(',', '.'));
          if (!Number.isNaN(parsed)) {
            return { isEmpty: false, num: parsed, str: rawText };
          }
        }

        // 4. Fração de parcelas (ex: "1/3", "2/5")
        const fracMatch = rawText.match(/^(\d+)\s*\/\s*(\d+)$/);
        if (fracMatch) {
          const num = parseInt(fracMatch[1], 10) + (parseInt(fracMatch[2], 10) / 1000);
          return { isEmpty: false, num, str: rawText };
        }

        // 5. IDs com '#' ou códigos/quantidades numéricas no início (ex: "#125", "25 un.", "+10 un.", "2.45 MB", "12 venda(s)")
        const idOrQtyMatch = rawText.match(/^#?([+-]?\d+(?:[.,]\d+)?)\s*(?:un\.?|unidades?|itens?|item|vendas?|venda\(s\)|x|mb|kb|gb|arquivos?|arquivo)?$/i);
        if (idOrQtyMatch) {
          const parsed = parseFloat(idOrQtyMatch[1].replace(',', '.'));
          if (!Number.isNaN(parsed)) {
            return { isEmpty: false, num: parsed, str: rawText };
          }
        }

        // 6. Texto geral (comparação alfabética natural em português)
        return { isEmpty: false, num: null, str: rawText };
      }

      function handleColumnSortClick(table, clickedTh, colIndex) {
        if (!table || !clickedTh) return;
        const tbody = table.tBodies && table.tBodies[0];
        if (!tbody) return;

        ensureDefaultRowOrder(tbody);

        const rows = Array.from(tbody.children).filter(isDataRow);
        if (rows.length === 0) return;

        const currentState = clickedTh.dataset.sortState || 'default';
        const nextState = currentState === 'default'
          ? 'asc'
          : (currentState === 'asc' ? 'desc' : 'default');

        resetTableHeadersSortState(table, clickedTh);
        clickedTh.dataset.sortState = nextState;

        const iconEl = clickedTh.querySelector('.th-sort-icon');
        if (iconEl) {
          iconEl.innerHTML = SORT_ICONS[nextState] || SORT_ICONS.default;
        }

        const headerLabel = getCleanHeaderLabel(clickedTh);
        if (nextState === 'asc') {
          clickedTh.title = `Classificado por "${headerLabel}" (Crescente: A-Z / Menor → Maior). Clique para inverter (Z-A).`;
        } else if (nextState === 'desc') {
          clickedTh.title = `Classificado por "${headerLabel}" (Decrescente: Z-A / Maior → Menor). Clique para voltar ao padrão.`;
        } else {
          clickedTh.title = `Classificar por "${headerLabel}": 1º clique (A-Z / Crescente) • 2º clique (Z-A / Decrescente) • 3º clique (Padrão: mais recentes primeiro)`;
        }

        let sortedRows;
        if (nextState === 'default') {
          sortedRows = rows.slice().sort((a, b) => {
            const idxA = parseInt(a.dataset.defaultOrderIndex || '0', 10);
            const idxB = parseInt(b.dataset.defaultOrderIndex || '0', 10);
            return idxA - idxB;
          });
        } else {
          const parsedRows = rows.map(tr => {
            const cell = tr.children[colIndex];
            return {
              tr,
              defaultIdx: parseInt(tr.dataset.defaultOrderIndex || '0', 10),
              val: parseCellSortValue(cell, headerLabel)
            };
          });

          const nonEmpty = parsedRows.filter(item => !item.val.isEmpty);
          const numericCount = nonEmpty.filter(item => item.val.num !== null).length;
          const useNumericSort = nonEmpty.length > 0 && numericCount >= Math.ceil(nonEmpty.length * 0.5);

          parsedRows.sort((a, b) => {
            if (a.val.isEmpty && b.val.isEmpty) return a.defaultIdx - b.defaultIdx;
            if (a.val.isEmpty) return 1;
            if (b.val.isEmpty) return -1;

            let cmp = 0;
            if (useNumericSort && a.val.num !== null && b.val.num !== null) {
              cmp = a.val.num - b.val.num;
            } else {
              cmp = a.val.str.localeCompare(b.val.str, 'pt-BR', {
                numeric: true,
                sensitivity: 'base'
              });
            }

            if (nextState === 'desc') cmp = -cmp;
            if (cmp === 0) return a.defaultIdx - b.defaultIdx;
            return cmp;
          });

          sortedRows = parsedRows.map(item => item.tr);
        }

        tbody._isApplyingSort = true;
        const fragment = document.createDocumentFragment();
        sortedRows.forEach(tr => {
          fragment.appendChild(tr);
          const groupKey = tr.dataset.groupRowKey;
          if (groupKey) {
            const detailRow = Array.from(tbody.children).find(
              row => row.dataset && row.dataset.detailFor === groupKey
            );
            if (detailRow) fragment.appendChild(detailRow);
          }
        });
        tbody.appendChild(fragment);

        setTimeout(() => {
          tbody._isApplyingSort = false;
        }, 0);
      }

      function enhanceTableHeaders(table) {
        if (!table || !table.tHead) return;
        const headerRows = Array.from(table.tHead.rows);
        if (headerRows.length === 0) return;

        const mainHeaderRow = headerRows[headerRows.length - 1];
        const ths = Array.from(mainHeaderRow.children).filter(el => el.tagName === 'TH');

        ths.forEach((th, colIndex) => {
          const cleanLabel = getCleanHeaderLabel(th);
          if (NON_SORTABLE_HEADERS.has(cleanLabel.toLowerCase())) {
            return;
          }

          if (th.dataset.sortEnhanced === 'true') {
            th.dataset.sortColIndex = String(colIndex);
            return;
          }

          th.dataset.sortEnhanced = 'true';
          th.dataset.sortColIndex = String(colIndex);
          th.dataset.sortState = 'default';
          th.classList.add('sortable-th');
          th.title = `Classificar por "${cleanLabel}": 1º clique (A-Z / Crescente) • 2º clique (Z-A / Decrescente) • 3º clique (Padrão: mais recentes primeiro)`;

          const iconSpan = document.createElement('span');
          iconSpan.className = 'th-sort-icon';
          iconSpan.innerHTML = SORT_ICONS.default;
          th.appendChild(iconSpan);

          th.addEventListener('click', (e) => {
            if (e.target && e.target.closest('button, input, select, a')) return;
            const idx = parseInt(th.dataset.sortColIndex || String(colIndex), 10);
            handleColumnSortClick(table, th, idx);
          });
        });
      }

      function ensureTableTopScrollbar(table) {
        if (!table || table.dataset.topScrollEnhanced === 'true') return;
        const parent = table.parentElement;
        if (!parent) return;

        table.dataset.topScrollEnhanced = 'true';

        let scrollContainer = parent;
        const parentStyle = parent.getAttribute('style') || '';
        const isAlreadyScrollWrapper =
          parent.classList.contains('table-scroll-container') ||
          parent.classList.contains('logs-table-wrapper') ||
          parent.classList.contains('credit-order-table-container') ||
          parentStyle.includes('overflow-x') ||
          parentStyle.includes('overflow-y');

        if (!isAlreadyScrollWrapper) {
          scrollContainer = document.createElement('div');
          scrollContainer.className = 'table-scroll-container';
          parent.insertBefore(scrollContainer, table);
          scrollContainer.appendChild(table);
        } else {
          scrollContainer.classList.add('table-scroll-container');
        }

        const topScrollbar = document.createElement('div');
        topScrollbar.className = 'table-top-scrollbar';
        topScrollbar.setAttribute('aria-hidden', 'true');
        topScrollbar.title = 'Barra de rolagem horizontal superior';

        const spacer = document.createElement('div');
        spacer.className = 'table-top-scrollbar-spacer';
        topScrollbar.appendChild(spacer);

        if (scrollContainer.parentNode) {
          scrollContainer.parentNode.insertBefore(topScrollbar, scrollContainer);
        }

        let syncingFromTop = false;
        let syncingFromBottom = false;

        topScrollbar.addEventListener('scroll', () => {
          if (syncingFromBottom) return;
          syncingFromTop = true;
          scrollContainer.scrollLeft = topScrollbar.scrollLeft;
          requestAnimationFrame(() => {
            syncingFromTop = false;
          });
        }, { passive: true });

        scrollContainer.addEventListener('scroll', () => {
          if (syncingFromTop) return;
          syncingFromBottom = true;
          topScrollbar.scrollLeft = scrollContainer.scrollLeft;
          requestAnimationFrame(() => {
            syncingFromBottom = false;
          });
        }, { passive: true });

        topScrollbar.addEventListener('wheel', (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            topScrollbar.scrollLeft += e.deltaY;
          }
        }, { passive: false });

        const syncDimensions = () => {
          if (!table.isConnected) return;
          const thCount = table.tHead ? table.tHead.querySelectorAll('tr:last-child > th').length : 0;
          const containerW = scrollContainer.clientWidth || 0;
          const disableForcedOverflow = table.classList.contains('crediario-table') || table.dataset.noForcedScroll === 'true';

          if (disableForcedOverflow) {
            table.style.minWidth = '';
            const needsScroll = containerW > 0 && table.scrollWidth > containerW + 2;
            topScrollbar.style.display = needsScroll ? '' : 'none';
            spacer.style.width = needsScroll ? `${table.scrollWidth}px` : '0px';
            return;
          }

          if (thCount >= 5 && containerW > 0) {
            const minRequiredWidth = Math.max(thCount * 130, containerW + 90);
            if (table.scrollWidth <= containerW) {
              table.style.minWidth = `${minRequiredWidth}px`;
            }
          }

          const targetScrollWidth = Math.max(table.scrollWidth || 0, (containerW > 0 && thCount >= 5) ? containerW + 90 : 0);
          if (targetScrollWidth > 0) {
            spacer.style.width = `${targetScrollWidth}px`;
          }
        };

        table._syncTopScrollbarDimensions = syncDimensions;
        syncDimensions();

        if (typeof ResizeObserver !== 'undefined') {
          let syncRafId = null;
          const ro = new ResizeObserver(() => {
            if (syncRafId !== null) return;
            syncRafId = requestAnimationFrame(() => {
              syncRafId = null;
              syncDimensions();
            });
          });
          ro.observe(table);
          ro.observe(scrollContainer);
        }
      }

      function enhanceTable(table) {
        if (!table || table.tagName !== 'TABLE') return;
        if (!table.tHead && !table.querySelector('thead')) return;

        ensureTableTopScrollbar(table);
        enhanceTableHeaders(table);

        const tbody = table.tBodies && table.tBodies[0];
        if (tbody && !tbody._isApplyingSort) {
          ensureDefaultRowOrder(tbody);
        }
        if (typeof table._syncTopScrollbarDimensions === 'function') {
          table._syncTopScrollbarDimensions();
        }
      }

      function scanAndEnhanceAllTables() {
        const tables = document.querySelectorAll('table');
        tables.forEach(enhanceTable);
      }

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', scanAndEnhanceAllTables);
      } else {
        scanAndEnhanceAllTables();
      }

      // Observa mutações no DOM para tabelas recém-renderizadas, cabeçalhos dinâmicos e novas linhas
      const domObserver = new MutationObserver((mutations) => {
        const tablesToUpdate = new Set();

        for (const m of mutations) {
          if (m.type === 'childList') {
            const target = m.target;
            if (!target || !(target instanceof Element)) continue;

            if (target.tagName === 'TBODY') {
              if (target._isApplyingSort) continue;
              const tbl = target.closest('table');
              if (tbl) tablesToUpdate.add(tbl);
            } else if (target.tagName === 'THEAD' || target.tagName === 'TR' || target.tagName === 'TABLE') {
              const tbl = target.closest('table');
              if (tbl) tablesToUpdate.add(tbl);
            } else {
              const nestedTables = target.querySelectorAll ? target.querySelectorAll('table') : [];
              nestedTables.forEach(tbl => tablesToUpdate.add(tbl));
            }
          }
        }

        tablesToUpdate.forEach(tbl => enhanceTable(tbl));
      });

      const startObserving = () => {
        if (document.body) {
          domObserver.observe(document.body, { childList: true, subtree: true });
        }
      };

      if (document.body) {
        startObserving();
      } else {
        document.addEventListener('DOMContentLoaded', startObserving);
      }

      window.refreshUniversalTables = scanAndEnhanceAllTables;
    })();

    (function initGlobalHoverTooltips() {
      let tooltipEl = null;
      let activeTrigger = null;

      function ensureTooltip() {
        if (tooltipEl) return tooltipEl;
        tooltipEl = document.createElement('div');
        tooltipEl.id = 'globalInfoTooltip';
        tooltipEl.className = 'global-info-tooltip';
        tooltipEl.setAttribute('role', 'tooltip');
        document.body.appendChild(tooltipEl);
        return tooltipEl;
      }

      function positionTooltip(trigger) {
        if (!tooltipEl || !trigger) return;
        const rect = trigger.getBoundingClientRect();
        const tipRect = tooltipEl.getBoundingClientRect();
        const margin = 10;
        let top = rect.top - tipRect.height - 8;
        if (top < margin) {
          top = rect.bottom + 8;
        }
        let left = rect.left + (rect.width / 2) - (tipRect.width / 2);
        if (left < margin) left = margin;
        if (left + tipRect.width > window.innerWidth - margin) {
          left = Math.max(margin, window.innerWidth - tipRect.width - margin);
        }
        tooltipEl.style.top = `${Math.round(top)}px`;
        tooltipEl.style.left = `${Math.round(left)}px`;
      }

      function showFor(trigger) {
        const text = trigger?.getAttribute('data-info-tip');
        if (!text) return;
        activeTrigger = trigger;
        const el = ensureTooltip();
        el.textContent = text;
        positionTooltip(trigger);
        el.classList.add('visible');
      }

      function hideTooltip() {
        activeTrigger = null;
        if (tooltipEl) tooltipEl.classList.remove('visible');
      }

      document.addEventListener('mouseover', (e) => {
        const trigger = e.target?.closest?.('[data-info-tip]');
        if (trigger) {
          showFor(trigger);
        } else if (activeTrigger) {
          hideTooltip();
        }
      });

      document.addEventListener('mouseout', (e) => {
        if (!activeTrigger) return;
        const nextTrigger = e.relatedTarget?.closest?.('[data-info-tip]');
        if (!nextTrigger) hideTooltip();
      });

      document.addEventListener('focusin', (e) => {
        const trigger = e.target?.closest?.('[data-info-tip]');
        if (trigger) showFor(trigger);
      });

      document.addEventListener('focusout', () => hideTooltip());
      window.addEventListener('scroll', hideTooltip, true);
      window.addEventListener('resize', hideTooltip);
    })();

    function normalizeSearchText(value) {
      if (value === null || value === undefined) return '';
      return String(value)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    }

    function matchesSearchText(haystack, query) {
      const q = normalizeSearchText(query).trim();
      if (!q) return true;
      const h = normalizeSearchText(haystack);
      if (h.includes(q)) return true;
      const tokens = q.split(/\s+/).filter(Boolean);
      return tokens.length > 1 && tokens.every(t => h.includes(t));
    }

    async function mergeAccentFilteredClientes(primaryList = [], query = '', token = null) {
      const merged = new Map();
      (Array.isArray(primaryList) ? primaryList : []).forEach(c => {
        if (c && c.id !== undefined && c.id !== null) merged.set(String(c.id), c);
      });
      if (!query || !String(query).trim() || !window.api || typeof window.api.getClientes !== 'function') {
        return Array.from(merged.values());
      }
      try {
        const firstPage = await window.api.getClientes({ ativo: 1, page: 1, limit: 100 }, token);
        const candidates = firstPage?.sucesso && Array.isArray(firstPage.clientes) ? [...firstPage.clientes] : [];
        const totalPages = Math.min(Number(firstPage?.paginacao?.total_pages || 1), 10);
        for (let page = 2; page <= totalPages; page++) {
          const nextPage = await window.api.getClientes({ ativo: 1, page, limit: 100 }, token);
          if (nextPage?.sucesso && Array.isArray(nextPage.clientes)) {
            candidates.push(...nextPage.clientes);
          }
        }
        candidates.forEach(c => {
          if (!c || c.id === undefined || c.id === null) return;
          const hay = `${c.nome || ''} ${c.apelido || ''} ${c.cpf || ''} ${c.telefone || ''} ${c.id || ''}`;
          if (matchesSearchText(hay, query) && !merged.has(String(c.id))) {
            merged.set(String(c.id), c);
          }
        });
      } catch (e) {
        console.warn('Fallback de busca de clientes:', e?.message || e);
      }
      return Array.from(merged.values());
    }

    window.normalizeSearchText = normalizeSearchText;
    window.matchesSearchText = matchesSearchText;
    window.mergeAccentFilteredClientes = mergeAccentFilteredClientes;

    function closeModalByElement(modal) {
      if (!modal || !modal.id) return false;
      const id = modal.id;
      if (id === 'appClosingOverlay') return false;

      if (id === 'confirmModal') {
        const cancelBtn = modal.querySelector('.btn-modal-cancel');
        const okBtn = document.getElementById('confirmModalOkBtn');
        if (cancelBtn && !cancelBtn.classList.contains('hidden')) {
          cancelBtn.click();
        } else if (okBtn) {
          okBtn.click();
        } else {
          closeModal(id);
        }
        return true;
      }

      if (id === 'creditOrderModal') {
        if (typeof window.closeCreditOrder === 'function') {
          window.closeCreditOrder();
          return true;
        }
      }

      if (id === 'modalLoginGerenciador' && typeof fecharModalLoginGerenciador === 'function') {
        fecharModalLoginGerenciador();
        return true;
      }

      if (id === 'modalDetalhesLog' && typeof fecharModalInvestigarLog === 'function') {
        fecharModalInvestigarLog();
        return true;
      }

      if (id === 'modalAtualizacaoOnline') {
        const btnUpdate = document.getElementById('btnModalBaixarEInstalarUpdate');
        const progressBox = document.getElementById('modalOnlineUpdateProgressContainer');
        if (btnUpdate?.disabled && progressBox && !progressBox.classList.contains('hidden')) {
          return false;
        }
        if (typeof fecharModalAtualizacaoOnline === 'function') {
          fecharModalAtualizacaoOnline();
          return true;
        }
      }

      if (id === 'modalVisaoGeralEstoque' && typeof fecharModalVisaoGeralEstoque === 'function') {
        fecharModalVisaoGeralEstoque();
        return true;
      }

      if (id === 'clienteDetalhePanel' && typeof closeClienteDetalhe === 'function') {
        closeClienteDetalhe();
        return true;
      }

      if (id === 'receberAvulsoModal' && typeof closeReceberAvulsoModal === 'function') {
        closeReceberAvulsoModal();
        return true;
      }

      if (id === 'saleReceiptModal' && typeof startNewSale === 'function') {
        startNewSale();
        return true;
      }

      if (id === 'checkoutModal' && typeof saleSubmitting !== 'undefined' && saleSubmitting) {
        return false;
      }

      closeModal(id);
      return true;
    }

    function getTopmostOpenModal() {
      const allModals = Array.from(document.querySelectorAll('.modal-backdrop'));
      const openModals = [];

      allModals.forEach((el, domIndex) => {
        if (!el || el.id === 'appClosingOverlay') return;
        if (el.classList.contains('hidden')) return;
        if (el.style.display === 'none') return;
        const computed = window.getComputedStyle(el);
        if (computed.display === 'none' || computed.visibility === 'hidden') return;
        const zIndex = parseInt(computed.zIndex, 10);
        openModals.push({
          el,
          inert: Boolean(el.inert),
          zIndex: Number.isFinite(zIndex) ? zIndex : 1000,
          domIndex
        });
      });

      if (openModals.length === 0) return null;

      openModals.sort((a, b) => {
        if (a.inert !== b.inert) return a.inert ? 1 : -1;
        if (a.zIndex !== b.zIndex) return b.zIndex - a.zIndex;
        return b.domIndex - a.domIndex;
      });

      return openModals[0].el;
    }

    function closeTopmostModalOnEscape(e) {
      if (!e || e.key !== 'Escape' || e.defaultPrevented) return false;
      const topModal = getTopmostOpenModal();
      if (!topModal) return false;
      e.preventDefault();
      e.stopPropagation();
      return closeModalByElement(topModal);
    }

    window.addEventListener('keydown', closeTopmostModalOnEscape);
    window.closeTopmostModalOnEscape = closeTopmostModalOnEscape;
    window.getTopmostOpenModal = getTopmostOpenModal;
