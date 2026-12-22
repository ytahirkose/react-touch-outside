// Bundles dist/index.js as an app would (NODE_ENV=production, minified, React external) and checks
// that every development warning is stripped. Prints raw and production sizes.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const size = (code) => `${code.length} B min / ${gzipSync(code).length} B gz`;

async function bundle(nodeEnv) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: 'esm',
    write: false,
    logLevel: 'silent',
    external: ['react', 'react-dom', 'react-native'],
    define: { 'process.env.NODE_ENV': JSON.stringify(nodeEnv) }
  });
  return Buffer.from(result.outputFiles[0].contents);
}

const raw = readFileSync(entry);
const production = await bundle('production');
const development = await bundle('development');
const text = production.toString();
const leaked = ['[react-touch-outside]', 'unattached-ref', 'unstable-stack', 'invalid-selector', 'missing-provider'].filter(
  (needle) => text.includes(needle)
);
console.log(`dist/index.js (raw):         ${size(raw)}`);
console.log(`bundled, development:        ${size(development)}`);
console.log(`bundled, production:         ${size(production)}`);
if (leaked.length > 0) {
  console.error(`development warnings left in the production bundle: ${leaked.join(', ')}`);
  process.exit(1);
}
console.log('production bundle contains no development warnings');
