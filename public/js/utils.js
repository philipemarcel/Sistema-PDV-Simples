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
      const results = document.getElementById('posSearchResults');
      if (results) {
        results.style.display = 'none';
        results.innerHTML = '';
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
