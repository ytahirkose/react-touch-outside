// Smoke test for the built package (run after `npm run build`). It must work on every Node version
// in `engines` (CI runs it on Node 18 as well), so it only needs `react` and `react-dom/server`.
//
// Checks: CJS + ESM entry points load, both expose the same API, share one `defaultLayerStack`
// (dual-package hazard), and every hook/component renders on the server without touching the DOM.
'use strict';

const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');

async function main() {
  const cjs = require(path.join(root, 'dist/index.cjs'));
  const esm = await import(pathToFileURL(path.join(root, 'dist/index.js')).href);

  const cjsKeys = Object.keys(cjs).filter((key) => key !== '__esModule').sort();
  const esmKeys = Object.keys(esm).sort();
  assert.deepEqual(cjsKeys, esmKeys, 'CJS and ESM builds expose different exports');
  assert.equal(typeof cjs.useTouchOutside, 'function');
  assert.equal(cjs.default, cjs.useTouchOutside);
  assert.equal(esm.default, esm.useTouchOutside);
  assert.equal(
    cjs.defaultLayerStack,
    esm.defaultLayerStack,
    'CJS and ESM builds must share one defaultLayerStack'
  );

  // Metro must load one file for `import` and `require`: the native provider and hooks talk through
  // a React context, which two copies would not share. The condition has to come first.
  const entry = require(path.join(root, 'package.json')).exports['.'];
  assert.equal(Object.keys(entry)[0], 'react-native', '"react-native" must be the first condition');
  assert.equal(entry['react-native'].default, './dist/index.cjs');

  const React = require('react');
  const { renderToString } = require('react-dom/server');
  const m = cjs;
  function App() {
    const { ref } = m.useTouchOutside(() => {}, {
      detectEscapeKey: true,
      detectFocusOutside: true,
      detectIframe: true,
      stack: true
    });
    const layerRef = React.useRef(null);
    m.useDismissableLayer(layerRef, () => {});
    m.useTouchOutsideNative(() => {});
    return React.createElement(
      'div',
      { ref },
      React.createElement('div', { ref: layerRef }, 'layer'),
      React.createElement(m.TouchOutside, { onOutside() {} }, 'component'),
      React.createElement(
        m.TouchOutsideProvider,
        null,
        React.createElement(m.TouchOutsideNative, null, 'native')
      )
    );
  }
  const html = renderToString(React.createElement(App));
  assert.ok(html.includes('component') && html.includes('native'), 'SSR output is incomplete');
  assert.equal(m.defaultLayerStack.size(), 0, 'SSR must not register layers');

  console.log(`dist smoke OK on Node ${process.version} with React ${React.version}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
