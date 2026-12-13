// Gives coordinates to recommended-list places that have none (the cards that say "Location not mapped" in Explore).
// Only entries without la/lo are touched; entries that already have a position are never changed.
//
// Step 1  reuse an exact OpenStreetMap position already in district-favourites-geo.tsv (no request)
// Step 2  ask Geoapify, inside the destination's own area, and accept only a very strict name match
//
// usage: GEOAPIFY_KEY=... node map-catalogue.mjs <discoveryDir> <stateJsonl> <reportTsv> [maxRequests] [--apply]
//   without --apply nothing in the data files changes; the report lists every match for review.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const APPLY = process.argv.includes('--apply');
const [dir, stateFile, reportFile, maxArg, nomArg] = args;
const NOM_MAX = Number(nomArg) || 0; // Nominatim request cap; 0 = do not use Nominatim
const MAX = Number(maxArg) || 100;
const KEY = process.env.GEOAPIFY_KEY;
if (!dir || !stateFile || !reportFile) { console.error('usage: node map-catalogue.mjs <discoveryDir> <stateJsonl> <reportTsv> [maxRequests] [--apply]'); process.exit(1); }

const norm = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const bare = t => norm(t.replace(/\s*\(.*\)\s*$/, ''));
const km = (a, b, c, d) => { const r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r; const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };

// words that say what kind of place it is: both names must agree on them (a falls is not a temple, a dam is not a temple)
const TYPE = { falls: 'falls', fall: 'falls', waterfall: 'falls', waterfalls: 'falls', temple: 'temple', mandir: 'temple', kovil: 'temple', koil: 'temple', dam: 'dam', lake: 'lake', beach: 'beach',
  fort: 'fort', palace: 'palace', museum: 'museum', park: 'park', garden: 'park', gardens: 'park', cave: 'cave', caves: 'cave', church: 'church', mosque: 'mosque', masjid: 'mosque',
  gurudwara: 'gurudwara', temples: 'temple', viewpoint: 'viewpoint', point: 'viewpoint', hill: 'hill', hills: 'hill', river: 'river', island: 'island', market: 'market', tomb: 'tomb',
  sanctuary: 'sanctuary', reserve: 'sanctuary', zoo: 'zoo', ghat: 'ghat', bridge: 'bridge', stupa: 'stupa', monastery: 'monastery', gompa: 'monastery', mahal: 'palace', reservoir: 'dam' };
const FILLER = new Set(['the', 'of', 'and', 'in', 'near', 'at', 'to', 'a', 'sri', 'shri', 'old', 'new', 'big', 'small', 'famous', 'local', 'best', 'national', 'wildlife', 'view', 'visit', 'see', 'around', 'village', 'town', 'city', 'area']);
const stem = t => t.replace(/s$/, '');
const parts = s => {
  const t = norm(s).split(' ').filter(Boolean);
  return { types: new Set(t.map(x => TYPE[x]).filter(Boolean)), words: new Set(t.filter(x => !TYPE[x] && !FILLER.has(x) && x.length > 2).map(stem)) };
};
const same = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
// strict: distinctive words identical AND the place type agrees (either may omit the type, but not contradict it)
function strictMatch(want, got) {
  const w = parts(want), g = parts(got);
  if (!w.words.size || !g.words.size) return false;
  // same distinctive words, or the same letters once spaces are ignored ("Chandratal" = "Chandra Tal")
  if (!same(w.words, g.words) && [...w.words].join('') !== [...g.words].join('')) return false;
  if (w.types.size && g.types.size) return same(w.types, g.types);
  return true;
}
const ACTIVITY = /\b(safari|sunrise|sunset|walk|trek|trekking|ride|boating|activity|activities|adventure|tour|tours|festival|shopping|on foot|drive|nightlife|food|street food|cuisine|experience|views?)\b/i;
const BAD_CATEGORY = /^(highway|commercial|accommodation|catering|service)/;

// ---- load -----------------------------------------------------------------
const files = ['recommended-places.json', 'instagram-places.json'].map(f => ({ f, p: path.join(dir, f), j: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }));
const geo = new Map(); // state|place -> [{lat,lon,osm}] exact positions only
for (const l of fs.readFileSync(path.join(dir, 'district-favourites-geo.tsv'), 'utf8').split(/\r?\n/)) {
  if (!l || l[0] === '#') continue; const c = l.split('\t'); if (c.length < 6 || /^(est-|gn)/.test(c[5])) continue;
  const k = norm(c[0]) + '|' + norm(c[2]); (geo.get(k) || geo.set(k, []).get(k)).push({ lat: +c[3], lon: +c[4], osm: c[5] });
}
const state = new Map();
if (fs.existsSync(stateFile)) for (const l of fs.readFileSync(stateFile, 'utf8').split('\n')) { if (l) { try { const j = JSON.parse(l); state.set(j.k, j); } catch { /* skip */ } } }
fs.mkdirSync(path.dirname(stateFile), { recursive: true });
const out = fs.createWriteStream(stateFile, { flags: 'a' });
const record = o => { state.set(o.k, o); out.write(JSON.stringify(o) + '\n'); };

// every unmapped entry, once per destination+name (the two lists share destinations)
const jobs = new Map();
for (const { j } of files) for (const d of j.destinations) for (const p of d.places) {
  if (p.la != null && p.lo != null) continue;
  const k = bare(d.title) + '|' + norm(d.state) + '|' + norm(p.n);
  if (!jobs.has(k)) jobs.set(k, { k, name: p.n, title: d.title, st: d.state, lat: d.lat, lon: d.lon });
}
const todo = [...jobs.values()].filter(x => !state.has(x.k));
console.log(`unmapped unique places: ${jobs.size}, already decided: ${jobs.size - todo.length}, to do: ${todo.length}, request cap: ${MAX}${APPLY ? ' (APPLY)' : ' (dry run)'}`);

// ---- geocode ----------------------------------------------------------------
const sleep = ms => new Promise(r => setTimeout(r, ms));
let requests = 0, last = 0, stop = false;
async function ask(q, lat, lon) {
  const rect = [lon - 0.5, lat - 0.5, lon + 0.5, lat + 0.5].map(x => x.toFixed(4)).join(',');
  const url = `https://api.geoapify.com/v1/geocode/search?limit=5&lang=en&filter=rect:${rect}&bias=proximity:${lon},${lat}&text=${encodeURIComponent(q)}&apiKey=${KEY}`;
  for (let t = 0; t < 4; t++) {
    if (requests >= MAX) { stop = true; return null; }
    requests++;
    const wait = Math.max(0, last + 230 - Date.now()); last = Date.now() + wait; if (wait) await sleep(wait);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (res.status === 429) { await sleep(3000 * (t + 1)); continue; }
      if (res.status === 401 || res.status === 403) { console.error('Geoapify auth/limit error', res.status); stop = true; return null; }
      if (!res.ok) return [];
      return (await res.json()).features || [];
    } catch { await sleep(1500 * (t + 1)); }
  }
  return null;
}

// Nominatim (OpenStreetMap): free, one request a second, identifying User-Agent, no personal data sent.
// Returns a match, null for "no match", or undefined when its request cap is used up.
let nomRequests = 0, nomLast = 0, nomStop = false;
async function nominatim(x) {
  if (nomRequests >= NOM_MAX) { nomStop = true; return undefined; }
  nomRequests++;
  const wait = Math.max(0, nomLast + 1100 - Date.now()); nomLast = Date.now() + wait; if (wait) await sleep(wait);
  const vb = [x.lon - 0.5, x.lat + 0.5, x.lon + 0.5, x.lat - 0.5].map(v => v.toFixed(4)).join(',');
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=in&bounded=1&viewbox=${vb}&q=${encodeURIComponent(x.name)}`; // name only: Nominatim cannot read "place, nearby town"; the box keeps it local
  for (let t = 0; t < 3; t++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'tripmate-catalogue-mapper/1.0' }, signal: AbortSignal.timeout(30000) });
      if (res.status === 429 || res.status === 503) { await sleep(5000 * (t + 1)); continue; }
      if (!res.ok) return null;
      let best = null; const found = [];
      for (const r of await res.json()) {
        const nm = r.name || (r.display_name || '').split(',')[0]; if (!nm || !strictMatch(x.name, nm)) continue;
        if (r.category === 'highway' || r.category === 'shop' || (r.category === 'amenity' && /restaurant|cafe|fast_food|bar|pub|hotel|bank|school|college|hospital/.test(r.type))) continue;
        const la = +r.lat, lo = +r.lon, d = km(x.lat, x.lon, la, lo); if (d > 45) continue;
        found.push({ lat: la, lon: lo, osm: (r.osm_type || 'node')[0] + r.osm_id, got: nm, d });
      }
      // several different places with this name in the area (e.g. "Jain Mandir"): ambiguous, so leave it unmapped
      if (found.length > 1 && found.some(f => km(f.lat, f.lon, found[0].lat, found[0].lon) > 1)) return null;
      best = found[0] || null;
      return best;
    } catch { await sleep(2000 * (t + 1)); }
  }
  return null;
}
const nomHit = (x, b) => {
  record({ k: x.k, hit: { lat: b.lat, lon: b.lon, osm: b.osm, got: b.got, via: 'nominatim' } }); record({ k: x.k + '#nom', done: 1 });
  report.push([x.st, x.title, x.name, b.got, b.lat, b.lon, b.osm, b.d.toFixed(1), 'nominatim'].join('\t'));
};

const report = [];
let viaGeo = 0, viaApi = 0, viaNom = 0, none = 0, skipped = 0;
for (const x of todo) {
  if (stop) break;
  const hasPoint = x.lat != null && x.lon != null;
  if (ACTIVITY.test(x.name) || !parts(x.name).words.size) { record({ k: x.k, miss: 'not-a-point' }); skipped++; continue; }
  // 1. exact position already known from the favourites file, and close to this destination
  const known = (geo.get(norm(x.st) + '|' + norm(x.name)) || []).filter(g => !hasPoint || km(x.lat, x.lon, g.lat, g.lon) <= 60);
  if (known.length && new Set(known.map(g => g.lat.toFixed(3) + g.lon.toFixed(3))).size === 1) {
    const g = known[0]; record({ k: x.k, hit: { lat: g.lat, lon: g.lon, osm: g.osm, got: x.name, via: 'geo-file' } }); viaGeo++;
    report.push([x.st, x.title, x.name, x.name, g.lat, g.lon, g.osm, hasPoint ? km(x.lat, x.lon, g.lat, g.lon).toFixed(1) : '', 'geo-file'].join('\t')); continue;
  }
  if (!hasPoint || !KEY) { record({ k: x.k, miss: hasPoint ? 'no-key' : 'no-destination-point' }); continue; }
  // 2. Geoapify inside the destination's area
  const feats = await ask(`${x.name}, ${x.title}, ${x.st}`, x.lat, x.lon);
  if (feats === null) break;
  let best = null;
  for (const f of feats) {
    const p = f.properties || {}; const [flon, flat] = f.geometry?.coordinates || [];
    if (!isFinite(flat) || !isFinite(flon) || (p.country_code && p.country_code !== 'in')) continue;
    if (p.result_type === 'street' || BAD_CATEGORY.test(p.category || '')) continue;
    const nm = p.name || p.address_line1 || ''; if (!nm || !strictMatch(x.name, nm)) continue;
    const d = km(x.lat, x.lon, flat, flon); if (d > 45) continue;
    const raw = p.datasource?.raw || {}; const osm = raw.osm_id ? `${(raw.osm_type || 'n').toLowerCase()}${raw.osm_id}` : 'geoapify';
    if (!best || d < best.d) best = { lat: flat, lon: flon, osm, got: nm, d };
  }
  if (best) { record({ k: x.k, hit: { lat: best.lat, lon: best.lon, osm: best.osm, got: best.got, via: 'geoapify' } }); viaApi++;
    report.push([x.st, x.title, x.name, best.got, best.lat, best.lon, best.osm, best.d.toFixed(1), 'geoapify'].join('\t')); }
  else if (NOM_MAX) {
    const b = await nominatim(x);
    if (b) { nomHit(x, b); viaNom++; } else { record({ k: x.k, miss: 'nomatch' }); if (b === null) record({ k: x.k + '#nom', done: 1 }); none++; }
  } else { record({ k: x.k, miss: 'nomatch' }); none++; }
}
// second pass: places Geoapify already missed on an earlier run, never tried on Nominatim yet
if (NOM_MAX) for (const x of jobs.values()) {
  if (nomStop) break;
  if (state.get(x.k)?.miss !== 'nomatch' || state.has(x.k + '#nom') || x.lat == null) continue;
  const b = await nominatim(x); if (b === undefined) break;
  if (b) { nomHit(x, b); viaNom++; } else record({ k: x.k + '#nom', done: 1 });
}
await new Promise(r => out.end(r));

// two different places must never share one position
const at = new Map();
for (const s of state.values()) if (s.hit) { const q = s.hit.lat.toFixed(4) + ',' + s.hit.lon.toFixed(4); (at.get(q) || at.set(q, []).get(q)).push(s.k); }
const shared = new Set(); for (const ks of at.values()) if (new Set(ks.map(k => k.split('|')[2])).size > 1) ks.forEach(k => shared.add(k));
for (const k of shared) { const s = state.get(k); if (s?.hit) record({ k, miss: 'shared-position', was: s.hit }); }

fs.writeFileSync(reportFile, ['state\tdestination\tlisted as\tmatched as\tlat\tlon\tosm\tkm from destination\tvia', ...report].join('\n') + '\n');

let applied = 0;
if (APPLY) {
  for (const { p, j } of files) {
    for (const d of j.destinations) for (const pl of d.places) {
      if (pl.la != null && pl.lo != null) continue;
      const h = state.get(bare(d.title) + '|' + norm(d.state) + '|' + norm(pl.n))?.hit; if (!h) continue;
      pl.la = +h.lat.toFixed(6); pl.lo = +h.lon.toFixed(6); applied++;
    }
    fs.writeFileSync(p, JSON.stringify(j));
  }
}
console.log(`requests: ${requests}, matched from geo file: ${viaGeo}, matched by Geoapify: ${viaApi}, matched by Nominatim: ${viaNom} (${nomRequests} requests), no safe match: ${none}, not a point: ${skipped}, dropped as shared position: ${shared.size}${APPLY ? `, written to JSON: ${applied}` : ''}`);
console.log(`report: ${reportFile}`);
// work left: never decided, or missed on Geoapify and not yet tried on Nominatim (only counts once Nominatim is in use)
let remaining = 0;
for (const x of jobs.values()) {
  const s = state.get(x.k);
  if (!s) remaining++; else if (NOM_MAX && s.miss === 'nomatch' && x.lat != null && !state.has(x.k + '#nom')) remaining++;
}
console.log(`REMAINING ${remaining}`);
