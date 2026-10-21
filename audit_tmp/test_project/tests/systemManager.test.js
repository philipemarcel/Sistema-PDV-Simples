import test from 'node:test';
import assert from 'node:assert/strict';
import { SystemManagerService, DEFAULT_MASTER_CREDENTIALS, DEFAULT_LICENSE_INFO, DEFAULT_BACKUP_ROUTINE } from '../src/services/systemManagerService.js';
import { getDatabase } from '../src/config/database.js';

test('SystemManagerService: Acesso Mestre, Licença, Rotinas de Backup e Logs', async (t) => {
  const db = getDatabase();
  const service = new SystemManagerService(db);

  await t.test('1. Credenciais Master e Isolamento da tabela de operadores', () => {
    // Garante que o usuário gerenciador NUNCA está na tabela usuarios
    const rowUser = db.prepare(`SELECT * FROM usuarios WHERE username = ?`).get(DEFAULT_MASTER_CREDENTIALS.username);
    assert.equal(rowUser, undefined, 'Gerenciador do sistema NÃO pode existir na tabela usuarios');

    // Garante que está armazenado com segurança em configuracoes
    const rowConfig = db.prepare(`SELECT valor FROM configuracoes WHERE chave = 'master_credentials'`).get();
    assert.ok(rowConfig, 'Credenciais master devem existir na tabela configuracoes');
  });

  await t.test('2. Autenticação Master com sucesso e falhas', () => {
    // Tentativa inválida: senha incorreta
    assert.throws(() => {
      service.login(DEFAULT_MASTER_CREDENTIALS.username, 'senha_errada');
    }, /inválidas/);

    // Tentativa inválida: usuário inexistente
    assert.throws(() => {
      service.login('usuario_inexistente', DEFAULT_MASTER_CREDENTIALS.senha_padrao);
    }, /inválidas/);

    // Sucesso
    const res = service.login(DEFAULT_MASTER_CREDENTIALS.username, DEFAULT_MASTER_CREDENTIALS.senha_padrao);
    assert.ok(res.token, 'Deve retornar token JWT');
    assert.equal(res.usuario.cargo, 'GERENCIADOR');
    assert.equal(res.usuario.nivel_acesso, 'MASTER');
  });

  await t.test('3. Atualização da Senha Mestre do Gerenciador', () => {
    // Falha com senha atual incorreta
    assert.throws(() => {
      service.updateMasterPassword('senha_errada', 'novaSenha2026!');
    }, /incorreta/);

    // Sucesso
    const updateRes = service.updateMasterPassword(DEFAULT_MASTER_CREDENTIALS.senha_padrao, 'novaSenha2026!');
    assert.equal(updateRes.sucesso, true);

    // Login com nova senha
    const loginNovo = service.login(DEFAULT_MASTER_CREDENTIALS.username, 'novaSenha2026!');
    assert.ok(loginNovo.token);

    // Restaura para a padrão para manter consistência dos testes subsequentes
    service.updateMasterPassword('novaSenha2026!', DEFAULT_MASTER_CREDENTIALS.senha_padrao);
  });

  await t.test('4. Licença do Sistema: Leitura e Ativação', () => {
    const lic = service.getLicenseInfo();
    assert.ok(lic.chave);
    assert.equal(lic.status, 'ATIVA');

    // Ativa nova chave de licença
    const novaChave = 'PDV-PRO-2026-TEST-ABCD-EFGH';
    const ativada = service.activateLicense(novaChave, 'Empresa Teste LTDA', '99.888.777/0001-11');
    assert.equal(ativada.chave, novaChave);
    assert.equal(ativada.titular, 'Empresa Teste LTDA');
    assert.equal(ativada.documento, '99.888.777/0001-11');

    const recuperada = service.getLicenseInfo();
    assert.equal(recuperada.chave, novaChave);
  });

  await t.test('5. Rotina de Backup: Consulta e Configuração', () => {
    const bkpCfg = service.getBackupRoutineConfig();
    assert.ok(bkpCfg.intervalo_horas >= 1);
    assert.ok(bkpCfg.horario_diario);

    // Salva nova rotina
    const salva = service.saveBackupRoutineConfig({
      intervalo_horas: 4,
      horario_diario: '23:30',
      backup_ao_fechar: 1,
      max_arquivos_retencao: 45
    });
    assert.equal(salva.intervalo_horas, 4);
    assert.equal(salva.horario_diario, '23:30');
    assert.equal(salva.max_arquivos_retencao, 45);

    const bkpRecuperado = service.getBackupRoutineConfig();
    assert.equal(bkpRecuperado.intervalo_horas, 4);
    assert.equal(bkpRecuperado.horario_diario, '23:30');
  });

  await t.test('6. Logs Forenses do Sistema, Rastreio de Erros e Sanitização', () => {
    // 6.1 Insere log com erro real, stack trace e dados sensíveis para sanitização
    const erroSimulado = new Error('Falha simulada de constraint SQL');
    erroSimulado.code = 'SQLITE_CONSTRAINT_TEST';

    service.logEvent({
      nivel: 'ERRO',
      modulo: 'PDV',
      acao: 'FALHA_PROCESSAR_VENDA',
      mensagem: 'Erro ao processar checkout para cliente teste',
      erro: erroSimulado,
      contexto: {
        cliente_id: 42,
        valor: 159.90,
        senha: 'super_secret_password',
        adminSenha: 'admin_secret_pass',
        token: 'jwt_token_secret'
      },
      usuarioId: 1
    });

    service.logEvent({
      nivel: 'AVISO',
      modulo: 'ESTOQUE',
      acao: 'ESTOQUE_BAIXO_ALERTA',
      mensagem: 'Produto #10 atingiu estoque mínimo',
      contexto: { produto_id: 10, estoque_atual: 2 }
    });

    // 6.2 Valida recuperação e sanitização
    const logsErros = service.getSystemLogs({ tipo: 'ERROS', limit: 20 });
    assert.ok(logsErros.logs.length > 0);
    assert.ok(logsErros.erros24h > 0);

    const logAlvo = logsErros.logs.find(l => l.acao === 'FALHA_PROCESSAR_VENDA');
    assert.ok(logAlvo, 'O log de erro registrado deve ser retornado');
    assert.equal(logAlvo.nivel, 'ERRO');
    assert.equal(logAlvo.modulo, 'PDV');
    assert.equal(logAlvo.hasError, true);
    assert.equal(logAlvo.hasDetails, true);

    // Valida detalhes estruturados
    assert.ok(logAlvo.detalhesObj, 'detalhesObj deve ser objeto parseado');
    assert.equal(logAlvo.detalhesObj.erro.message, 'Falha simulada de constraint SQL');
    assert.equal(logAlvo.detalhesObj.erro.code, 'SQLITE_CONSTRAINT_TEST');
    assert.ok(logAlvo.detalhesObj.erro.stack.includes('Falha simulada de constraint SQL'));

    // Valida ambiente técnico
    assert.ok(logAlvo.detalhesObj.ambiente);
    assert.ok(logAlvo.detalhesObj.ambiente.plataforma);
    assert.ok(logAlvo.detalhesObj.ambiente.processo_pid);
    assert.ok(logAlvo.detalhesObj.ambiente.memoria_heap_usada_mb > 0);

    // Valida SANITIZAÇÃO de segurança de senhas
    assert.equal(logAlvo.detalhesObj.contexto.senha, '[PROTEGIDO]');
    assert.equal(logAlvo.detalhesObj.contexto.adminSenha, '[PROTEGIDO]');
    assert.equal(logAlvo.detalhesObj.contexto.token, '[PROTEGIDO]');
    assert.equal(logAlvo.detalhesObj.contexto.cliente_id, 42);

    // 6.3 Valida filtros por módulo
    const logsPdv = service.getSystemLogs({ tipo: 'PDV', limit: 20 });
    assert.ok(logsPdv.logs.some(l => l.modulo === 'PDV'));

    const logsEstoque = service.getSystemLogs({ tipo: 'ESTOQUE', limit: 20 });
    assert.ok(logsEstoque.logs.some(l => l.modulo === 'ESTOQUE'));

    // 6.4 Valida busca por texto
    const logsBusca = service.getSystemLogs({ busca: 'checkout para cliente', limit: 10 });
    assert.ok(logsBusca.logs.some(l => l.acao === 'FALHA_PROCESSAR_VENDA'));
  });

  await t.test('7. Diagnósticos do Sistema', () => {
    const diag = service.getSystemDiagnostics();
    assert.equal(diag.integrityCheck, 'ok');
    assert.ok(diag.contadores);
    assert.ok(diag.ambiente.nodeVersion);
  });
});
