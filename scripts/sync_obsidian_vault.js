#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function extractIssVersion(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath, 'utf8');
  const match = content.match(/#define\s+MyAppVersion\s+"([^"]+)"/);
  return match ? match[1] : null;
}

export function syncObsidianVault(customRoot = rootDir) {
  const pkgPath = path.join(customRoot, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const version = pkg.version;
  const today = new Date().toISOString().slice(0, 10);

  // 0. Verificação de sincronia de versões (package.json, package-lock.json, installer.iss, patch_installer.iss)
  const versionMismatches = [];
  const pkgLockPath = path.join(customRoot, 'package-lock.json');
  if (fs.existsSync(pkgLockPath)) {
    const pkgLock = JSON.parse(fs.readFileSync(pkgLockPath, 'utf8'));
    if (pkgLock.version !== version) {
      versionMismatches.push(`package-lock.json (${pkgLock.version || 'ausente'}) != ${version}`);
    }
  }
  const installerVersion = extractIssVersion(path.join(customRoot, 'installer.iss'));
  if (installerVersion !== null && installerVersion !== version) {
    versionMismatches.push(`installer.iss (${installerVersion}) != ${version}`);
  }
  const patchInstallerVersion = extractIssVersion(path.join(customRoot, 'patch_installer.iss'));
  if (patchInstallerVersion !== null && patchInstallerVersion !== version) {
    versionMismatches.push(`patch_installer.iss (${patchInstallerVersion}) != ${version}`);
  }
  const versionsAligned = versionMismatches.length === 0;

  // 1. Inventário de Serviços
  const servicesDir = path.join(customRoot, 'src', 'services');
  const serviceFiles = fs.existsSync(servicesDir)
    ? fs.readdirSync(servicesDir).filter(f => f.endsWith('.js')).sort()
    : [];

  // 2. Inventário de Tabelas SQLite no schema.sql
  const schemaPath = path.join(customRoot, 'src', 'db', 'schema.sql');
  const schemaSql = fs.existsSync(schemaPath) ? fs.readFileSync(schemaPath, 'utf8') : '';
  const tableMatches = [...schemaSql.matchAll(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([a-zA-Z0-9_]+)/gi)];
  const tables = tableMatches.map(m => m[1]);
  if (!tables.includes('patch_historico')) tables.push('patch_historico');

  // 3. Inventário de Testes Automatizados
  const testsDir = path.join(customRoot, 'tests');
  const testFiles = fs.existsSync(testsDir)
    ? fs.readdirSync(testsDir).filter(f => f.endsWith('.test.js')).sort()
    : [];

  // 4. Contagem de Canais IPC em preload.cjs
  const preloadPath = path.join(customRoot, 'preload.cjs');
  const preloadContent = fs.existsSync(preloadPath) ? fs.readFileSync(preloadPath, 'utf8') : '';
  const ipcCalls = [...preloadContent.matchAll(/ipcRenderer\.invoke\(\s*['"]([^'"]+)['"]/g)].map(m => m[1]);

  // 5. Governança e Registro Contínuo (AGENTS.md, .agents/rules/obsidian-context.md, Registro de Modificações)
  const agentsMdExists = fs.existsSync(path.join(customRoot, 'AGENTS.md'));
  const rulePath = path.join(customRoot, '.agents', 'rules', 'obsidian-context.md');
  const ruleExists = fs.existsSync(rulePath);
  const ruleAlwaysOn = ruleExists && /^trigger:\s*always_on\b/m.test(fs.readFileSync(rulePath, 'utf8'));

  const targetVault = path.join(customRoot, 'obsidian-vault');
  const registerNotePath = path.join(
    targetVault,
    '03 - Histórico de Versões & Changelog',
    'Registro de Modificações, Pendências e Falhas.md'
  );
  const registerExists = fs.existsSync(registerNotePath);

  // 6. Inventário de Notas no Cofre Obsidian
  const vaultNotes = [];
  function walkVault(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkVault(full);
      } else if (entry.name.endsWith('.md') || entry.name.endsWith('.canvas')) {
        vaultNotes.push(path.relative(targetVault, full).replace(/\\/g, '/'));
      }
    }
  }
  walkVault(targetVault);

  const mocDir = path.join(targetVault, '00 - Índice Mestre (MOC)');
  fs.mkdirSync(mocDir, { recursive: true });

  const statusNotePath = path.join(mocDir, '99 - Status Automático do Repositório.md');
  const governanceStatus = (agentsMdExists && ruleAlwaysOn && registerExists)
    ? 'Ativa (`AGENTS.md` + `always_on` + Registro Contínuo)'
    : 'Incompleta';
  const versionSyncStatus = versionsAligned
    ? `\`v${version}\` (Alinhada)`
    : `\`v${version}\` (**Divergente**: ${versionMismatches.join('; ')})`;

  const content = `---
title: "99 - Status Automático do Repositório"
aliases:
  - Status do Repositório
  - Telemetria do Projeto
tags:
  - moc
  - status
  - telemetria
versao: "${version}"
atualizado_em: "${today}"
gerado_por: "scripts/sync_obsidian_vault.js"
---

# 99 - Status Automático do Repositório

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[02 - Guia de Contexto Rápido para IA]] • [[Registro de Modificações, Pendências e Falhas]] • [[Linha do Tempo de Versões]]

> [!success] Sincronização Automática Ativa (\`npm run obsidian:sync\`)
> Esta nota é gerada e atualizada automaticamente por \`scripts/sync_obsidian_vault.js\` a partir da inspeção direta do código-fonte, esquema SQLite, regras de governança e suíte de testes.

---

## 1. Indicadores Estruturais da Versão \`v${version}\`

| Métrica do Projeto | Valor Atual | Fonte Verificada |
| :--- | :---: | :--- |
| **Versão Oficial do Sistema** | ${versionSyncStatus} | \`package.json\` / \`package-lock.json\` / \`installer.iss\` / \`patch_installer.iss\` |
| **Regra Estrita do Cofre** | ${governanceStatus} | \`AGENTS.md\` / \`.agents/rules/obsidian-context.md\` / \`Registro de Modificações\` |
| **Serviços de Domínio (\`src/services/\`)** | **${serviceFiles.length}** | \`src/services/*.js\` |
| **Tabelas SQLite Mapeadas** | **${tables.length}** | \`src/db/schema.sql\` + \`patchService.js\` |
| **Canais IPC Expostos no Preload** | **${ipcCalls.length}** | \`preload.cjs\` |
| **Arquivos de Teste (\`tests/*.test.js\`)** | **${testFiles.length}** | \`tests/\` |
| **Notas & Mapas no Cofre Obsidian** | **${vaultNotes.length}** | \`obsidian-vault/\` |

---

## 2. Serviços de Backend Ativos (${serviceFiles.length})

${serviceFiles.map(f => `- \`src/services/${f}\``).join('\n')}

---

## 3. Tabelas SQLite Ativas (${tables.length})

${tables.map(t => `- \`${t}\``).join('\n')}

---

## 4. Suítes de Teste Automatizadas (${testFiles.length})

${testFiles.map(t => `- \`tests/${t}\``).join('\n')}
`;

  fs.writeFileSync(statusNotePath, content, 'utf8');
  return {
    version,
    versionsAligned,
    versionMismatches,
    governanceActive: agentsMdExists && ruleAlwaysOn && registerExists,
    servicesCount: serviceFiles.length,
    tablesCount: tables.length,
    ipcCount: ipcCalls.length,
    testFilesCount: testFiles.length,
    vaultNotesCount: vaultNotes.length,
    statusNotePath
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const res = syncObsidianVault();
  console.log(`[OBSIDIAN SYNC] Cofre sincronizado com sucesso para v${res.version} (${res.vaultNotesCount} arquivos no cofre).`);
  if (!res.versionsAligned) {
    console.warn(`[OBSIDIAN SYNC][AVISO] Versões divergentes detectadas: ${res.versionMismatches.join('; ')}`);
  }
}
