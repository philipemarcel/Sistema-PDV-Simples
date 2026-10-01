import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { ENV } from '../config/env.js';

export class ImageService {
  constructor(uploadDir = null) {
    this.uploadDir = uploadDir || path.resolve(ENV.UPLOAD_DIR, 'produtos');
    this.ensureDirectoryExists();
  }

  ensureDirectoryExists() {
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
  }

  /**
   * Processa o buffer de uma imagem (até 10MB):
   * - Redimensiona proporcionalmente (máx 800x800)
   * - Converte para WebP com compressão de alta eficiência
   * - Salva no disco e retorna o caminho relativo público
   */
  async processAndSaveImage(fileBuffer, originalFilename = 'produto') {
    if (!fileBuffer || fileBuffer.length === 0) {
      return null;
    }

    const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    const filename = `prod_${uniqueSuffix}.webp`;
    const outputPath = path.join(this.uploadDir, filename);

    await sharp(fileBuffer)
      .resize({
        width: 800,
        height: 800,
        fit: 'inside',
        withoutEnlargement: true
      })
      .webp({ quality: 80, effort: 4 })
      .toFile(outputPath);

    // Retorna caminho relativo para servir estaticamente
    return `/uploads/produtos/${filename}`;
  }

  /**
   * Alias de compatibilidade para processAndSaveImage
   */
  async processAndSave(fileBuffer, originalFilename = 'produto') {
    return this.processAndSaveImage(fileBuffer, originalFilename);
  }

  /**
   * Remove arquivo do disco caso o produto seja deletado ou a imagem atualizada
   */
  deleteImageFile(relativeFilePath) {
    if (!relativeFilePath) return;
    try {
      const filename = path.basename(relativeFilePath);
      const fullPath = path.join(this.uploadDir, filename);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    } catch (err) {
      console.error('[IMAGE_DELETE_ERROR]', err.message);
    }
  }
}
