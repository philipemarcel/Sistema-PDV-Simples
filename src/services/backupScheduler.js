export function nextDailyBackup(now, time) {
  const [hours,minutes] = time.split(':').map(Number);
  const next = new Date(now);
  next.setHours(hours,minutes,0,0);
  if (next <= now) next.setDate(next.getDate()+1);
  return next;
}

export class BackupScheduler {
  constructor(runBackup, onError = console.error) {
    this.runBackup = runBackup;
    this.onError = onError;
    this.generation = 0;
    this.pending = null;
  }
  start(config) {
    this.stop();
    const generation = this.generation;
    this.interval = setInterval(()=>this.run(config.intervalo_horas+'H'),config.intervalo_horas*3600000);
    const scheduleDaily = () => {
      if (generation !== this.generation) return;
      this.daily = setTimeout(async()=>{
        await this.run('DIARIO');
        scheduleDaily();
      },nextDailyBackup(new Date(),config.horario_diario)-Date.now());
    };
    scheduleDaily();
  }
  async run(type) {
    if (this.pending) return this.pending;
    this.pending = Promise.resolve().then(()=>this.runBackup(type)).catch(error=>this.onError(error));
    try { return await this.pending; } finally { this.pending = null; }
  }
  stop() {
    this.generation++;
    clearInterval(this.interval);
    clearTimeout(this.daily);
  }
  async waitForIdle() { if (this.pending) await this.pending; }
}
