// Real clicks, taps and keys in Chrome against the built package. jsdom runs microtasks at another
// time than browsers do, so it cannot show whether the event that opens a layer also closes it.
// Usage: node scripts/smoke-browser.mjs [path to index.js]   (needs an installed Chrome)
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const root = resolve(import.meta.dirname, '..');
const entry = resolve(process.argv[2] ?? resolve(root, 'dist/index.js'));

const app = `
  import React, { useState } from 'react';
  import { createRoot } from 'react-dom/client';
  import { useTouchOutside } from 'react-touch-outside';

  function Layer({ name, on }) {
    const [open, setOpen] = useState(false);
    const { ref } = useTouchOutside(() => setOpen(false), { enabled: open, detectEscapeKey: true });
    return (
      <p>
        <button id={name} {...{ [on]: () => setOpen(true) }}>{name}</button>
        {open && <span ref={ref} id={name + '-layer'}>layer</span>}
      </p>
    );
  }
  createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <Layer name="click" on="onClick" />
      <Layer name="pointerdown" on="onPointerDown" />
      <Layer name="mousedown" on="onMouseDown" />
      <button id="outside">outside</button>
    </React.StrictMode>
  );
`;
const bundle = await build({
  stdin: { contents: app, loader: 'jsx', resolveDir: root },
  alias: {
    'react-touch-outside': entry,
    // One copy of React, also for a build outside this folder
    react: resolve(root, 'node_modules/react'),
    'react-dom': resolve(root, 'node_modules/react-dom')
  },
  bundle: true,
  write: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'error'
});

const browser = await chromium.launch({ channel: 'chrome' });
let failed = 0;
try {
  for (const hasTouch of [false, true]) {
    const page = await (await browser.newContext({ hasTouch })).newPage();
    page.setDefaultTimeout(5000);
    await page.setContent('<div id="root"></div>');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const press = (id) => (hasTouch ? page.tap(id) : page.click(id));
    const isOpen = async (name) => {
      await page.waitForTimeout(100);
      return (await page.locator(`#${name}-layer`).count()) === 1;
    };
    for (const name of ['click', 'pointerdown', 'mousedown']) {
      const label = `${hasTouch ? 'touch' : 'mouse'}, opened on ${name}`;
      try {
        await press(`#${name}`);
        assert.equal(await isOpen(name), true, 'the opening press keeps the layer open');
        await press(`#${name}-layer`);
        assert.equal(await isOpen(name), true, 'a press inside keeps it open');
        await press('#outside');
        assert.equal(await isOpen(name), false, 'a press outside closes it');
        await press(`#${name}`);
        await page.keyboard.press('Escape');
        assert.equal(await isOpen(name), false, 'Escape closes it');
        console.log(`ok    ${label}`);
      } catch (error) {
        failed += 1;
        console.error(`FAIL  ${label}: ${error.message.split('\n')[0]}`);
        await press('#outside');
      }
    }
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
