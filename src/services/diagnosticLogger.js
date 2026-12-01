import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {getAppVersion} from '../config/version.js';

const REDACTED='[PROTEGIDO]';
const sensitive=key=>/senha|password|passwd|token|secret|authorization|cookie|hash|apikey|chave.*licenca/i.test(String(key).replace(/[^a-z0-9]/gi,''));
const privateData=key=>/^(nome|apelido|cpf|cnpj|documento|telefone|email|endereco|base64data|buffer|imagem|cartaoNumero|numeroCartao|cvv)$/i.test(key);
export function redactText(value) {
  return String(value)
    .replace(/\bPDV-[A-Z0-9]+(?:-[A-Z0-9]+){3,}\b/g,REDACTED)
    .replace(/\b(?:github_pat|gh[pousr])_[A-Za-z0-9_]{12,}\b/g,REDACTED)
    .replace(/\bBearer\s+[^\s,"'}]+/gi,'Bearer '+REDACTED)
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,REDACTED)
    .replace(/((?:["']?[\w-]*(?:senha|password|passwd|token|secret|authorization|api[_-]?key|senha[_-]?hash)[\w-]*["']?)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}]+)/gi,'$1'+REDACTED);
}

export function sanitizeDiagnostic(value) {
  const seen=new WeakSet();let nodes=0,remaining=16000;
  function visit(input,depth=0,key='') {
    if(sensitive(key)||privateData(key))return REDACTED;
    if(++nodes>350||remaining<=0)return '[TRUNCADO: limite do registro]';
    if(input==null||typeof input==='boolean')return input;
    if(typeof input==='number')return Number.isFinite(input)?input:String(input);
    if(typeof input==='bigint')return input.toString();
    if(typeof input==='string'){
      const clean=redactText(input),limit=Math.min(key==='stack'?8000:4000,remaining);
      remaining-=Math.min(clean.length,limit);
      return clean.length>limit?clean.slice(0,limit)+' [TRUNCADO]':clean;
    }
    if(typeof input!=='object')return '['+typeof input+']';
    if(seen.has(input))return '[REFERÊNCIA CIRCULAR]';
    if(depth>7)return '[TRUNCADO: profundidade]';
    seen.add(input);
    try {
      if(input instanceof Date)return Number.isNaN(input.getTime())?'Data inválida':input.toISOString();
      if(Buffer.isBuffer(input)||ArrayBuffer.isView(input))return '[DADOS BINÁRIOS OMITIDOS]';
      if(input instanceof Error){
        const out={name:visit(input.name,depth+1),message:visit(input.message,depth+1),stack:visit(input.stack,depth+1,'stack'),code:visit(input.code??null,depth+1)};
        if(input.cause!==undefined)out.cause=visit(input.cause,depth+1);
        for(const k of Object.keys(input).slice(0,30))if(!(k in out)&&k!=='cause')out[k]=visit(input[k],depth+1,k);
        return out;
      }
      if(Array.isArray(input)){
        const out=input.slice(0,50).map(item=>visit(item,depth+1));
        if(input.length>50)out.push('[TRUNCADO: '+(input.length-50)+' itens omitidos]');
        return out;
      }
      const out=Object.create(null),keys=Object.keys(input);
      for(const k of keys.slice(0,50)){
        try{out[k.slice(0,100)]=visit(input[k],depth+1,k);}catch{out[k.slice(0,100)]='[CAMPO INACESSÍVEL]';}
      }
      if(keys.length>50)out._truncado='Campos adicionais omitidos';
      return out;
    } finally {seen.delete(input);}
  }
  return visit(value);
}

export function auditClassification(action) {
  const acao=String(action||'EVENTO').toUpperCase();
  const nivel=/ERRO|FALHA/.test(acao)?'ERRO':/LOGIN|SENHA|MESTRE/.test(acao)?'AVISO':'INFO';
  const modulo=/LOGIN|SENHA|USUARIO|SUDO/.test(acao)?'AUTH':/BACKUP/.test(acao)?'BACKUP':/LICENCA/.test(acao)?'LICENCA':/PERSONALIZACAO|CUSTOMIZACAO/.test(acao)?'CUSTOMIZACAO':'SISTEMA';
  return {nivel,modulo};
}

export function classifyOperationError(error) {
  if(error?.name==='ZodError'||/^(Não autorizado\.|Acesso negado\.|A venda deve conter pelo menos um item\.|Nenhuma imagem enviada\.|Credenciais inválidas\.|Senha (?:do administrador|mestre|atual) incorreta|Usuário ou senha inválidos)/i.test(error?.message||''))return 'AVISO';
  return 'ERRO';
}

let configuredDirectory=null;
export function configureDiagnosticDirectory(directory){configuredDirectory=directory;}
export function diagnosticDirectory(){
  return configuredDirectory||path.join(process.env.PDV_TEST_ROOT||process.env.LOCALAPPDATA||os.homedir(),process.env.PDV_TEST_ROOT?'logs':'PDV/logs');
}

export class DiagnosticLogger {
  constructor({getDatabase=null,directory=null,rotationBytes=1024*1024,now=()=>Date.now()}={}){
    this.getDatabase=getDatabase;
    this.directory=directory;
    this.rotationBytes=rotationBytes;
    this.now=now;
    this.recent=new Map();
  }
  fallback(payload,failure) {
    try {
      const dir=this.directory||diagnosticDirectory(),file=path.join(dir,'diagnostico.jsonl');
      fs.mkdirSync(dir,{recursive:true});
      if(fs.existsSync(file)&&fs.statSync(file).size>=this.rotationBytes){
        // Mantém o arquivo ativo no mesmo caminho, inclusive quando aberto por leitores no Windows.
        for(let i=2;i>=1;i--){const from=file+'.'+i,to=file+'.'+(i+1);if(fs.existsSync(from))fs.copyFileSync(from,to);}
        fs.copyFileSync(file,file+'.1');
        fs.writeFileSync(file,'','utf8');
      }
      const entry={...payload,falhaPersistencia:redactText(failure?.message||String(failure)).slice(0,1000)};
      fs.appendFileSync(file,JSON.stringify(entry)+'\n','utf8');
      return {sucesso:true,destino:'arquivo',persistidoNoBanco:false};
    }catch(error){
      // Nunca reutiliza o canal de logs aqui: uma falha do destino não pode gerar recursão.
      const reason=redactText(error?.message||'Destino indisponível').slice(0,1000);
      try{process.stderr.write('[DIAGNOSTICO] Falha no arquivo alternativo: '+reason+'\n');}catch{}
      return {sucesso:false,destino:null,persistidoNoBanco:false,erro:reason};
    }
  }
  logEvent(input={}) {
    let payload;
    try {
      const level=String(input.nivel||'INFO').toUpperCase();
      const rawError=input.erro==null?null:typeof input.erro==='object'?input.erro:{message:String(input.erro)};
      const error=sanitizeDiagnostic(rawError);
      // Aceita os nomes de campos usados por versões anteriores dos registros.
      if(error){error.name??=error.nome;error.message??=error.mensagem;error.code??=error.codigo;}
      const userId=Number.isSafeInteger(input.usuarioId)&&input.usuarioId>0?input.usuarioId:null;
      const actor=input.ator||{tipo:input.usuarioId===0?'GERENCIADOR':userId?'OPERADOR':'SISTEMA',id:userId};
      payload={
        mensagem:redactText(input.mensagem||error?.message||input.acao||'Evento').slice(0,2000),
        nivel:['INFO','AVISO','ERRO','CRITICO'].includes(level)?level:'INFO',
        modulo:String(input.modulo||'SISTEMA').replace(/[^a-z0-9_]/gi,'').toUpperCase().slice(0,40)||'SISTEMA',
        acao:String(input.acao||'EVENTO').replace(/[^a-z0-9_:-]/gi,'_').toUpperCase().slice(0,100),
        timestamp:new Date(this.now()).toISOString(),
        erro:error,
        contexto:sanitizeDiagnostic(input.contexto??null),
        ator:sanitizeDiagnostic(actor),
        operacao:sanitizeDiagnostic(input.operacao??null),
        ocorrencias:1,
        ambiente:{
          app_version:getAppVersion(),
          electron_version:process.versions.electron||null,
          node_version:process.version,
          plataforma:process.platform,
          processo_pid:process.pid,
          processo:input.origem==='renderer'?'renderer':'principal',
          memoria_heap_usada_mb:Number((process.memoryUsage().heapUsed/1048576).toFixed(1))
        }
      };
      if(Buffer.byteLength(JSON.stringify(payload))>28672){
        payload.contexto={_truncado:'Contexto omitido: limite de 32 KB'};
        payload.erro=error?{name:String(error.name||'Error').slice(0,100),message:String(error.message||'').slice(0,1000),code:String(error.code||'').slice(0,100),stack:String(error.stack||'').slice(0,2000),cause:error.cause?{message:String(error.cause.message||error.cause).slice(0,500)}:null,_truncado:true}:null;
        payload.ator={tipo:String(actor.tipo||'SISTEMA').slice(0,40),id:userId};
        payload.operacao={_truncado:'Metadados omitidos: limite do registro'};
      }
      const db=this.getDatabase?.();
      if(!db)throw new Error('Banco indisponível durante inicialização');
      const stamp=this.now();
      const fingerprint=[payload.nivel,payload.modulo,payload.acao,payload.mensagem,payload.erro,payload.contexto,payload.ator,payload.operacao?.sessao];
      const key=crypto.createHash('sha256').update(JSON.stringify(fingerprint)).digest('hex');
      const previous=this.recent.get(key);
      if(previous&&stamp-previous.first<10000&&payload.nivel!=='INFO'){
        const operation=payload.operacao;
        const updated={...previous.payload,ocorrencias:previous.payload.ocorrencias+1,ultima_ocorrencia:payload.timestamp,
          ultima_operacao:operation?{id:String(operation.id||'').slice(0,100),canal:String(operation.canal||'').slice(0,100),duracao_ms:operation.duracao_ms}:null,
          operacoes_recentes:operation?.id?[...(previous.payload.operacoes_recentes||[]),String(operation.id).slice(0,100)].slice(-5):[]};
        const result=db.prepare('UPDATE auditoria_logs SET detalhes=? WHERE id=?').run(JSON.stringify(updated),previous.id);
        if(result.changes){previous.payload=updated;return {sucesso:true,destino:'banco',persistidoNoBanco:true,id:previous.id,agrupado:true};}
      }
      const row=db.prepare('INSERT INTO auditoria_logs (usuario_id,nivel,modulo,acao,detalhes,ip) VALUES (?,?,?,?,?,?)').run(userId,payload.nivel,payload.modulo,payload.acao,JSON.stringify(payload),input.ip||null);
      if(this.recent.size>=100)this.recent.delete(this.recent.keys().next().value);
      this.recent.set(key,{id:Number(row.lastInsertRowid),first:stamp,payload});
      return {sucesso:true,destino:'banco',persistidoNoBanco:true,id:Number(row.lastInsertRowid)};
    }catch(error){return this.fallback(payload||{mensagem:'Falha ao preparar diagnóstico',erro:sanitizeDiagnostic(input.erro),timestamp:new Date().toISOString()},error);}
  }
}
