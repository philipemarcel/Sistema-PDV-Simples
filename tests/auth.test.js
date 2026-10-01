import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { getDatabase, closeDatabase } from '../src/config/database.js';
import { seedUsers } from '../src/db/seed.js';

describe('Módulo 1: Modelagem de Dados, Autenticação e Segurança', () => {
  let server;
  let baseUrl;
  let adminToken;
  let caixaToken;
  let db;

  // Helper para requisições HTTP locais sem dependências externas
  async function request(path, options = {}) {
    const url = `${baseUrl}${path}`;
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const body = options.body ? JSON.stringify(options.body) : undefined;

    const res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body
    });

    const data = await res.json().catch(() => null);
    return { status: res.status, body: data };
  }

  before(async () => {
    // Usar banco em memória para isolar completamente os testes
    db = getDatabase(':memory:');
    seedUsers(db);

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    closeDatabase();
  });

  // ==========================================
  // 1. TESTES DE MODELAGEM E BANCO DE DADOS
  // ==========================================
  describe('1. Modelagem do Banco e Integridade dos Índices', () => {
    test('Todas as tabelas principais devem existir no banco de dados', () => {
      const tabelasEsperadas = [
        'usuarios', 'sessoes', 'categorias', 'produtos', 
        'movimentacoes_estoque', 'vendas', 'itens_venda', 
        'devolucoes', 'promocoes', 'auditoria_logs'
      ];

      for (const tabela of tabelasEsperadas) {
        const row = db.prepare(`
          SELECT name FROM sqlite_master WHERE type='table' AND name = ?
        `).get(tabela);
        assert.ok(row, `Tabela "${tabela}" deveria ter sido criada.`);
      }
    });

    test('Os índices de alta performance devem estar presentes', () => {
      const indicesEsperados = [
        'idx_produtos_nome',
        'idx_produtos_categoria',
        'idx_vendas_criado_em',
        'idx_vendas_status',
        'idx_itens_venda_venda_id',
        'idx_usuarios_username'
      ];

      for (const idx of indicesEsperados) {
        const row = db.prepare(`
          SELECT name FROM sqlite_master WHERE type='index' AND name = ?
        `).get(idx);
        assert.ok(row, `Índice "${idx}" deveria existir.`);
      }
    });

    test('Senhas no banco nunca devem estar em texto puro (devem ser hash bcrypt)', () => {
      const usuarios = db.prepare('SELECT username, senha_hash FROM usuarios').all();
      assert.ok(usuarios.length >= 2, 'Deveria haver pelo menos 2 usuários de seed.');

      for (const u of usuarios) {
        assert.notStrictEqual(u.senha_hash, 'admin123', 'Senha do admin não pode estar em texto puro!');
        assert.notStrictEqual(u.senha_hash, 'caixa123', 'Senha do caixa não pode estar em texto puro!');
        // Bcrypt hashes começam com $2a$ ou $2b$
        assert.match(u.senha_hash, /^\$2[ab]\$\d{2}\$/, `Hash de ${u.username} deve ser padrão bcrypt válido.`);
      }
    });
  });

  // ==========================================
  // 2. TESTES DE AUTENTICAÇÃO E LOGIN
  // ==========================================
  describe('2. Autenticação e Geração de Sessão / Token', () => {
    test('Login com credenciais válidas de ADMIN gera token JWT e retorna dados corretos', async () => {
      const res = await request('/api/auth/login', {
        method: 'POST',
        body: { username: 'admin', password: 'admin123' }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.token, 'Deve retornar token JWT');
      assert.strictEqual(res.body.usuario.cargo, 'ADMIN');
      assert.strictEqual(res.body.usuario.username, 'admin');
      assert.strictEqual(res.body.usuario.senha_hash, undefined, 'Nunca deve expor senha_hash');

      adminToken = res.body.token;
    });

    test('Login com credenciais válidas de CAIXA gera token JWT e papel CAIXA', async () => {
      const res = await request('/api/auth/login', {
        method: 'POST',
        body: { username: 'caixa1', password: 'caixa123' }
      });

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.token);
      assert.strictEqual(res.body.usuario.cargo, 'CAIXA');
      assert.strictEqual(res.body.usuario.username, 'caixa1');

      caixaToken = res.body.token;
    });

    test('Login com senha incorreta deve ser rejeitado com 401', async () => {
      const res = await request('/api/auth/login', {
        method: 'POST',
        body: { username: 'admin', password: 'senha_errada_123' }
      });

      assert.strictEqual(res.status, 401);
      assert.ok(res.body.erro);
    });

    test('Login com usuário inexistente deve ser rejeitado com 401 sem vazar detalhes', async () => {
      const res = await request('/api/auth/login', {
        method: 'POST',
        body: { username: 'usuario_fantasma', password: 'qualquer_senha' }
      });

      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.erro, 'Credenciais inválidas ou usuário inativo.');
    });
  });

  // ==========================================
  // 3. TESTES DE SEGURANÇA E CONTROLE DE ACESSO (RBAC)
  // ==========================================
  describe('3. Controle de Acesso e Blindagem de Rotas', () => {
    test('Acesso a rota protegida sem token deve retornar 401 Unauthorized', async () => {
      const res = await request('/api/auth/me');
      assert.strictEqual(res.status, 401);
      assert.ok(res.body.erro.includes('Token de autenticação não fornecido'));
    });

    test('Acesso com token adulterado deve retornar 401', async () => {
      const res = await request('/api/auth/me', {
        headers: { Authorization: 'Bearer token_invalido_123' }
      });
      assert.strictEqual(res.status, 401);
    });

    test('Usuário autenticado pode consultar o próprio perfil (/api/auth/me)', async () => {
      const res = await request('/api/auth/me', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.usuario.username, 'admin');
      assert.strictEqual(res.body.usuario.senha_hash, undefined);
    });

    test('Operador de CAIXA NÃO pode acessar rota exclusiva de ADMIN (/api/admin/usuarios) - Retorna 403', async () => {
      const res = await request('/api/admin/usuarios', {
        headers: { Authorization: `Bearer ${caixaToken}` }
      });
      assert.strictEqual(res.status, 403);
      assert.ok(res.body.erro.includes('Acesso negado'));
    });

    test('ADMIN autenticado PODE acessar rota administrativa (/api/admin/usuarios)', async () => {
      const res = await request('/api/admin/usuarios', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body.usuarios));
      assert.ok(res.body.usuarios.length >= 2);
    });
  });

  // ==========================================
  // 4. TESTES DE VALIDAÇÃO DE SENHA DO ADMIN (SUDO MODE)
  // ==========================================
  describe('4. Ação Sensível e Validação de Senha do Administrador', () => {
    test('Validação de senha do admin com senha correta retorna sucesso', async () => {
      const res = await request('/api/auth/verify-admin-password', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { senhaAtual: 'admin123' }
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.valido, true);
    });

    test('Validação de senha do admin com senha incorreta retorna 403 Forbidden', async () => {
      const res = await request('/api/auth/verify-admin-password', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { senhaAtual: 'senha_incorreta' }
      });

      assert.strictEqual(res.status, 403);
      assert.ok(res.body.erro.includes('Senha do administrador incorreta'));
    });

    test('Tentativa de alterar senha de outro usuário SEM fornecer senha do admin falha com 400', async () => {
      // Obter ID do caixa1
      const usersRes = await request('/api/admin/usuarios', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const caixaUser = usersRes.body.usuarios.find(u => u.username === 'caixa1');

      const res = await request(`/api/admin/usuarios/${caixaUser.id}/senha`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { novaSenha: 'novaSenha123' } // Não enviou senhaAdminAtual
      });

      assert.strictEqual(res.status, 400);
      assert.ok(res.body.erro.includes('obrigatório informar a senha atual do administrador'));
    });

    test('Tentativa de alterar senha com senha do admin INCORRETA falha com 403', async () => {
      const usersRes = await request('/api/admin/usuarios', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const caixaUser = usersRes.body.usuarios.find(u => u.username === 'caixa1');

      const res = await request(`/api/admin/usuarios/${caixaUser.id}/senha`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          senhaAdminAtual: 'senha_admin_falsa',
          novaSenha: 'novaSenha123'
        }
      });

      assert.strictEqual(res.status, 403);
      assert.ok(res.body.erro.includes('Senha atual do administrador incorreta'));
    });

    test('Alteração de senha com senha do admin CORRETA tem sucesso e permite login com nova senha', async () => {
      const usersRes = await request('/api/admin/usuarios', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const caixaUser = usersRes.body.usuarios.find(u => u.username === 'caixa1');

      const res = await request(`/api/admin/usuarios/${caixaUser.id}/senha`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          senhaAdminAtual: 'admin123',
          novaSenha: 'novaSenhaSecreta999'
        }
      });

      assert.strictEqual(res.status, 200);

      // Testa se o caixa consegue logar com a nova senha
      const loginRes = await request('/api/auth/login', {
        method: 'POST',
        body: { username: 'caixa1', password: 'novaSenhaSecreta999' }
      });
      assert.strictEqual(loginRes.status, 200);
      assert.ok(loginRes.body.token);

      // Testa se a senha antiga não funciona mais
      const loginAntigaRes = await request('/api/auth/login', {
        method: 'POST',
        body: { username: 'caixa1', password: 'caixa123' }
      });
      assert.strictEqual(loginAntigaRes.status, 401);
    });

    test('Tentativas de validação e alterações sensíveis geram logs de auditoria', () => {
      const logs = db.prepare('SELECT * FROM auditoria_logs ORDER BY id DESC').all();
      assert.ok(logs.length > 0, 'Deveriam existir logs gravados na auditoria');
      const acoes = logs.map(l => l.acao);
      assert.ok(acoes.includes('VALIDACAO_SENHA_ADMIN_SUCESSO'), 'Deve ter registrado sucesso');
      assert.ok(acoes.includes('VALIDACAO_SENHA_ADMIN_FALHA'), 'Deve ter registrado falha');
      assert.ok(acoes.includes('ALTERACAO_SENHA_USUARIO'), 'Deve ter registrado alteração de senha');
    });
  });

  // ==========================================
  // 5. TESTES DE RESISTÊNCIA A INJEÇÃO SQL
  // ==========================================
  describe('5. Blindagem contra Injeção SQL', () => {
    test('Tentativa de SQL Injection no login deve falhar de forma segura', async () => {
      const payloads = [
        "' OR '1'='1",
        "admin' --",
        "'; DROP TABLE usuarios; --"
      ];

      for (const payload of payloads) {
        const res = await request('/api/auth/login', {
          method: 'POST',
          body: { username: payload, password: 'qualquer_coisa' }
        });
        assert.strictEqual(res.status, 401);
      }

      // Garante que a tabela de usuários continua íntegra
      const userCount = db.prepare('SELECT COUNT(*) as count FROM usuarios').get();
      assert.ok(userCount.count >= 2, 'Tabela de usuários não foi afetada por injeção SQL');
    });
  });
});
