import sharp from 'sharp';
import fs from 'fs';

async function main() {
  const { data, info } = await sharp('public/phystems_logo.png').raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  
  for (let i = 0; i < info.width * info.height; i++) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    const brightness = Math.max(r, g, b);
    
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    
    if (brightness < 16) {
      out[i * 4 + 3] = 0;
    } else if (brightness < 50) {
      out[i * 4 + 3] = Math.round(((brightness - 16) / 34) * 255);
    } else {
      out[i * 4 + 3] = 255;
    }
  }

  await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toFile('public/phystems_logo_transparent.png');

  // Também criar uma versão recortada do emblema P (sem texto) para ícones e favicon
  // O P fica no topo/meio (y: 100 a 700, x: 250 a 750)
  const pOnly = await sharp('public/phystems_logo_transparent.png')
    .extract({ left: 240, top: 120, width: 540, height: 580 })
    .toBuffer();

  await sharp(pOnly)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile('public/phystems_p_icon.png');

  console.log('Logos gerados com sucesso!');
}

main().catch(console.error);
