#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PatchService } from '../src/services/patchService.js';
import { getDatabase, closeDatabase } from '../src/config/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

console.log('\x1b[36m==========================================================\x1b[0m');
console.log('\x1b[36m  GERADOR DE PATCHES INCREMENTAIS - DANI CRISTINA PDV     \x1b[0m');
console.log('\x1b[36m  (Pacotes ultra-leves apenas com modificações de código) \x1b[0m');
console.log('\x1b[36m==========================================================\x1b[0m\n');

async function main() {
  const args = process.argv.slice(2);
  const versionArg = args[0] || '1.1.0';
  const descArg = args.slice(1).join(' ') || 'Atualização cumulativa de código, segurança e melhorias de interface';

  console.log(`\x1b[33m[1/3] Identificando arquivos de código para empacotamento...\x1b[0m`);
  
  const db = getDatabase();
  const patchService = new PatchService(db, rootDir);

  const outDir = path.join(rootDir, 'dist', 'patches');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  console.log(`\x1b[33m[2/3] Compactando patch e gerando hashes de integridade SHA-256...\x1b[0m`);
  const res = await patchService.createPatchPackage({
    version: versionArg,
    description: descArg,
    outputDir: outDir,
    outputName: `Patch_DaniCristinaPDV_v${versionArg}.phypatch`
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

  closeDatabase();
}

main().catch(err => {
  console.error('\x1b[31m[ERRO AO GERAR PATCH]\x1b[0m', err);
  process.exit(1);
});
