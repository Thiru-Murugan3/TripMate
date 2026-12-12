// Test helper: bundles a TypeScript file with esbuild and imports it, so Angular-free .ts logic can be tested under `node --test`
// without a browser. gsap and three stay external (they are never needed by the pure logic).
import { buildSync } from 'esbuild';

export async function loadTs(path) {
  const { outputFiles } = buildSync({
    entryPoints: [path], bundle: true, format: 'esm', platform: 'neutral', write: false,
    external: ['gsap', 'three'], logLevel: 'silent',
  });
  const code = outputFiles[0].text;
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
}
