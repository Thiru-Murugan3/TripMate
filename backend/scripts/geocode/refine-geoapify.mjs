// Upgrades approximate map pins (est-A / est-M) in district-favourites-geo.tsv to real positions found with Geoapify.
// Resumable and quota-aware: it stops at BUDGET requests, remembers what it already tried (state file), and rewrites
// the geo file with every match found so far. Run it once a day until it prints "REMAINING 0".
//
// usage: GEOAPIFY_KEY=... node refine-geoapify.mjs <geoTsv> <stateJsonl> [budget]
import fs from 'node:fs';
import path from 'node:path';

const [geoPath, stateFile, budgetArg] = process.argv.slice(2);
const BUDGET = Number(budgetArg) || 2700;
const KEY = process.env.GEOAPIFY_KEY;
if (!geoPath || !stateFile) { console.error('usage: node refine-geoapify.mjs <geoTsv> <stateJsonl> [budget]'); process.exit(1); }
if (!KEY) { console.error('GEOAPIFY_KEY is not set'); process.exit(1); }

const key = (s, d, p) => `${s}|${d}|${p}`.toLowerCase();
const norm = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const GENERIC = new Set(['the', 'of', 'and', 'in', 'near', 'at', 'to', 'a', 'point', 'view', 'viewpoint', 'temple', 'fort', 'fall', 'falls', 'waterfall', 'waterfalls', 'lake',
  'beach', 'park', 'hill', 'hills', 'museum', 'palace', 'market', 'dam', 'garden', 'gardens', 'valley', 'river', 'road', 'sri', 'shri', 'mandir', 'cafe', 'hotel', 'resort',
  'restaurant', 'national', 'wildlife', 'sanctuary', 'reserve', 'forest', 'trek', 'trekking', 'walk', 'stay', 'old', 'new', 'big', 'small', 'famous', 'local', 'best']);
const stem = t => t.replace(/s$/, '');
const tokens = s => norm(s).split(' ').map(stem).filter(t => t.length > 2 && !GENERIC.has(t) && !GENERIC.has(t + 's'));
// every distinctive word of one name must appear in the other, so a different place with a shared word is not accepted
const similar = (q, name) => {
  const nq = norm(q).replace(/ /g, ''), nn = norm(name).replace(/ /g, '');
  if (nq && nq === nn) return 2;
  const a = tokens(q), b = tokens(name);
  if (!a.length || !b.length) return 0;
  const A = new Set(a), B = new Set(b);
  if (a.every(t => B.has(t)) && b.every(t => A.has(t))) return 2;
  return a.every(t => B.has(t)) || b.every(t => A.has(t)) ? 1 : 0;
};
const BAD = /\b(road|rd|marg|street|st|lane|trail|emporium|depot|stand|station|bus|school|college|hospital|office|bank|shop|store|resort|hotel|restaurant|cafe)\b/i;
const km = (a, b, c, d) => { const r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r; const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };

const lines = fs.readFileSync(geoPath, 'utf8').split(/\r?\n/);
const rows = lines.map(l => (l && l[0] !== '#') ? l.split('\t') : null);

// boxes from exact (non-estimated) positions
const dB = new Map();
for (const c of rows) if (c && !/^est-/.test(c[5] || '') && !/^gn/.test(c[5] || '')) {
  const k = `${c[0]}|${c[1]}`.toLowerCase(), b = dB.get(k) || { a: 90, b: -90, c: 180, d: -180, n: 0 };
  b.a = Math.min(b.a, +c[3]); b.b = Math.max(b.b, +c[3]); b.c = Math.min(b.c, +c[4]); b.d = Math.max(b.d, +c[4]); b.n++; dB.set(k, b);
}

// state: one JSON per line, {k, tag, hit?:{lat,lon,osm,got}}; a key tried as a given tag is never retried
const state = new Map();
if (fs.existsSync(stateFile)) for (const l of fs.readFileSync(stateFile, 'utf8').split('\n')) { if (l) { try { const j = JSON.parse(l); state.set(j.k + '#' + j.tag, j); } catch { /* skip */ } } }
fs.mkdirSync(path.dirname(stateFile), { recursive: true });
const out = fs.createWriteStream(stateFile, { flags: 'a' });
const record = o => { state.set(o.k + '#' + o.tag, o); out.write(JSON.stringify(o) + '\n'); };

const todo = [];
for (const c of rows) {
  if (!c) continue; const tag = (c[5] || '').replace('est-', '');
  if ((tag === 'A' || tag === 'M') && /^est-/.test(c[5]) && !state.has(key(c[0], c[1], c[2]) + '#' + tag)) todo.push(c);
}
console.log(`to try: ${todo.length}, budget: ${BUDGET}`);

const sleep = ms => new Promise(r => setTimeout(r, ms));
let requests = 0, last = 0, stopped = false;
async function geoapify(q, b, lat, lon) {
  const rect = [b.c, b.a, b.d, b.b].map(x => x.toFixed(4)).join(',');
  const url = `https://api.geoapify.com/v1/geocode/search?limit=4&lang=en&filter=rect:${rect}&bias=proximity:${lon},${lat}&text=${encodeURIComponent(q)}&apiKey=${KEY}`;
  for (let t = 0; t < 4; t++) {
    if (requests >= BUDGET) { stopped = true; return null; }
    requests++;
    const wait = Math.max(0, last + 230 - Date.now()); last = Date.now() + wait; if (wait) await sleep(wait);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (res.status === 429) { await sleep(3000 * (t + 1)); continue; }
      if (res.status === 401 || res.status === 403) { console.error('Geoapify auth/limit error', res.status); stopped = true; return null; }
      if (!res.ok) return [];
      return (await res.json()).features || [];
    } catch { await sleep(1500 * (t + 1)); }
  }
  return null;
}

let tried = 0, hits = 0, generic = 0;
for (const c of todo) {
  if (stopped) break;
  const [st, district, place, la, lo, est] = c; const tag = est.replace('est-', ''); const k = key(st, district, place);
  const lat = +la, lon = +lo;
  const b0 = dB.get(`${st}|${district}`.toLowerCase());
  const b = b0 && b0.n >= 3 ? { a: b0.a - 0.35, b: b0.b + 0.35, c: b0.c - 0.35, d: b0.d + 0.35 } : { a: lat - 0.6, b: lat + 0.6, c: lon - 0.6, d: lon + 0.6 };
  const dist = tokens(place).filter(t => t.length >= 4);
  if (!dist.length) { record({ k, tag, miss: 'generic' }); generic++; continue; } // nothing distinctive to search for
  const feats = await geoapify(`${place}, ${district}, ${st}`, b, lat, lon);
  if (feats === null) break; // budget used or hard error: do not mark as tried
  tried++;
  let best = null;
  for (const f of feats) {
    const p = f.properties || {}; const [flon, flat] = f.geometry?.coordinates || [];
    if (!isFinite(flat) || !isFinite(flon)) continue;
    if (p.country_code && p.country_code !== 'in') continue;
    if (p.result_type === 'street' || /^(highway|commercial|accommodation|catering|service)/.test(p.category || '')) continue;
    const nm = p.name || p.address_line1 || '';
    if (BAD.test(nm) && !BAD.test(place)) continue;
    const s = similar(place, nm); if (s < 2) continue; // exact (or same-words) name only
    if (tag === 'M' && km(lat, lon, flat, flon) > 40) continue; // nearby pins are only replaced by an exact-name match that agrees with them
    const raw = p.datasource?.raw || {}; const osm = raw.osm_id ? `${(raw.osm_type || 'n').toLowerCase()}${raw.osm_id}` : 'geoapify';
    if (!best || s > best.s) best = { s, lat: flat, lon: flon, osm, got: nm };
  }
  if (best) { record({ k, tag, hit: { lat: best.lat, lon: best.lon, osm: best.osm, got: best.got } }); hits++; } else record({ k, tag, miss: 'nomatch' });
}
await new Promise(r => out.end(r));

// apply every hit found so far (this run and earlier ones) to the geo file
let applied = 0;
for (let i = 0; i < rows.length; i++) {
  const c = rows[i]; if (!c || !/^est-/.test(c[5] || '')) continue;
  const h = state.get(key(c[0], c[1], c[2]) + '#' + c[5].replace('est-', ''))?.hit; if (!h) continue;
  rows[i] = [c[0], c[1], c[2], (+h.lat).toFixed(6), (+h.lon).toFixed(6), h.osm]; applied++;
}
if (applied) fs.writeFileSync(geoPath, lines.map((l, i) => rows[i] ? rows[i].join('\t') : l).join('\n'));

const remaining = rows.filter(c => c && /^est-[AM]$/.test(c[5] || '') && !state.has(key(c[0], c[1], c[2]) + '#' + c[5].replace('est-', ''))).length;
console.log(`requests used: ${requests}, tried: ${tried}, new matches: ${hits}, generic skipped: ${generic}, replaced in file: ${applied}`);
console.log(`REMAINING ${remaining}`);
