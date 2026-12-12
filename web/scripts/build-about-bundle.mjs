// Builds web/dist-about/: the About page as a flat site for about.suttru.in (Netlify), where the page sits at the root
// instead of under /portfolio/. Upload that folder to the Netlify site (Deploys > drag and drop). Run: npm run portfolio:about
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(web, 'public', 'portfolio');

export function buildAboutBundle(out = join(web, 'dist-about')) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const dir of ['js', 'vendor', 'data', 'img']) cpSync(join(src, dir), join(out, dir), { recursive: true });
  const html = readFileSync(join(src, 'index.html'), 'utf8').replaceAll('/portfolio/', './');
  writeFileSync(join(out, 'index.html'), html);
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log('About page bundle:', buildAboutBundle());
