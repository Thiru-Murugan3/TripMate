// Projects Suttru place coordinates to the flat map the About page hero draws (x, y in [-1, 1]).
const LAT0 = 21.5, LON0 = 83, COS = Math.cos(LAT0 * Math.PI / 180);
const BOUNDS = { latMin: 6, latMax: 37.5, lonMin: 68, lonMax: 98 };
const SCALE = 1 / Math.max(Math.abs(BOUNDS.latMin - LAT0), Math.abs(BOUNDS.latMax - LAT0), Math.abs(BOUNDS.lonMin - LON0) * COS, Math.abs(BOUNDS.lonMax - LON0) * COS);
const CELL = 0.12;

/** The route the hero draws, in this order. */
export const CITIES = {
  Delhi: [28.6139, 77.209], Jaipur: [26.9124, 75.7873], Mumbai: [19.076, 72.8777],
  Goa: [15.4909, 73.8278], Kochi: [9.9312, 76.2673], Chennai: [13.0827, 80.2707],
};

export function projectIndia(lat, lon) {
  return [(lon - LON0) * COS * SCALE, (lat - LAT0) * SCALE];
}

const inIndia = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon)
  && lat >= BOUNDS.latMin && lat <= BOUNDS.latMax && lon >= BOUNDS.lonMin && lon <= BOUNDS.lonMax;
const round4 = (n) => Math.round(n * 1e4) / 1e4;

/** One point per 0.12 degree cell (first row wins), then an even stride down to `max`; returns projected [x, y] pairs. */
export function samplePoints(rows, max) {
  const seen = new Set(), kept = [];
  for (const { lat, lon } of rows) {
    if (!inIndia(lat, lon)) continue;
    const cell = Math.floor(lat / CELL) + ':' + Math.floor(lon / CELL);
    if (seen.has(cell)) continue;
    seen.add(cell); kept.push([lat, lon]);
  }
  const picked = kept.length <= max ? kept : Array.from({ length: max }, (_, i) => kept[Math.floor(i * kept.length / max)]);
  return picked.map(([lat, lon]) => projectIndia(lat, lon).map(round4));
}
