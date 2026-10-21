import dotenv from 'dotenv';
import crypto from 'node:crypto';
dotenv.config();

export const ENV = {
  PORT: process.env.PORT || 3000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  JWT_SECRET: process.env.JWT_SECRET && !['fallback_secret_pdv_key_2026', 'super_secret_jwt_pdv_key_change_in_production_2026'].includes(process.env.JWT_SECRET) ? process.env.JWT_SECRET : crypto.randomBytes(32).toString('hex'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h',
  DB_PATH: process.env.DB_PATH || './pdv.db',
  UPLOAD_DIR: process.env.UPLOAD_DIR || './uploads',
  MAX_IMAGE_SIZE_MB: Number(process.env.MAX_IMAGE_SIZE_MB) || 10
};
