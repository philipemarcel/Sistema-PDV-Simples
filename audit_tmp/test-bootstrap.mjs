import path from 'node:path';
import fs from 'node:fs';
const runDir=path.join('C:/Users/phil/Documents/Nova pasta/audit_tmp/test_project/seeded',String(process.pid));
fs.mkdirSync(runDir,{recursive:true});
process.env.DB_PATH=path.join(runDir,'pdv.db');
process.env.UPLOAD_DIR=path.join(runDir,'uploads');
const {getDatabase}=await import('./test_project/src/config/database.js');
const {seedUsers}=await import('./test_project/src/db/seed.js');
seedUsers(getDatabase());
