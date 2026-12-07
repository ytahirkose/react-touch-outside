# Changelog

## 1.4.0 - 2026-12-07

### Features
- **Event Predicate Filtering (`ignoreEvents`):** Added `ignoreEvents?: (event: Event) => boolean` (stored in a stable ref) across `useTouchOutside`, `useDismissableLayer`, and `TouchOutside` to skip specific outside, Escape, or iframe-blur events without listener churn.
- **External Iframe Click Detection (`detectIframe`):** Added `detectIframe?: boolean` (default `false`) to detect focus moving into external `<iframe>` elements via `ownerWin` `'blur'` while respecting inside iframes, `ignoreRefs`/`ignoreSelector`, `ignoreEvents`, and active `LayerStack` order.

### Fixes
- **Pure Render in StrictMode & Concurrent Mode:** Removed render-body mutation of `layerActivationSeq` and `activationSeqRef.current`, managing `LayerStack` registration and DOM-descendant ordering strictly inside `useIsomorphicLayoutEffect`.
- **Cross-Realm & Cross-Document Safety:** Added duck-typed `isDomNode` / `isDomElement` guards in `src/utils.ts` (replacing global `instanceof Node` / `instanceof Element` checks) and bound pointer/touch, Escape, and iframe-blur listeners to `elementRef.current?.ownerDocument` and `ownerDoc?.defaultView`.

## 1.3.0 - 2026-12-06

### Features
- **Layer Stack Coordination (`src/layerStack.ts`):** Added `createLayerStack()`, `defaultLayerStack`, and `LayerStack` type for LIFO coordination across nested overlays.
- **Stack Option & Escape Alias:** Added `stack?: boolean | LayerStack` and `enableEscape?: boolean` on `UseTouchOutsideOptions` / `TouchOutsideOptions` and `TouchOutsideProps` so only the topmost active layer handles outside clicks or `Escape` presses (with `stopImmediatePropagation` and mobile touch dedupe across layers).
- **New `useDismissableLayer` Hook:** Exported `useDismissableLayer(ref, onDismiss, options?)` returning `{ isTopLayer, depth }` (defaulting `stack: true`, `enableEscape: true`).
- **Interactive Demo & Tests:** Upgraded `demo/index.html` with a live "Nested Layer Stack (Modal -> Dropdown -> Tooltip)" playground showing depth badges (`Depth 1 -> 2 -> 3`) and added comprehensive 3-layer stack tests.

## 1.2.0 - 2026-12-05

### Improvements
- **Safe Selector Matching:** Guarded `ignoreSelector` against empty or invalid CSS selectors and handled `Text` node event targets cleanly via `parentElement`.
- **Interactive Demo & CI:** Added zero-build React 19 + `./dist/index.js` playground in `demo/index.html` (dropdown/modal card, ignored floating toolbar, Shadow DOM widget, mobile tap dedupe simulator, and live event counter/log) plus GitHub Actions CI & Pages workflows.
- **Test Coverage:** Added tests for real open Shadow DOM `composedPath()`, invalid `ignoreSelector` safety, dynamic `enabled` toggling, and SSR `renderToString`.
- **Documentation:** Slimmed `README.md` for npm clarity and moved comprehensive guides (React Native, Shadow DOM, debouncing, best practices) to `docs/GUIDE.md`.

## 1.1.0 - 2026-12-05

### Fixes
- **Mobile Double-Fire Fix:** Deduplicates synthetic `click` events arriving immediately after `touchstart` so outside callbacks run once instead of twice on touch devices.
- **Stable Callback Refs:** Inline callbacks (`callback`, `onOutside`, `onInside`, `ignoreRefs`) no longer tear down and re-register `window` event listeners on every render.
- **Reactive State:** `isInside` and `isOutside` now trigger React state updates (only on actual state transitions) so UI rendering `{isOutside && ...}` updates reliably.
- **Unmount Cleanup:** Debounced outside callbacks are cancelled automatically on unmount or when disabled.
- **TouchOutside Component:** Fixed double invocation of `onOutside` and stabilized `useImperativeHandle` ref.
- **ESM/CJS Module Alignment:** Fixed `"type": "module"` with `.js` (ESM) / `.cjs` (CJS) extensions and proper `"exports"` map.
- Replaced `NodeJS.Timeout` with `ReturnType<typeof setTimeout>` and updated `React.JSX.IntrinsicElements` for React 19 + TS 5.9 compatibility.

### Features
- Added `ignoreRefs` and `ignoreSelector` options to exclude trigger buttons/portals cleanly.
- Added `detectEscapeKey?: boolean` option for closing modals/popovers on `Escape`.
- Added Shadow DOM support via `event.composedPath()`.
- Expanded `eventType` to support `'pointerdown' | 'mousedown' | 'mouseup' | 'click' | 'touchstart' | 'touchend'` or an array of event types, plus generic `useTouchOutside<T>()`.
- Replaced placeholder test file with a comprehensive Vitest + Testing Library test suite and upgraded devDependencies.
