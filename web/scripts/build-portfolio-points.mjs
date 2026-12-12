// Builds web/public/portfolio/data/places.json for the About page hero from the mapped Suttru places.
// Run: node scripts/build-portfolio-points.mjs   (area-only "est-A" pins are left out: they are not real positions)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CITIES, projectIndia, samplePoints } from '../public/portfolio/js/india-points.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const geo = join(web, '..', 'backend', 'src', 'main', 'resources', 'discovery', 'district-favourites-geo.tsv');
const rows = readFileSync(geo, 'utf8').split(/\r?\n/)
  .filter((l) => l && l[0] !== '#').map((l) => l.split('\t'))
  .filter((c) => c.length >= 5 && c[5] !== 'est-A')
  .map((c) => ({ lat: +c[3], lon: +c[4] }));

const cities = Object.fromEntries(Object.entries(CITIES).map(([name, [lat, lon]]) => [name, projectIndia(lat, lon).map((n) => Math.round(n * 1e4) / 1e4)]));
const out = join(web, 'public', 'portfolio', 'data', 'places.json');
mkdirSync(dirname(out), { recursive: true });
const points = samplePoints(rows, 2500);
writeFileSync(out, JSON.stringify({ points, cities }));
console.log(`${points.length} points from ${rows.length} places -> ${out}`);
