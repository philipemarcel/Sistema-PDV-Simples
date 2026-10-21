const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdv-tests-'));
const requested = process.argv.slice(2);
const files = requested.length ? requested : fs.readdirSync(path.join(root, 'tests')).filter(name => name.endsWith('.test.js')).map(name => path.join(root,'tests',name));
try {
  const result = spawnSync(require('electron'), ['--import',pathToFileURL(path.join(root,'tests','setup.mjs')).href,'--test',...files], {
    cwd: root, stdio:'inherit', windowsHide:true,
    env:{...process.env,ELECTRON_RUN_AS_NODE:'1',NODE_ENV:'test',PDV_TEST_ROOT:temp}
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  const relative = path.relative(os.tmpdir(),temp);
  if (!relative.startsWith('..') && !path.isAbsolute(relative) && path.basename(temp).startsWith('pdv-tests-')) fs.rmSync(temp,{recursive:true,force:true});
}
