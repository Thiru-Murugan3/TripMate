// Builds web/public/auth/places.json for the sign-in globe: real mapped Suttru places as lat/lon plus the six route cities.
// Run: npm run auth:points   (area-only "est-A" pins are left out: they are not real positions)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CITIES } from '../public/portfolio/js/india-points.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const geoFile = join(web, '..', 'backend', 'src', 'main', 'resources', 'discovery', 'district-favourites-geo.tsv');
const CELL = 0.12, MAX = 2500;
const r2 = (n) => Math.round(n * 100) / 100;

const rows = readFileSync(geoFile, 'utf8').split(/\r?\n/)
  .filter((l) => l && l[0] !== '#').map((l) => l.split('\t'))
  .filter((c) => c.length >= 6 && c[5] !== 'est-A')
  .map((c) => [r2(+c[3]), r2(+c[4])])
  .filter(([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon) && lat >= 6 && lat <= 37.5 && lon >= 68 && lon <= 98);

const seen = new Set(), kept = [];
for (const [lat, lon] of rows) {
  const cell = Math.floor(lat / CELL) + ':' + Math.floor(lon / CELL);
  if (!seen.has(cell)) { seen.add(cell); kept.push([lat, lon]); }
}
const geo = (kept.length <= MAX ? kept : Array.from({ length: MAX }, (_, i) => kept[Math.floor(i * kept.length / MAX)]));
// points are rounded to 2 decimals (~1 km) before the cell check, so the file itself has one point per cell
const cities = Object.fromEntries(Object.entries(CITIES).map(([k, [a, b]]) => [k, [r2(a), r2(b)]]));

const out = join(web, 'public', 'auth', 'places.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ geo, cities }));
console.log(`${geo.length} points from ${rows.length} places -> ${out}`);
