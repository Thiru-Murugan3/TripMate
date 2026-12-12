import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const img = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'portfolio', 'img');

for (const name of ['coorg', 'goa', 'hero', 'kodaikanal', 'munnar']) {
  test(`${name}.jpg is at most 350 KB and 1600 px wide, and is still a JPEG`, async () => {
    const file = join(img, `${name}.jpg`);
    assert.ok(statSync(file).size <= 350 * 1024, `${name}.jpg is ${(statSync(file).size / 1024).toFixed(0)} KB`);
    const meta = await sharp(file).metadata();
    assert.equal(meta.format, 'jpeg');
    assert.ok(meta.width <= 1600 && meta.width >= 800, `width ${meta.width}`);
  });
}
