# Changelog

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
