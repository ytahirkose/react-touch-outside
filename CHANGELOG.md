# Changelog

## [1.8.7] - 2026-12-25

### Fixed
- **The click that opens a layer closed it again in real browsers (regression in 1.8.4).** With `enabled: open` and a trigger outside the layer that was not in `ignoreRefs`, the layer opened and closed on the same click. The 1.8.4 change forgot the opening event one microtask too early. jsdom does not run microtasks at that point, so the tests passed.
- A layer opened on `pointerdown`, `mousedown`, `pointerup` or `focus` is no longer closed by the click that ends the same press. With `detectFocusOutside`, the focus that opened the layer no longer closes it.
- A layer opened by an `Escape` key press (for example a "discard changes?" dialog) no longer closes on that same key press.
- A layer shown again by React `<Activity>`, or opened from a button in the same open shadow root, no longer closes on the opening click.
- One press closes at most one stacked layer. Before, a parent also closed when its child stayed in the DOM for an exit animation, or when the child used `pointerdown` or `mousedown`.
- A click on a `<label>` outside the layer calls back once, not twice. A label inside the layer whose control is outside no longer closes it.
- After a right-click inside the layer, activating an outside button with the keyboard closes the layer again.
- React Native: Metro bundled both the ESM and the CJS build when an app imported this package and a library required it. `TouchOutsideProvider` was then invisible to the library's hooks. A `react-native` export condition now resolves both to one file.

### Documentation
- Shorter README. The guide now says that `ignoreRefs` and `ignoreSelector` targets count as inside, which is what the code always did.

## [1.8.6] - 2026-12-25

### Release Integrity
- Add `npm audit` / `npm audit signatures` to CI and publish with npm OIDC Trusted Publishing and SLSA provenance.

## [1.8.5] - 2026-12-25

### Documentation
- Streamlined `README.md` for concise scannability.

## [1.8.4] - 2026-12-25

### Fixed
- Subtract computed left and right border widths when measuring RTL container scrollbars in `isScrollbarEvent`.
- Track `handledStacks` per `Gesture` in `TouchOutsideProvider` so mixed `touchstart`/`touchend` layers do not double-dismiss on one tap.
- Clear `openingEventRef` when disabled and in a microtask after activation so reused event objects can still dismiss.
- Updated `llms.txt`, `llms-full.txt`, `AGENTS.md`, and streamlined `README.md`.

## [1.8.3] - 2026-12-24

### Fixed
- **The click that opens a layer no longer closes it.** With `<button onClick={() => setOpen(true)}>` and `useTouchOutside(() => setOpen(false), { enabled: open })`, React attached the listener while that click was still on its way to `window`, so the layer closed at once unless the trigger was in `ignoreRefs`. This also affected layers opened from inside another layer. A trigger that *toggles* the layer still belongs in `ignoreRefs`.
- `eventType: ['mousedown', 'touchstart']` fired twice when the finger was held longer than 500 ms.

## [1.8.2] - 2026-12-23

No runtime behaviour changes.

### Docs
- **Layers rendered into another document (iframe, popup window):** listeners are attached to the document of the layer's element when the layer is enabled, falling back to the page's document while the element is not rendered. A hook called in the parent page whose element later renders into an iframe or popup (`createPortal` into `iframe.contentDocument`, react-frame-component, react-new-window) therefore listens in the parent page, not inside the frame. Call the hook in a component that is rendered inside the frame / window (GUIDE "Other documents").
- Shadow DOM support covers **open** shadow roots. Inside a closed root, events reach the `window` / `document` listeners retargeted to the host, so a press or focus inside a layer rendered within a closed root counts as outside. Render into an open root or pass a ref to the shadow host (GUIDE "Shadow DOM & Portals").
- SECURITY.md: 1.8.1 was published from a maintainer machine without a provenance attestation (the statement said "from 1.8.1 on"); attestations start with the first release published through `publish.yml`.

### Tooling
- Dev toolchain majors (each version at least 7 days old): ESLint 10 (`eslint` ^10.17.0, `@eslint/js` ^10.0.1), Vitest 5 (`vitest` / `@vitest/coverage-v8` ^5.1.2, vite 8.4.4), `@testing-library/jest-dom` ^8.0.0, `@vitejs/plugin-react` ^6.3.1, `globals` ^17.15.0. Development now needs Node `^22.13 || ^24 || >=26`; the published package still supports Node `>=18` (CI smoke-tests the build on 18 and 20). The dist output is unchanged apart from one dropped dead initializer (`let c=null` → `let c`, flagged by ESLint 10's `no-useless-assignment`).
- Dependabot groups `vitest` / `@vitest/*` and `eslint` / `@eslint/js` majors, so a lone `vitest` major (which fails `npm ci` because `@vitest/coverage-v8` pins its `vitest` peer) is not proposed again.

## [1.8.1] - 2026-12-22

### Fixes
- **Shared registry validation:** a value under `Symbol.for('react-touch-outside.registry.v1')` whose collections lacked `get` / `set` (e.g. a `Set`), whose render counter was not a finite number, or whose stack had a non-function `subscribe` was adopted, and every `stack: true` layer then threw on mount. Such values are now treated as incompatible: that copy uses a private registry (as documented), and an existing value is still never overwritten.
- **Performance with many stacked layers:** deciding whether a layer is the topmost *live* layer scanned every registered layer of the stack, so each outside click / `Escape` cost O(n²) and each stack change re-rendering `useDismissableLayer` / tracked layers cost O(n²). Stacks made by `createLayerStack()` (and `defaultLayerStack`) now expose an internal `Symbol.for('react-touch-outside.stack.at.v1')` lookup, and the check walks down from the top, usually stopping at the first entry. jsdom, 3000 always-mounted `stack: true` layers: ~220 ms → ~14 ms per outside click; toggling one of 1500 `useDismissableLayer` layers: ~115 ms → ~25 ms. Behaviour is unchanged: the check is still evaluated fresh for every layer (custom stacks without the lookup, and stacks created by a 1.8.0 copy, use the previous scan).

### Tooling / supply chain
- New `publish.yml`: releases go through npm trusted publishing (OIDC) with provenance. The tarball is built and packed without OIDC permissions and published by a separate job in the `npm` environment (`id-token: write`, `--ignore-scripts`); the commit must be on `main`, a tag must match the version, and an already-published version is skipped. See `RELEASING.md`.
- CI: every action pinned by commit SHA (current majors on the Node 24 action runtime), `persist-credentials: false`, job timeouts, concurrency, installs with `--ignore-scripts`. Tests run on Node 22, 24 and 26 (+ React 18); the build is smoke-tested on end-of-life Node 18 and 20 because `engines` stays `>=18`. Pages: write permissions only on the deploy job, built on Node 24.
- Dependabot for npm dev dependencies and GitHub Actions (grouped, 7-day cooldown, 30 days for majors).
- Dev dependencies: `@types/react` ^19.3.4, `typescript-eslint` ^8.76.0 (both published 2026-12-14). The lockfile was resolved with `npm install --before=2026-12-16`, so no resolved package is younger than the 7-day cooldown (checked against the registry; this also moved `tinyexec` from 1.6.0 back to 1.5.1). `npm audit`: 0 vulnerabilities.

### Docs
- SECURITY.md: supported Node versions, release / provenance policy, script-dispatched (untrusted) events and registry trust notes. New `RELEASING.md`.

## [1.8.0] - 2026-12-22

### Behaviour changes
- **Outside clicks on elements that remove themselves dismiss again (restores pre-1.7 behaviour).** 1.7.0 skipped every click whose target was detached from the document. In browsers React commits a click handler's update before the `window` listener runs, so with the default `'click'` a genuine outside click on e.g. a "delete row" button never closed the layer. Detached targets are now classified by where the pointer/mouse press started: outside (while the layer was the top layer of its stack) → dismissed; inside, under a stacked child layer, no tracked press (keyboard-activated or programmatic click, `detail === 0`) or a press older than 2 s → skipped as in 1.7.0, so a menu item that closes its own stacked submenu does not also close the parent. Drag-out (press inside, release outside) still never dismisses. A portaled child that is **neither in the same stack nor a branch** (`branchRefs` / `data-touch-outside-branch`) is outside the parent like any other element: an item in it that closes the child also dismisses the parent (as before 1.7; 1.7.0 skipped it). Put such children in the parent's stack or in `branchRefs`.
- **Layers mounted in the same commit are stacked in render order.** A parent and a portaled child (or nested `useTouchOutsideNative` hooks) that open together used to put the parent on top, so a click inside the child or `Escape` closed the parent. Stack order now follows DOM / native nesting first (an ancestor is always below its descendants), then the render that enabled each layer (parents render before children, portaled ones included). Layers opened in separate commits are unchanged (newest on top). Measured mount time in one commit (jsdom): 200 sibling layers about the same as 1.7.0; 200 nested `useDismissableLayer` layers 0.14 s (1.7.0: 5.8 s), because re-ordering notifies stack subscribers once per inserted layer.
- **Stacked focus-outside (`detectFocusOutside` + `stack`) is decided one microtask later**, after the current commit, so `autoFocus` inside a child layer that mounts in the same commit no longer closes its parent. The deferred check is skipped if the layer unmounted, was disabled or switched stacks. Unstacked layers stay synchronous. The callback still receives the original `focusin` event, but after dispatch (`composedPath()` is empty and `currentTarget` is `null`); `stopPropagation: true` is applied synchronously, only if the layer is the top layer when `focusin` fires.
- **`stack: true` is shared by every copy of the package on the page.** The ESM and CJS builds, and separately bundled 1.8+ copies (a host app plus an embedded widget, micro-frontends), now use one `defaultLayerStack` through a versioned `globalThis` registry (`Symbol.for('react-touch-outside.registry.v1')`). This fixes the dual-package hazard, but it also means only the topmost `stack: true` layer across those apps reacts to an outside click or `Escape`. To keep an app's layers independent, pass its own stack: `const appStack = createLayerStack()` and `stack: appStack`. An incompatible value under the key is never overwritten (that copy then uses a private registry).

### Fixes
- **Independent stacks starved each other:** the "already handled" marker was global, so with two `createLayerStack()` stacks (or a custom stack plus `stack: true`) only one layer in the whole app reacted to each outside event. It is now tracked per stack.
- **Infinite render loop with an inline `createLayerStack()`** passed to `useDismissableLayer` ("Maximum update depth exceeded"). Stacked layers now re-render only when their own depth / top-layer state changes (fewer re-renders in general), and a one-time development warning explains how to create stacks.
- **Page scrollbar heuristic ignored real clicks:** on a scrolled page with horizontal overflow, every click on the page background below the first viewport was treated as a scrollbar press. The page scrollbar (`<html>`) is now checked in viewport coordinates (`clientX` / `clientY`, RTL-aware).
- **Performance:** `ignoreSelector` matching walked `closest()` from every node of `composedPath()` (O(depth²)); it is now one `matches()` per path node. In a headless-Chrome benchmark (1000 always-enabled instances, 30-level-deep target) an outside click with `ignoreSelector` went from 15.6 ms to 7.6 ms (4.4 ms without a selector).
- **Press handling cost:** the press-origin check runs only for outside presses on mounted layers, once per event per stack, and `createLayerStack()` stacks answer `getDepth` in O(1), so many always-enabled (dormant) layers cost the same per click as in 1.7.0.
- **Build:** `dist/index.js` / `dist/index.cjs` ended with two `//# sourceMappingURL=` comments; now exactly one.
- **Package hygiene:** `AGENTS.md` (shipped in the tarball) contained an absolute local path.

### Features
- **`tapMoveThreshold` option** (web, default `TAP_MOVE_THRESHOLD_PX` = `10`): how far a touch may move and still count as a tap in the default `'click'` mode (parity with `TouchOutsideProvider`). `Infinity` disables the movement check; negative or `NaN` values fall back to `10`.
- **Any `Element` as the monitored element:** `useTouchOutside<T extends Element>`, `useDismissableLayer<T extends Element>` and `TouchOutsideReturn<T extends Element>` (was `HTMLElement`), so `useTouchOutside<SVGSVGElement>` type-checks. Widening only.
- **Development warning** when `<TouchOutside as={Component}>` / `<TouchOutsideNative>` (web) still has no DOM element at the first user interaction (usually because `Component` does not forward its ref). Components that attach their DOM later (lazy / Suspense) do not trigger it.

### Docs / AI
- Fixed the "let a child handle `Escape`" recipe in GUIDE, `llms.txt` and `SKILL.md`: `ignoreEvents: (e) => e.defaultPrevented` also ignored outside clicks on router links (they call `preventDefault()`); use `(e) => e.type === 'keydown' && e.defaultPrevented` (documented with its `capture` / React 16 limits).
- Removed a stale duplicate options table from GUIDE; documented stable stacks, ordering, the new options, the Escape recipe and a migration table from other click-outside hooks (README, GUIDE, `llms.txt`).
- `SUMMARY.md` (outdated internal summary, not shipped) removed.

### Tooling
- CI: Node 18 dist smoke job (`engines` is `>=18`), React 16.8.0 / 17.0.2 smoke jobs (peer range `>=16.8`), `scripts/smoke-dist.cjs` (CJS/ESM parity, shared stack, SSR of every export), publint, attw, single-sourcemap check and an absolute-path check of the packed files.
- `overrides.parse5 ^8.1.1` clears the dev-only jsdom advisory (GHSA-wp8c-jm64-5g84); `npm audit` reports 0 vulnerabilities.
- Size: `dist/index.js` is ~8.3 KB gzipped (was ~6.5 KB); bundled for production (`NODE_ENV=production`, minified, React external) it is ~7.4 KB gzipped, because development warnings are now stripped. `scripts/check-prod-bundle.mjs` (run in CI) checks that a production bundle contains no warning text, that a browser development bundle (`NODE_ENV=development`, no `process` at runtime) still warns, and that a missing `process` or `process.env` is silent and never throws.
- **Development warnings are strippable.** Each warning site is `try { if (process.env.NODE_ENV !== 'production') warn() } catch {}`. Warnings are shown whenever `process.env.NODE_ENV` is not `'production'`: in Node/SSR, tests, React Native, and every bundler development build that defines it (Vite, webpack, esbuild, Next.js, Parcel). They are removed from production bundles. They are silent only when the code runs unbundled with no `process` / `process.env` at all (e.g. plain ESM from a CDN); before, they were logged there.

## [1.7.0] - 2026-12-21

### Fixes
- **Double fire on touch devices with `['mousedown', 'touchstart']` / `['mouseup', 'touchend']`:** the compatibility `mousedown` / `mouseup` / `click` that mobile browsers synthesize after a touch are now swallowed once each per handled touch (same inside/outside side, 500 ms window). Previously only `click` was deduplicated, so the classic `useOnClickOutside`-style event pair called the callback twice per tap. The layer-stack dedupe covers the same events, so the synthetic `mousedown` can no longer dismiss the next layer after the top one closed on `touchstart`.
- **Dormant stacked layers blocked their parents:** an enabled `stack` layer whose element is not mounted (e.g. an always-enabled `useTouchOutside` whose popover is closed, mounted after its parent) sat on top of the stack and silently swallowed every outside click and `Escape` for the layers below. The top layer is now the topmost *live* layer; `isTopLayer` reflects this too.
- **Targets detached mid-dispatch reported as outside:** clicking an element that removes itself synchronously (e.g. a portaled `branchRefs` submenu item calling `flushSync(() => close())`) dismissed the parent layer. Detached targets are now skipped (same rule as React Aria / usehooks-ts).
- **Types:** `ignoreRefs` is now `ReadonlyArray<RefObject<Element | null>>` (was `Array<RefObject<HTMLElement | null>>`), so SVG refs and readonly arrays type-check. Widening only; existing code still compiles.
- **Source maps:** prepending `"use client";` shifted the generated code by one line; the `.map` files are now shifted accordingly.
- **Invalid `ignoreSelector`:** still never throws, but now logs a one-time development warning instead of failing silently.

### Features
- **`excludeScrollbar` option (default `true`):** presses on the page scrollbar or on a scroll container's scrollbar (RTL-aware) are no longer treated as outside interactions for `pointerdown` / `mousedown` / `mouseup` / `click`. Pass `excludeScrollbar: false` for the previous behaviour.
- **`isScrollbarEvent(event)` utility** exported.

### AI / docs
- New `llms-full.txt` (also exported as `react-touch-outside/llms-full.txt`): `llms.txt` + the full guide + the exact public `.d.ts`, regenerated by `npm run build` (`scripts/build-llms-full.mjs`).
- TSDoc with `@example` on every public hook, component, stack API and type; `llms.txt` gained a "Gotchas" section.
- GUIDE: complete options table, recipes (reason filtering, child-owned `Escape`, primary-button only, streaming AI panels, Floating UI refs) and a troubleshooting table. README comparison table re-checked against competitor sources.
- Demo: new "Scrollbar presses (excludeScrollbar)" card; version pill `v1.7.0`.

### Tooling
- `vitest` / `@vitest/coverage-v8` 3.2 → 4.1 (clears all `npm audit` advisories, incl. critical `tinypool`).
- CI: Node 20/22/24 plus a React 18 job, `npm ci`, npm cache, build-output checks (`"use client"` banner, declaration hygiene, CJS/ESM smoke import, `npm pack --dry-run`); Pages workflow uses `npm ci`.
- Tests run on React 18 as well as 19.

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
