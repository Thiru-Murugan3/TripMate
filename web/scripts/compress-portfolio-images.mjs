// Shrinks the About page photos in place: 1600 px wide at most, progressive JPEG (run: npm run portfolio:images).
// Re-running is safe: a photo already within the limits is left alone. The originals stay in git history.
import { readdirSync, statSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'portfolio', 'img');
const MAX_BYTES = 350 * 1024;
for (const name of readdirSync(dir).filter((f) => f.endsWith('.jpg'))) {
  const file = join(dir, name);
  const meta = await sharp(file).metadata();
  if (statSync(file).size <= MAX_BYTES && meta.width <= 1600) continue;
  for (const quality of [78, 70, 62, 55]) {
    const tmp = file + '.tmp';
    await sharp(file).rotate().resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality, progressive: true, mozjpeg: true }).toFile(tmp);
    if (statSync(tmp).size <= MAX_BYTES || quality === 55) { renameSync(tmp, file); break; }
  }
  console.log(name, (statSync(file).size / 1024).toFixed(0) + ' KB');
}
