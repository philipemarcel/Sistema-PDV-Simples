import fs from 'node:fs';
let main=fs.readFileSync('main.js','utf8');
main="import { SessionService } from './src/services/sessionService.js';\nimport { resolveMediaPath } from './src/utils/media.js';\n"+main;
main=main.replace('const patchService = new PatchService();','const patchService = new PatchService();\nconst sessionService = new SessionService(authService, systemManagerService);');
const start=main.indexOf('function getUserFromToken('),end=main.indexOf('function requireAuth(',start);
main=main.slice(0,start)+"function getUserFromToken(token) {\n  return sessionService.getUser(token);\n}\n\n"+main.slice(end);
main=main.replaceAll('currentSessionUser = result.usuario;','sessionService.start(result);\n    currentSessionUser = result.usuario;');
main=main.replace('currentSessionUser = masterRes.usuario;','sessionService.start(masterRes);\n      currentSessionUser = masterRes.usuario;');
main=main.replace("ipcMain.handle('auth:logout', async () => {", "ipcMain.handle('auth:logout', async () => {\n  sessionService.end();");
const mediaStart=main.indexOf("        let clean = request.url.replace("),mediaEnd=main.indexOf('        if (!fs.existsSync(filePath))',mediaStart);
main=main.slice(0,mediaStart)+"        const filePath = resolveMediaPath(request.url, process.env.UPLOAD_DIR, path.join(__dirname, 'public'));\n"+main.slice(mediaEnd);
main=main.replace("const imageService = new ImageService(path.join(baseDataDir, 'uploads', 'produtos'));", "const imageService = new ImageService(path.join(process.env.UPLOAD_DIR, 'produtos'));");
main=main.replace("new CustomizationService(null, path.join(baseDataDir, 'uploads', 'customizacao'))", "new CustomizationService(null, path.join(process.env.UPLOAD_DIR, 'customizacao'))");
fs.writeFileSync('main.js',main);
let html=fs.readFileSync('public/index.html','utf8');
const fallbackStart=html.indexOf('          // Fallback resiliente:');
const fallbackEnd=html.indexOf("        if (method === 'DELETE')",fallbackStart);
html=html.slice(0,fallbackStart)+"          throw new Error(res?.erro || 'Não foi possível atualizar a promoção.');\n        }\n"+html.slice(fallbackEnd);
html=html.replace("if (isNaN(valorDesconto) || valorDesconto <= 0)", "if (isNaN(valorDesconto) || valorDesconto <= 0 || (tipoDesconto === 'PORCENTAGEM' && valorDesconto > 100))");
// Replace all inline handler attributes with delegated listeners. Values remain data,
// and neither quotes nor HTML entities are compiled as JavaScript.
const htmlLines=html.split('\n');
for(let i=0;i<htmlLines.length;i++){
  const line=htmlLines[i];
  if(line.includes("onclick='enviarLembreteWhatsApp(")){
    const a=line.indexOf("onclick='"),b=line.indexOf("' style=",a);
    const attr='data-reminder="${escapeClienteHtml(JSON.stringify({tel:cleanTel,nome:l.cliente_nome,valor:l.valor,dataVenc:dtFormatada,parcelaStr,atrasada}))}"';
    htmlLines[i]=line.slice(0,a)+attr+line.slice(b+1);
  }
}
html=htmlLines.join('\n');
const scriptStart=html.indexOf('<script>');
html=html.slice(0,scriptStart)+html.slice(scriptStart).replace('<script>',`<script>
    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-reminder]');
      if (!button) return;
      const data = JSON.parse(button.dataset.reminder);
      enviarLembreteWhatsApp(data.tel, data.nome, data.valor, data.dataVenc, data.parcelaStr, data.atrasada);
    });`);
fs.writeFileSync('public/index.html',html);
// Avoid shell/regexp escape ambiguity when normalizing Windows package paths.
let patch=fs.readFileSync('src/services/patchService.js','utf8');
const four='\\'.repeat(4);
patch=patch.split('.replace(/'+four+"/g,'/')").join(".split(String.fromCharCode(92)).join('/')");
patch=patch.split('.replace(/'+four+"/g, '/')").join(".split(String.fromCharCode(92)).join('/')");
fs.writeFileSync('src/services/patchService.js',patch);
