const fs=require('node:fs');
const file='public/index.html';
const content=fs.readFileSync(file,'utf8');
fs.writeFileSync(file,content.replace(/\balert\(/g,'showMessageModal('));
