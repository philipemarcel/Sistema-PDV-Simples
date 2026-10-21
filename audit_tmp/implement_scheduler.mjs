import fs from 'node:fs';
let main=fs.readFileSync('main.js','utf8');
main="import { BackupScheduler } from './src/services/backupScheduler.js';\n"+main;
const start=main.indexOf('let autoBackupTimer = null;'),end=main.indexOf('function createWindow()',start);
main=main.slice(0,start)+String.raw`const backupScheduler = new BackupScheduler(async type => {
  const result = await backupService.runAutoBackup(type);
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('backup:auto-completed',result);
  return result;
}, error => {
  console.error('[AUTO-BACKUP]',error);
  systemManagerService.logAudit(null,'BACKUP_AUTO_ERRO',error.message);
});

function startAutoBackupRoutine() {
  backupScheduler.start(systemManagerService.getBackupRoutineConfig());
}

`+main.slice(end);
const closeStart=main.indexOf("  mainWindow.on('close', async (e) => {"),closeEnd=main.indexOf("  mainWindow.on('closed'",closeStart);
main=main.slice(0,closeStart)+String.raw`  mainWindow.on('close', async (e) => {
    e.preventDefault();
    if (isClosingWithBackup) return;
    isClosingWithBackup = true;
    backupScheduler.stop();
    let shouldClose = true;
    try {
      await backupScheduler.waitForIdle();
      if (systemManagerService.getBackupRoutineConfig().backup_ao_fechar) {
        mainWindow.webContents.send('app:closing-status','Salvando cópia de segurança antes de fechar...');
        await backupService.runAutoBackup('FECHAMENTO');
      }
    } catch (error) {
      systemManagerService.logAudit(null,'BACKUP_FECHAMENTO_ERRO',error.message);
      const choice = await dialog.showMessageBox(mainWindow,{type:'error',message:'Não foi possível concluir o backup de fechamento.',detail:error.message,buttons:['Voltar e tentar novamente','Fechar sem backup'],defaultId:0,cancelId:0});
      shouldClose = choice.response === 1;
    } finally {
      if (shouldClose) {
        closeDatabase();
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.destroy();
        app.quit();
      } else {
        isClosingWithBackup = false;
        startAutoBackupRoutine();
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app:closing-status','Backup não concluído. O sistema continua aberto.');
      }
    }
  });

`+main.slice(closeEnd);
fs.writeFileSync('main.js',main);
let manager=fs.readFileSync('src/services/systemManagerService.js','utf8');
manager="import { getAppVersion } from '../config/version.js';\n"+manager;
manager=manager.replace("appVersion: '2.4.0'",'appVersion: getAppVersion()');
const configAnchor='    this.db.prepare(`\n      INSERT INTO configuracoes (chave, valor, atualizado_em)\n      VALUES (\'config_backup_rotina\'';
const configStart=manager.indexOf(configAnchor,manager.indexOf('  saveBackupRoutineConfig('));
manager=manager.slice(0,configStart)+"    if (!Number.isInteger(updated.intervalo_horas) || updated.intervalo_horas < 1 || updated.intervalo_horas > 168 || !Number.isInteger(updated.max_arquivos_retencao) || updated.max_arquivos_retencao < 1 || updated.max_arquivos_retencao > 1000 || !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(updated.horario_diario)) throw new Error('Intervalo, horário diário ou retenção de backup inválidos.');\n\n"+manager.slice(configStart);
fs.writeFileSync('src/services/systemManagerService.js',manager);
