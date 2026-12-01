#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PatchService } from '../src/services/patchService.js';
import { syncBundledUpdateAuthFromEnv } from '../src/config/bundledUpdateAuth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

console.log('\x1b[36m==========================================================\x1b[0m');
console.log('\x1b[36m  GERADOR DE PATCHES INCREMENTAIS - PDV SIMPLES PHYSTEMS  \x1b[0m');
console.log('\x1b[36m  (Pacotes ultra-leves apenas com modificações de código) \x1b[0m');
console.log('\x1b[36m==========================================================\x1b[0m\n');

function bumpSemVer(currentVersion, bumpType = 'patch') {
  const parts = String(currentVersion || '1.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  while (parts.length < 3) parts.push(0);

  if (bumpType === 'major') {
    return `${parts[0] + 1}.0.0`;
  }
  if (bumpType === 'minor') {
    return `${parts[0]}.${parts[1] + 1}.0`;
  }
  if (bumpType === 'patch' || !bumpType) {
    return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
  }
  // Caso o usuário tenha informado uma versão explícita (ex: 1.6.0)
  return String(bumpType).replace(/^v/i, '').trim();
}

function syncProjectVersionFiles(newVersion) {
  // 1. Atualiza package.json
  const pkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.version = newVersion;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  }

  // 2. Atualiza installer.iss e patch_installer.iss
  for (const issName of ['installer.iss', 'patch_installer.iss']) {
    const issPath = path.join(rootDir, issName);
    if (fs.existsSync(issPath)) {
      const content = fs.readFileSync(issPath, 'utf8');
      const updated = content.replace(/#define\s+MyAppVersion\s+"[^"]+"/g, `#define MyAppVersion "${newVersion}"`);
      fs.writeFileSync(issPath, updated, 'utf8');
    }
  }
}

async function main() {
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf8')) : { version: '1.0.0' };
  const currentVersion = pkg.version || '1.0.0';

  const args = process.argv.slice(2);
  const firstArg = args[0];
  const isExplicitVersionOrBump = firstArg && (/^\d+\.\d+\.\d+/.test(firstArg) || ['patch', 'minor', 'major', 'keep'].includes(firstArg.toLowerCase()));

  let targetVersion;
  let descArg;

  if (!firstArg) {
    targetVersion = bumpSemVer(currentVersion, 'patch');
    descArg = 'Atualização cumulativa de código, segurança e melhorias de interface';
  } else if (firstArg.toLowerCase() === 'keep') {
    targetVersion = currentVersion;
    descArg = args.slice(1).join(' ') || 'Atualização cumulativa de código, segurança e melhorias de interface';
  } else if (isExplicitVersionOrBump) {
    targetVersion = bumpSemVer(currentVersion, firstArg.toLowerCase());
    descArg = args.slice(1).join(' ') || 'Atualização cumulativa de código, segurança e melhorias de interface';
  } else {
    targetVersion = bumpSemVer(currentVersion, 'patch');
    descArg = args.join(' ');
  }

  console.log(`\x1b[33m[1/4] Atualizando versão do projeto: v${currentVersion} -> v${targetVersion}...\x1b[0m`);
  syncProjectVersionFiles(targetVersion);

  console.log(`\x1b[33m[2/4] Identificando arquivos de código para empacotamento...\x1b[0m`);

  if (!process.env.PDV_TEST_ROOT && process.env.NODE_ENV !== 'test') {
    const authSync = syncBundledUpdateAuthFromEnv(rootDir);
    if (authSync.configured) {
      console.log(`\x1b[32m  • Autenticação somente leitura embutida (${authSync.repo}).\x1b[0m`);
    } else {
      console.log('\x1b[33m  • Aviso: GITHUB_INSTALLER_TOKEN ausente no .env; pacote será gerado sem token embutido.\x1b[0m');
    }
  }

  const patchService = new PatchService(false, rootDir);

  const outDir = path.join(rootDir, 'dist', 'patches');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  console.log(`\x1b[33m[3/4] Compactando patch e gerando hashes de integridade SHA-256...\x1b[0m`);
  const res = await patchService.createPatchPackage({
    version: targetVersion,
    description: descArg,
    outputDir: outDir,
    outputName: `Patch_PDVSimplesPhystems_v${targetVersion}.phypatch`
  });

  console.log(`\n\x1b[32m==========================================================\x1b[0m`);
  console.log(`\x1b[32m  PATCH INCREMENTAL GERADO COM SUCESSO!                   \x1b[0m`);
  console.log(`\x1b[32m==========================================================\x1b[0m`);
  console.log(`\x1b[37mArquivo:    ${res.outputPath}\x1b[0m`);
  console.log(`\x1b[37mVersão:     v${res.version}\x1b[0m`);
  console.log(`\x1b[37mIdentificador: ${res.patchId}\x1b[0m`);
  console.log(`\x1b[37mArquivos:   ${res.arquivosCount} arquivos de código\x1b[0m`);
  console.log(`\x1b[37mTamanho:    ${res.tamanhoFormatado}\x1b[0m`);
  console.log(`\x1b[37mDescrição:  ${res.manifesto.description}\x1b[0m`);
  console.log(`\n\x1b[36mDICA DE DISTRIBUIÇÃO:\x1b[0m`);
  console.log(`• Envie este arquivo (.phypatch) para o cliente.`);
  console.log(`• O cliente pode instalá-lo diretamente no Gerenciador de Sistema -> Aba Patches.`);
  console.log(`• O banco de dados SQLite e personalizações NÃO serão alterados nem perdidos.\x1b[0m\n`);
}

main().catch(err => {
  console.error('\x1b[31m[ERRO AO GERAR PATCH]\x1b[0m', err);
  process.exit(1);
});
