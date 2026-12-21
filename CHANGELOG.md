# Changelog

## [Unreleased]

## [1.6.1] - 2026-12-21

### Fixes
- **Nested `data-touch-outside-branch="false"` subtree opt-out (`src/utils.ts`):** `isBranchTarget()` now checks the nearest ancestor carrying `data-touch-outside-branch` (across `composedPath()` and Shadow DOM hosts with cycle guards), so setting `data-touch-outside-branch="false"` inside a parent branch properly opts the subtree out (and an inner `"true"` opts back in).
- **Demo:** Updated version badge to `v1.6.1`.

## [1.6.0] - 2026-12-20

### Features
- **Focus-outside detection (`detectFocusOutside`):** Added `detectFocusOutside?: boolean` (default `false`) listening to `focusin` on `ownerDocument` while respecting `ignoreRefs`, `ignoreSelector`, `branchRefs` / `additionalRefs`, `[data-touch-outside-branch]`, `ignoreEvents`, Shadow DOM `composedPath()`, and nested `LayerStack` order. Ignores non-Element `focusin` targets (e.g. `document`).
- **Multi-ref & portal branch support:** Added `branchRefs?: ReadonlyArray<RefObject<Element | null>>`, alias `additionalRefs`, and exported `BRANCH_ATTRIBUTE = 'data-touch-outside-branch'` (set `"false"` to opt a subtree out) so portaled submenus, popovers, toolbars, and SVG/multi-region panels behave as one logical layer across pointer, touch, focus, and iframe checks without listener churn.
- **Dismiss reason metadata (`TouchOutsideReason`):** Exported `TouchOutsideReason = 'pointer' | 'escape' | 'focus' | 'iframe' | 'native'` and `TouchOutsideCallback`. Callbacks (`useTouchOutside`, `useDismissableLayer`, `TouchOutside`, `useTouchOutsideNative`, `TouchOutsideNative`, and `onOutside`) now pass `reason` as the second argument (100% backwards-compatible with 0- and 1-arg handlers and preserved through `debounceMs`).

### Fixes
- **Drag-out false dismissal guard:** Starting a `pointerdown`/`mousedown` inside the layer (or inside a branch / ignored element) and releasing outside no longer falsely dismisses `'click'` or `'mouseup'`. Uses passive capture tracking with next-tick reset so stopped inside clicks cannot leave the guard stuck.
- **Mobile tap inside→outside & click dedupe:** In default `'click'` mode, taps that start inside and lift outside no longer dismiss, and synthetic click deduplication matches same-side (`inside`/`outside`) state so an immediate outside click after an inside tap is not swallowed.
- **IME composition `Escape` guard:** `Escape` key presses with `isComposing: true` or `keyCode === 229` are now ignored so cancelling IME candidate windows never dismisses overlays.
- **Hardened `detectIframe`:** Ignores descendant element/document `blur` events reaching `window` in `capture: true` mode (via `!isDomNode(event.target)`), ignores blur events when `ownerDoc.visibilityState === 'hidden'`, walks open ShadowRoot `activeElement` chains to detect shadow-hosted iframes, compares `tagName.toUpperCase() === 'IFRAME'`, and treats iframes inside branches as inside.
- **Shadow DOM host walking without `composedPath()`:** `containsElement` (widened to accept `Element | null`), `isElementIgnored`, `isTargetIgnored`, and `pushLayerOrdered` now walk `getRootNode().host` with cycle guards when `event.composedPath()` is unavailable (e.g. `window.blur` or direct utility calls).
- **React 19 Concurrent & ref cleanup safety:** Synced callback/option refs inside `useIsomorphicLayoutEffect` (preventing aborted concurrent renders from leaking uncommitted closures) and preserved React 19 callback ref cleanup functions in `TouchOutside` / `TouchOutsideNative` `mergeRefs`.
- **React Native provider hardening:** Deduplicated commit-batch entries in `pushNativeLayerOrdered`, guarded `TouchOutsideProvider`'s queued microtask dispatch against post-unmount execution, and cleared active `gesturesRef` entries on unmount.
- **`debounce` hardening:** Guards `NaN` / non-finite wait values to `0`.

### AI Discoverability & Trust Files
- Added and published `llms.txt` (also exported via `"./llms.txt": "./llms.txt"`), `AGENTS.md`, `SECURITY.md`, and `skills/react-touch-outside/SKILL.md`.
- Updated `README.md` with a competitor comparison table (vs Radix `DismissableLayer` & `usehooks-ts`), v1.6.0 examples, and AI discoverability links. Updated `demo/index.html` header badge to `v1.6.0`.

## [1.5.0] - 2026-12-13

### Fixes
- **`"use client"` directive restored in the build output.** tsup's tree-shaking pass dropped the esbuild banner, so published bundles lacked the directive needed by the Next.js App Router. It is now prepended after the build.
- **React Native actually works now:** the hook used to attach listeners only on the web, so on React Native nothing was ever detected (and `isReactNative() ? ownerDoc : ownerWin` was dead code). Added `TouchOutsideProvider` — render it once at the app root with `as={View}`; it observes touches with `onTouchStartCapture` / `onTouchEndCapture`. `TouchOutsideNative` / `useTouchOutsideNative` register with it (the hook now also returns `touchProps` to spread on the monitored view). Supports `enabled`, `eventType` (`touchstart` = immediate, `touchend`/`click` = tap with 10pt movement threshold), `onOutside`, `onInside`, `debounceMs`, `ignoreEvents` and `stack` (nested layers ordered parent → child). Missing provider / missing `as` logs a development warning.
- **`TouchOutsideNative`:** no longer defaults `as` to the invalid host string `'View'` (renders `'div'` on the web; on React Native `as={View}` is required) and no longer overrides a user-supplied `eventType` (default is still `'touchstart'`).
- **Scrolling no longer dismisses on touch devices:** in `'click'` mode the implicitly added `touchstart` listener dismissed as soon as a finger touched outside, so starting a scroll outside closed popovers. Touches are now evaluated as taps: `touchstart` records the start point and the interaction is handled on `touchend` only if the finger moved < 10px (`TAP_MOVE_THRESHOLD_PX`) and the touch was not cancelled or multi-finger. The following ghost `click` is still deduplicated. Explicit `eventType: 'touchstart'` keeps immediate dismissal.
- **Layer stack no longer starves other listeners:** stacked layers called `stopImmediatePropagation()` on outside clicks/touches, `Escape` and iframe blur, preventing unrelated `window`/`document` listeners from running. Only-the-top-layer handling now relies solely on per-event marking; use `stopPropagation: true` to stop events explicitly.
- **`detectIframe`:** `document.activeElement` is now read one tick after the window `blur` (some browsers only update it afterwards); the pending check is cleared on unmount / option change.
- **`ignoreSelector`** is kept in a ref, so changing it no longer tears down and re-attaches window listeners.
- **`TouchOutside` `wrapperProps.ref`** no longer replaces the internal ref (which silently broke detection); both refs now receive the element.
- **Types:** `TouchOutsideProps['as']` / `TouchOutsideNativeProps['as']` are now `React.ElementType` instead of `keyof React.JSX.IntrinsicElements` / `ComponentType`, so the declarations work with older `@types/react` that lack the `React.JSX` namespace (peer range `react >=16.8` is accurate: the build does not use `react/jsx-runtime`).
- **Packaging:** `exports` now points `require` consumers at `index.d.cts` (the package is `"type": "module"`); `.npmignore` no longer lists `CHANGELOG.md`, which `files` publishes.

### Docs
- README, GUIDE, SUMMARY and `examples/react-native-example.tsx` describe the real React Native setup; bundle-size figures updated (~5.0 KB gzipped ESM).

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
