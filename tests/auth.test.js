import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {getDatabase,closeDatabase} from '../src/config/database.js';
import {AuthService} from '../src/services/authService.js';
import {SessionService} from '../src/services/sessionService.js';
const db=getDatabase(),auth=new AuthService(db),sessions=new SessionService(auth,{db});
after(closeDatabase);
test('login seguro, token inventado e logout',()=>{
  assert.throws(()=>auth.login('admin','errada'),/inválidas/);
  const login=auth.login('admin','admin123'); sessions.start(login);
  assert.equal(login.usuario.senha_hash,undefined);
  assert.equal(sessions.getUser(login.token).cargo,'ADMIN');
  assert.equal(sessions.getUser('inventado'),null);
  sessions.end(); assert.equal(sessions.getUser(login.token),null);
});
test('cargo vigente, bloqueio e mudança de senha invalidam privilégios',()=>{
  const login=auth.login('admin','admin123'); sessions.start(login);
  db.prepare("UPDATE usuarios SET cargo='CAIXA' WHERE id=1").run();
  assert.equal(sessions.getUser(login.token).cargo,'CAIXA');
  db.prepare('UPDATE usuarios SET ativo=0 WHERE id=1').run();
  assert.equal(sessions.getUser(login.token),null);
  db.prepare("UPDATE usuarios SET ativo=1,senha_hash='alterado' WHERE id=1").run();
  assert.equal(sessions.getUser(login.token),null);
});
