// Copies the browser builds the About page needs into web/public/portfolio/vendor/ (run: npm run portfolio:vendor).
// GSAP ships minified builds; Three.js does not, so a tree-shaken minified ES module is bundled with esbuild.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(web, 'public', 'portfolio', 'vendor');
mkdirSync(out, { recursive: true });

for (const f of ['gsap.min.js', 'ScrollTrigger.min.js']) copyFileSync(join(web, 'node_modules', 'gsap', 'dist', f), join(out, f));

buildSync({
  entryPoints: [join(web, 'scripts', 'three-hero-entry.mjs')],
  outfile: join(out, 'three-hero.min.js'),
  bundle: true, minify: true, format: 'esm', target: 'es2020', legalComments: 'none',
});
console.log('vendor files written to', out);
