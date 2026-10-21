import fs from 'node:fs';
export function getAppVersion() {
  return JSON.parse(fs.readFileSync(new URL('../../package.json',import.meta.url),'utf8')).version;
}
