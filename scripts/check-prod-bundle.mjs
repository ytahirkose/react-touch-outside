// Bundles dist/index.js the way apps do and checks the development-warning contract:
// 1. production (NODE_ENV=production, minified): no warning text is left in the bundle;
// 2. browser development bundle (NODE_ENV=development, no `process` global at runtime): warns;
// 3. unbundled-like code (literal `process.env.NODE_ENV` kept) with no `process`, or with a
//    `process` that has no `env`: silent and never throws.
// Prints raw and production sizes.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const entry = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const size = (code) => `${code.length} B min / ${gzipSync(code).length} B gz`;
let failed = false;
const fail = (message) => {
  console.error(`FAIL: ${message}`);
  failed = true;
};

// React is not needed to exercise a warning path; stub it so the bundle runs without `process`.
const stubReact = {
  name: 'stub-react',
  setup(b) {
    b.onResolve({ filter: /^react(-dom|-native)?(\/.*)?$/ }, (args) => ({ path: args.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents:
        'const noop = () => ({});' +
        'const names = ["createContext","forwardRef","memo","createElement","useState","useRef","useEffect",' +
        '"useLayoutEffect","useMemo","useCallback","useContext","useImperativeHandle","createPortal","flushSync"];' +
        'const stub = {}; for (const name of names) stub[name] = noop; stub.default = stub; module.exports = stub;',
      loader: 'js'
    }));
  }
};

async function bundle({ nodeEnv, browserProbe }) {
  const result = await build({
    ...(browserProbe
      ? {
          stdin: {
            contents: `import { isElementIgnored } from ${JSON.stringify(entry)};
              window.__probe = () => isElementIgnored(document.body, [], '[[invalid-selector');`,
            resolveDir: process.cwd()
          },
          format: 'iife',
          platform: 'browser',
          plugins: [stubReact]
        }
      : { entryPoints: [entry], format: 'esm', external: ['react', 'react-dom', 'react-native'] }),
    bundle: true,
    minify: true,
    write: false,
    logLevel: 'silent',
    define: nodeEnv ? { 'process.env.NODE_ENV': JSON.stringify(nodeEnv) } : {}
  });
  return Buffer.from(result.outputFiles[0].contents);
}

function runInBrowser(code, processValue) {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  const warnings = [];
  dom.window.console.warn = (...args) => warnings.push(args.join(' '));
  if (processValue !== undefined) {
    dom.window.process = processValue;
  }
  dom.window.eval(code.toString());
  let threw = null;
  try {
    dom.window.__probe();
  } catch (error) {
    threw = error;
  }
  dom.window.close();
  return { warnings, threw };
}

const raw = readFileSync(entry);
const production = await bundle({ nodeEnv: 'production' });
const development = await bundle({ nodeEnv: 'development' });
console.log(`dist/index.js (raw):         ${size(raw)}`);
console.log(`bundled, development:        ${size(development)}`);
console.log(`bundled, production:         ${size(production)}`);

const leaked = ['[react-touch-outside]', 'unattached-ref', 'unstable-stack', 'invalid-selector', 'missing-provider'].filter(
  (needle) => production.toString().includes(needle)
);
if (leaked.length > 0) fail(`development warnings left in the production bundle: ${leaked.join(', ')}`);

const devRun = runInBrowser(await bundle({ nodeEnv: 'development', browserProbe: true }));
if (devRun.threw || devRun.warnings.length !== 1) {
  fail(`browser development bundle should warn once (warnings: ${devRun.warnings.length}, threw: ${devRun.threw})`);
}
const prodRun = runInBrowser(await bundle({ nodeEnv: 'production', browserProbe: true }));
if (prodRun.threw || prodRun.warnings.length !== 0) fail('browser production bundle must be silent');

const literal = await bundle({ browserProbe: true });
for (const [label, processValue] of [
  ['no process', undefined],
  ['process without env', { browser: true }]
]) {
  const run = runInBrowser(literal, processValue);
  if (run.threw || run.warnings.length !== 0) {
    fail(`${label}: must be silent and not throw (warnings: ${run.warnings.length}, threw: ${run.threw})`);
  }
}

if (failed) process.exit(1);
console.log('production bundle has no warnings; browser dev bundle warns; missing process/env is silent');
