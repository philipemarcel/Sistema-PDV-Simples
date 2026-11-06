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

  // Sincronização de telemetria
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const res = syncObsidianVault(rootDir);
  assert.equal(res.version, pkg.version);
  assert.ok(res.servicesCount >= 17);
  assert.ok(res.tablesCount >= 16);
  assert.ok(res.ipcCount >= 84);
  assert.ok(res.vaultNotesCount >= 23);
  assert.ok(fs.existsSync(res.statusNotePath));
});
