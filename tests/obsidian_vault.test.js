import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncObsidianVault } from '../scripts/sync_obsidian_vault.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

test('Cofre Obsidian está estruturado, configurado e sincronizado com o repositório', () => {
  const vaultDir = path.join(rootDir, 'obsidian-vault');
  assert.ok(fs.existsSync(vaultDir), 'Diretório obsidian-vault deve existir');

  // Configuração nativa do Obsidian (.obsidian)
  assert.ok(fs.existsSync(path.join(vaultDir, '.obsidian', 'app.json')));
  assert.ok(fs.existsSync(path.join(vaultDir, '.obsidian', 'graph.json')));
  assert.ok(fs.existsSync(path.join(vaultDir, '.obsidian', 'bookmarks.json')));

  // Notas fundamentais de contexto e anti-compactação
  assert.ok(fs.existsSync(path.join(vaultDir, '00 - Índice Mestre (MOC)', '00 - Home & Mapa do Projeto.md')));
  assert.ok(fs.existsSync(path.join(vaultDir, '00 - Índice Mestre (MOC)', '01 - Escopo & Visão do Produto.md')));
  assert.ok(fs.existsSync(path.join(vaultDir, '00 - Índice Mestre (MOC)', '02 - Guia de Contexto Rápido para IA.md')));
  assert.ok(fs.existsSync(path.join(vaultDir, '05 - Mapa Visual (Canvas)', 'Arquitetura_Sistema_PDV.canvas')));

  // Regra estrita always-on e nota de registro contínuo (Modificações, Pendências e Falhas)
  const agentsMdPath = path.join(rootDir, 'AGENTS.md');
  const rulePath = path.join(rootDir, '.agents', 'rules', 'obsidian-context.md');
  const registerPath = path.join(
    vaultDir,
    '03 - Histórico de Versões & Changelog',
    'Registro de Modificações, Pendências e Falhas.md'
  );

  assert.ok(fs.existsSync(agentsMdPath), 'AGENTS.md deve existir na raiz do repositório');
  assert.ok(fs.existsSync(rulePath), '.agents/rules/obsidian-context.md deve existir');
  assert.ok(fs.existsSync(registerPath), 'Nota de Registro de Modificações, Pendências e Falhas deve existir');

  const agentsContent = fs.readFileSync(agentsMdPath, 'utf8');
  assert.match(agentsContent, /Modificações/);
  assert.match(agentsContent, /Pendências/);
  assert.match(agentsContent, /Falhas/);

  const ruleContent = fs.readFileSync(rulePath, 'utf8');
  assert.match(ruleContent, /^trigger:\s*always_on\b/m);
  assert.match(ruleContent, /Modificações/);
  assert.match(ruleContent, /Pendências/);
  assert.match(ruleContent, /Falhas/);

  const registerContent = fs.readFileSync(registerPath, 'utf8');
  assert.match(registerContent, /## 1\. Pendências Ativas/);
  assert.match(registerContent, /## 2\. Falhas e Erros Ativos/);
  assert.match(registerContent, /## 3\. Histórico de Modificações/);

  // Sincronização de telemetria
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const res = syncObsidianVault(rootDir);
  assert.equal(res.version, pkg.version);
  assert.equal(res.versionsAligned, true, `Versões divergentes: ${res.versionMismatches.join('; ')}`);
  assert.equal(res.governanceActive, true);
  assert.ok(res.servicesCount >= 18);
  assert.ok(res.tablesCount >= 18);
  assert.ok(res.ipcCount >= 92);
  assert.ok(res.vaultNotesCount >= 26);
  assert.ok(fs.existsSync(res.statusNotePath));
});
