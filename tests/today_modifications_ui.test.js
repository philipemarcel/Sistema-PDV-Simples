import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);

test('UI no Electron: Frente de Caixa, busca sem acentos, parcelamento, desconto no checkout, relatórios e Esc nos modais', { timeout: 60000 }, async () => {
  const root = path.resolve('.');
  const temp = path.join(process.env.PDV_TEST_ROOT, 'today-ui-smoke');
  fs.mkdirSync(temp, { recursive: true });
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    AUTOMATED_TEST: '1',
    TEST_SCRIPT: path.join(root, 'tests', 'support', 'today-ui-smoke.mjs'),
    DB_PATH: path.join(temp, 'pdv.db'),
    UPLOAD_DIR: path.join(temp, 'uploads')
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(require('electron'), ['--disable-gpu', '--no-sandbox', '--user-data-dir=' + path.join(temp, 'profile'), root], {
    cwd: root,
    env,
    windowsHide: true
  });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const timer = setTimeout(() => child.kill(), 55000);
  try {
    const code = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', resolve);
    });
    assert.equal(code, 0, output);
    assert.match(output, /TODAY_UI_SMOKE_OK/);
  } finally {
    clearTimeout(timer);
  }
});
