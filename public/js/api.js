    let currentUser = null;
    let authToken = localStorage.getItem('pdv_token');
    let categoriesList = [];
    let loadedUsers = [];
    let searchDebounceTimeout = null;
    let posDebounceTimeout = null;



    function quickFill(u, p) {
      document.getElementById('username').value = u;
      document.getElementById('password').value = p;
    }

    function resolveImgSrc(src) {
      if (!src) return '';
      if (src.startsWith('media://') || src.startsWith('data:')) {
        return src;
      }
      const clean = src.replace(/^[/\\]+/, '');
      if (clean.startsWith('uploads/')) {
        return 'media://' + clean;
      }
      return src;
    }

    window.newProductSelectedBase64 = null;
    window.editProductSelectedBase64 = null;

    async function chooseProductImage(mode) {
      if (window.api && window.api.selecionarImagem) {
        try {
          const res = await window.api.selecionarImagem();
          if (res && res.sucesso && res.base64) {
            if (mode === 'new') {
              window.newProductSelectedBase64 = { base64Data: res.base64, filename: res.filename };
              const img = document.getElementById('previewImgElem');
              img.src = res.base64;
              img.classList.remove('hidden');
              document.getElementById('previewPlaceholder').classList.add('hidden');
            } else {
              window.editProductSelectedBase64 = { base64Data: res.base64, filename: res.filename };
              const img = document.getElementById('editPreviewImgElem');
              img.src = res.base64;
              img.classList.remove('hidden');
              document.getElementById('editPreviewPlaceholder').classList.add('hidden');
            }
            return;
          } else if (res && res.cancelado) {
            return;
          }
        } catch (e) {
          console.warn('Falha no diálogo nativo, usando file input:', e);
        }
      }
      const inputId = mode === 'new' ? 'newProdImgInput' : 'editProdImgInput';
      document.getElementById(inputId).click();
    }

    async function handleIpcRequest(endpoint, options = {}) {
      const method = (options.method || 'GET').toUpperCase();
      let body = options.body;
      if (typeof body === 'string') {
        try { body = JSON.parse(body); } catch (e) { }
      }
      const token = authToken || localStorage.getItem('pdv_token');

      let res;
      // 1. Autenticação
      if (endpoint === '/api/auth/login') {
        const username = body.username;
        const senha = body.senha || body.password;
        res = await window.api.login({ username, senha });
        if (!res.sucesso) throw new Error(res.erro || 'Falha no login');
        return res.dados;
      }
      if (endpoint === '/api/auth/me') {
        res = await window.api.getMe(token);
        if (!res.sucesso) throw new Error(res.erro || 'Sessão inválida');
        return res;
      }

      // 2. Usuários Admin
      if (endpoint === '/api/admin/usuarios') {
        if (method === 'GET') {
          res = await window.api.getUsuarios(token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
        if (method === 'POST') {
          res = await window.api.createUsuario(body, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
      }
      const senhaMatch = endpoint.match(/\/api\/admin\/usuarios\/(\d+)\/senha/);
      if (senhaMatch) {
        res = await window.api.updateSenhaUsuario({ targetUserId: senhaMatch[1], ...body }, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }
      const userMatch = endpoint.match(/\/api\/admin\/usuarios\/(\d+)$/);
      if (userMatch && method === 'DELETE') {
        res = await window.api.deleteUsuario({ targetUserId: userMatch[1] }, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }

      // 3. Categorias
      if (endpoint === '/api/categorias') {
        if (method === 'GET') {
          res = await window.api.getCategorias(token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
        if (method === 'POST') {
          res = await window.api.createCategoria(body, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
      }
      const catMatch = endpoint.match(/\/api\/categorias\/(\d+)/);
      if (catMatch) {
        const catId = catMatch[1];
        if (method === 'PUT') {
          res = await window.api.updateCategoria({ id: catId, dados: body }, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
        if (method === 'DELETE') {
          res = await window.api.deleteCategoria(catId, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
      }

      // 4. Produtos & Estoque
      const movimentarMatch = endpoint.match(/\/api\/produtos\/([^/?]+)\/movimentar/);
      if (movimentarMatch) {
        res = await window.api.movimentarEstoque({ produto_id: movimentarMatch[1], ...body }, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }
      if (endpoint === '/api/produtos/metricas-estoque') {
        res = await window.api.getMetricasEstoque(token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }
      if (endpoint === '/api/produtos/visao-geral-estoque') {
        if (typeof window.api?.getVisaoGeralEstoque === 'function') {
          try {
            res = await window.api.getVisaoGeralEstoque(token);
            if (res && res.sucesso) return res;
          } catch (ipcErr) {
            console.warn('[IPC] Falha em getVisaoGeralEstoque, ativando fallback:', ipcErr.message);
          }
        }
        // Fallback resiliente caso o processo Electron tenha sido aberto antes do reload do canal IPC
        const [resCats, resProds] = await Promise.all([
          window.api.getCategorias(token).catch(() => ({ sucesso: true, categorias: [] })),
          window.api.getProdutos({ limit: 1000 }, token).catch(() => ({ sucesso: true, produtos: [] }))
        ]);
        const categoriasList = resCats.categorias || [];
        const prodsList = resProds.produtos || [];

        const catMap = {};
        categoriasList.forEach(c => {
          catMap[c.id] = {
            categoria_id: c.id,
            categoria_nome: c.nome,
            total_produtos: 0,
            total_unidades: 0,
            valor_venda_total: 0,
            custo_total: 0
          };
        });

        let totalGeralUnidades = 0;
        let totalGeralVenda = 0;
        let totalGeralCusto = 0;
        let totalEsgotados = 0;
        let totalEstoqueBaixo = 0;

        prodsList.forEach(p => {
          const isAtivo = (p.ativo === 1 || p.ativo === '1' || p.ativo === true);
          if (!isAtivo) return;

          const qtd = Number(p.quantidade_estoque) || 0;
          const venda = Number(p.preco_venda) || 0;
          const custo = Number(p.preco_custo) || 0;

          totalGeralUnidades += qtd;
          totalGeralVenda += (qtd * venda);
          totalGeralCusto += (qtd * custo);

          if (qtd <= 0) totalEsgotados++;
          else if (qtd <= 5) totalEstoqueBaixo++;

          if (p.categoria_id && catMap[p.categoria_id]) {
            catMap[p.categoria_id].total_produtos++;
            catMap[p.categoria_id].total_unidades += qtd;
            catMap[p.categoria_id].valor_venda_total += (qtd * venda);
            catMap[p.categoria_id].custo_total += (qtd * custo);
          }
        });

        const categoriasOverview = Object.values(catMap).sort((a, b) => b.total_unidades - a.total_unidades);

        return {
          sucesso: true,
          dados: {
            totais: {
              total_produtos: prodsList.filter(p => p.ativo == 1).length,
              total_unidades: totalGeralUnidades,
              valor_venda_total: totalGeralVenda,
              custo_total: totalGeralCusto,
              total_categorias: categoriasList.length,
              total_esgotados: totalEsgotados,
              total_estoque_baixo: totalEstoqueBaixo
            },
            categorias: categoriasOverview,
            produtos: prodsList
          }
        };
      }
      if (endpoint === '/api/produtos/movimentacao') {
        res = await window.api.movimentarEstoque(body, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }
      if (endpoint === '/api/produtos/upload-imagem') {
        let payload = body;
        if (body instanceof FormData) {
          const file = body.get('imagem');
          if (file) {
            const base64Data = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
            payload = { base64Data, filename: file.name };
          }
        }
        res = await window.api.uploadImagem(payload, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }
      if (endpoint.startsWith('/api/produtos?')) {
        const urlParams = new URLSearchParams(endpoint.split('?')[1]);
        const params = Object.fromEntries(urlParams.entries());
        res = await window.api.getProdutos(params, token);
        if (!res.sucesso) throw new Error(res.erro);

        const buscaQuery = params.busca ? String(params.busca).trim() : '';
        if (buscaQuery && typeof matchesSearchText === 'function') {
          const baseParams = { ...params, limit: 100 };
          delete baseParams.busca;
          try {
            const firstPage = await window.api.getProdutos({ ...baseParams, page: 1 }, token);
            const candidates = firstPage?.sucesso && Array.isArray(firstPage.produtos) ? [...firstPage.produtos] : [];
            const totalPages = Math.min(Number(firstPage?.paginacao?.total_pages || 1), 10);
            for (let page = 2; page <= totalPages; page++) {
              const nextPage = await window.api.getProdutos({ ...baseParams, page }, token);
              if (nextPage?.sucesso && Array.isArray(nextPage.produtos)) {
                candidates.push(...nextPage.produtos);
              }
            }

            const merged = new Map();
            (Array.isArray(res.produtos) ? res.produtos : []).forEach(p => {
              if (p && p.id !== undefined && p.id !== null) merged.set(String(p.id), p);
            });
            candidates.forEach(p => {
              if (!p || p.id === undefined || p.id === null) return;
              const hay = `${p.nome || ''} ${p.id || ''} ${p.categoria_nome || ''}`;
              if (matchesSearchText(hay, buscaQuery) && !merged.has(String(p.id))) {
                merged.set(String(p.id), p);
              }
            });

            const requestedLimit = Math.max(1, parseInt(params.limit, 10) || 50);
            const mergedList = Array.from(merged.values());
            res.produtos = mergedList.slice(0, requestedLimit);
            res.paginacao = {
              ...(res.paginacao || {}),
              total: Math.max(Number(res.paginacao?.total || 0), mergedList.length)
            };
          } catch (fallbackErr) {
            console.warn('Fallback de busca de produtos:', fallbackErr?.message || fallbackErr);
          }
        }
        return res;
      }
      if (endpoint === '/api/produtos') {
        if (method === 'GET') {
          res = await window.api.getProdutos({}, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
        if (method === 'POST') {
          let payload = body;
          if (body instanceof FormData) {
            let imagemUrl = null;
            const file = body.get('imagem');
            if (file && typeof file === 'object' && file.size > 0) {
              const base64Data = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(file);
              });
              const uploadRes = await window.api.uploadImagem({ base64Data, filename: file.name }, token);
              if (uploadRes.sucesso) {
                imagemUrl = uploadRes.url;
              }
            }
            const rawId = body.get('id');
            payload = {
              id: rawId !== null && rawId !== undefined ? String(rawId).trim() : '',
              nome: body.get('nome') ? String(body.get('nome')).trim() : '',
              categoria_id: body.get('categoria_id') ? Number(body.get('categoria_id')) : null,
              quantidade_estoque: body.get('quantidade_estoque') !== null && body.get('quantidade_estoque') !== '' ? Number(body.get('quantidade_estoque')) : 0,
              preco_custo: body.get('preco_custo') !== null && body.get('preco_custo') !== '' ? Number(body.get('preco_custo')) : 0,
              preco_venda: body.get('preco_venda') !== null && body.get('preco_venda') !== '' ? Number(body.get('preco_venda')) : 0,
              data_validade: body.get('data_validade') ? String(body.get('data_validade')).trim() : null,
              imagem_path: imagemUrl
            };
          }
          res = await window.api.createProduto(payload, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
      }
      const prodMatch = endpoint.match(/\/api\/produtos\/([^/?]+)/);
      if (prodMatch) {
        const prodId = prodMatch[1];
        if (method === 'GET') {
          res = await window.api.getProdutoById(prodId, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
        if (method === 'PUT') {
          let payload = body;
          if (body instanceof FormData) {
            let imagemUrl = undefined;
            const file = body.get('imagem');
            if (file && typeof file === 'object' && file.size > 0) {
              const base64Data = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(file);
              });
              const uploadRes = await window.api.uploadImagem({ base64Data, filename: file.name }, token);
              if (uploadRes.sucesso) {
                imagemUrl = uploadRes.url;
              }
            }
            payload = {
              nome: body.get('nome') ? String(body.get('nome')).trim() : undefined,
              categoria_id: body.get('categoria_id') ? Number(body.get('categoria_id')) : undefined,
              preco_custo: body.get('preco_custo') !== null && body.get('preco_custo') !== '' ? Number(body.get('preco_custo')) : undefined,
              preco_venda: body.get('preco_venda') !== null && body.get('preco_venda') !== '' ? Number(body.get('preco_venda')) : undefined,
              data_validade: body.has('data_validade') ? (body.get('data_validade') ? String(body.get('data_validade')).trim() : null) : undefined,
              ativo: body.get('ativo') !== null ? Number(body.get('ativo')) : undefined
            };
            if (imagemUrl) {
              payload.imagem_path = imagemUrl;
            }
          }
          res = await window.api.updateProduto({ id: prodId, dados: payload }, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
        if (method === 'DELETE') {
          res = await window.api.deleteProduto(prodId, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
      }

      // 5. Vendas & Estorno
      const prepararEstornoMatch = endpoint.match(/\/api\/vendas\/(\d+)\/estorno\/preparar/);
      if (prepararEstornoMatch) {
        res = await window.api.prepararEstornoVenda(Number(prepararEstornoMatch[1]), token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }
      const restituicaoMatch = endpoint.match(/\/api\/vendas\/(\d+)\/restituicao/);
      if (restituicaoMatch) {
        res = await window.api.confirmarRestituicaoEstorno({ vendaId: Number(restituicaoMatch[1]), ...body }, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }
      const estornoMatch = endpoint.match(/\/api\/vendas\/(\d+)\/estorno/);
      if (estornoMatch) {
        res = await window.api.estornarVenda({ vendaId: Number(estornoMatch[1]), ...body }, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }
      const vendaMatch = endpoint.match(/\/api\/vendas\/(\d+)/);
      if (vendaMatch) {
        res = await window.api.getVendaById(vendaMatch[1], token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }
      if (endpoint === '/api/vendas' && method === 'POST') {
        const requiresClient =
          Number(body?.parcelas || 1) > 1
          || body?.a_prazo === true
          || body?.forma_pagamento === 'CREDITO_LOJA'
          || (Array.isArray(body?.pagamentos) && body.pagamentos.some(p => Number(p?.parcelas || 1) > 1 || p?.a_prazo === true || p?.forma_pagamento === 'CREDITO_LOJA'));
        if (requiresClient && !body?.cliente_id) {
          throw new Error('Vendas parceladas ou a prazo exigem um cliente vinculado.');
        }
        res = await window.api.processarVenda(body, token);
        if (!res.sucesso) throw new Error(res.erro);
        return { mensagem: 'Venda realizada com sucesso', venda: res.dados, ...res.dados };
      }

      // 6. Promoções
      if (endpoint === '/api/promocoes') {
        if (method === 'GET') {
          res = await window.api.getPromocoes(token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
        if (method === 'POST') {
          res = await window.api.createPromocao(body, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
      }
      const promoMatch = endpoint.match(/\/api\/promocoes\/(\d+)/);
      if (promoMatch) {
        const promoId = promoMatch[1];
        if (method === 'GET') {
          try {
            if (typeof window.api?.getPromocaoById === 'function') {
              res = await window.api.getPromocaoById(promoId, token);
              if (res && res.sucesso) return res;
            }
          } catch (ipcErr) {
            console.warn('[IPC fallback] getPromocaoById falhou ou handler nao registrado:', ipcErr);
          }
          throw new Error(res?.erro || 'Não foi possível carregar a promoção.');
        }
        if (method === 'PUT') {
          res = await window.api.updatePromocao({ ...(body || {}), id: Number(promoId) }, token);
          if (!res.sucesso) throw new Error(res.erro || 'Não foi possível atualizar a promoção.');
          return res;
        }
        if (method === 'DELETE') {
          res = await window.api.deletePromocao(promoId, token);
          if (!res.sucesso) throw new Error(res.erro);
          return res;
        }
      }

      // 7. Relatórios
      if (endpoint.startsWith('/api/relatorios/vendas')) {
        const queryStr = endpoint.includes('?') ? endpoint.split('?')[1] : '';
        const urlParams = new URLSearchParams(queryStr);
        const params = Object.fromEntries(urlParams.entries());
        res = await window.api.getRelatorioVendas(params, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res.dados;
      }
      if (endpoint.startsWith('/api/relatorios/exportar-csv')) {
        const queryStr = endpoint.includes('?') ? endpoint.split('?')[1] : '';
        const urlParams = new URLSearchParams(queryStr);
        const params = Object.fromEntries(urlParams.entries());
        res = await window.api.exportarCsvVendas(params, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res.csv;
      }
      if (endpoint.startsWith('/api/relatorios/movimentacoes-estoque/exportar-csv')) {
        const queryStr = endpoint.includes('?') ? endpoint.split('?')[1] : '';
        const urlParams = new URLSearchParams(queryStr);
        const params = Object.fromEntries(urlParams.entries());
        res = await window.api.exportarCsvMovimentacoesEstoque(params, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res.csv;
      }
      const matchMovDet = endpoint.match(/\/api\/relatorios\/movimentacoes-estoque\/(\d+)/);
      if (matchMovDet) {
        const movId = parseInt(matchMovDet[1], 10);
        res = await window.api.getDetalheMovimentacaoEstoque(movId, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res.dados;
      }
      if (endpoint.startsWith('/api/relatorios/movimentacoes-estoque')) {
        const queryStr = endpoint.includes('?') ? endpoint.split('?')[1] : '';
        const urlParams = new URLSearchParams(queryStr);
        const params = Object.fromEntries(urlParams.entries());
        res = await window.api.getRelatorioEstoqueMovimentacoes(params, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res.dados;
      }


      // 8. Clientes & Lembretes
      if (endpoint.startsWith('/api/clientes/lembretes-vencimento')) {
        const queryStr = endpoint.includes('?') ? endpoint.split('?')[1] : '';
        const urlParams = new URLSearchParams(queryStr);
        const dias = parseInt(urlParams.get('dias') || '7', 10);
        res = await window.api.getLembretesVencimento({ dias }, token);
        if (!res.sucesso) throw new Error(res.erro);
        return res;
      }

      // 9. Desligar
      if (endpoint === '/api/admin/desligar') {
        window.close();
        return { sucesso: true };
      }

      throw new Error(`Endpoint IPC não implementado: ${method} ${endpoint}`);
    }

    async function apiRequest(endpoint, options = {}) {
      if (window.api) {
        return await handleIpcRequest(endpoint, options);
      }

      const headers = { ...(options.headers || {}) };
      if (!(options.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
      }
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }

      let body = options.body;
      if (body && !(body instanceof FormData) && typeof body === 'object') {
        body = JSON.stringify(body);
      }

      const res = await fetch(endpoint, {
        ...options,
        headers,
        body
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.erro || `Erro HTTP ${res.status}`);
      }
      return data;
    }
