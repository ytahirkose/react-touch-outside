// Smoke test for older React versions that the peer range (react >=16.8) claims.
//
// Run it from a scratch directory where the packed package, an old react/react-dom and jsdom
// are installed, e.g. (see .github/workflows/ci.yml):
//   npm pack && mkdir ../legacy && cd ../legacy && npm init -y
//   npm i ../react-touch-outside/react-touch-outside-*.tgz react@16.8.0 react-dom@16.8.0 jsdom@26
//   node ../react-touch-outside/scripts/smoke-legacy-react.cjs
//
// Modules are resolved from the current working directory, so the package under test uses the
// old React installed there.
'use strict';

const path = require('node:path');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');

const load = createRequire(path.join(process.cwd(), 'package.json'));
const { JSDOM } = load('jsdom');

const dom = new JSDOM('<!doctype html><div id="root"></div><button id="out">out</button>');
const { window } = dom;
global.window = window;
global.document = window.document;
// Node 21+ defines a read-only global `navigator`.
Object.defineProperty(global, 'navigator', { value: window.navigator, configurable: true });
// React 16's scheduler needs requestAnimationFrame.
global.requestAnimationFrame = window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
global.cancelAnimationFrame = window.cancelAnimationFrame = (id) => clearTimeout(id);

const React = load('react');
const ReactDOM = load('react-dom');
const { act } = load('react-dom/test-utils');
const { useTouchOutside, useDismissableLayer, TouchOutside, createLayerStack } = load(
  'react-touch-outside'
);

const calls = [];
const stack = createLayerStack();

function App() {
  const hook = useTouchOutside((_event, reason) => calls.push(`hook:${reason}`), {
    detectEscapeKey: true
  });
  const layerRef = React.useRef(null);
  useDismissableLayer(layerRef, (_event, reason) => calls.push(`layer:${reason}`), { stack });
  return React.createElement(
    'div',
    null,
    React.createElement('div', { ref: hook.ref }, 'hook'),
    React.createElement('div', { ref: layerRef }, 'layer'),
    React.createElement(
      TouchOutside,
      { onOutside: (_event, reason) => calls.push(`component:${reason}`) },
      'component'
    )
  );
}

const container = document.getElementById('root');
act(() => {
  ReactDOM.render(React.createElement(App), container);
});

act(() => {
  document
    .getElementById('out')
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
});

assert.deepEqual(calls.sort(), [
  'component:pointer',
  'hook:escape',
  'hook:pointer',
  'layer:escape',
  'layer:pointer'
]);

act(() => {
  ReactDOM.unmountComponentAtNode(container);
});
assert.equal(stack.size(), 0, 'layers must leave the stack on unmount');

console.log(`legacy React smoke OK with React ${React.version} on Node ${process.version}`);
process.exit(0);
