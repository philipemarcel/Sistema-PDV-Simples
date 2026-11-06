    // Inicialização
    window.addEventListener('DOMContentLoaded', async () => {
      initWindowControls();
      await loadAndApplyCustomTheme();
      if (typeof initSearchClearButtons === 'function') initSearchClearButtons();
      if (authToken) {
        try {
          const res = await apiRequest('/api/auth/me');
          currentUser = res.usuario;
          renderApp();
        } catch (e) {
          logout();
        }
      }
    });

    // Login Form
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert('loginAlert');
      const username = document.getElementById('username').value.trim();
      const password = document.getElementById('password').value;

      try {
        const res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { username, password }
        });
        authToken = res.token;
        currentUser = res.usuario;
        localStorage.setItem('pdv_token', authToken);
        renderApp();
      } catch (err) {
        showAlert('loginAlert', err.message);
      }
    });


    async function logout() {
      localStorage.removeItem('pdv_token');
      authToken = null;
      currentUser = null;
      try {
        if (window.api && window.api.logout) {
          await window.api.logout();
        }
      } catch (e) { }
      document.getElementById('appShell').classList.add('hidden');
      document.getElementById('loginScreen').classList.remove('hidden');
      document.getElementById('loginForm').reset();
      hideAlert('loginAlert');
    }
