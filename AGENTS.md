# AGENTS.md — react-touch-outside

Guidance for coding agents working in this repository.

## Commands

Run from the package root (the repository root):

- `npm run type-check` — TypeScript check (`tsc --noEmit`)
- `npm run lint` — ESLint (`eslint src`)
- `npm test` — Vitest unit & regression suite (`vitest --run`)
- `npm run build` — tsup ESM/CJS/DTS build (`dist/index.js`, `dist/index.cjs`, `dist/index.d.ts`, `dist/index.d.cts`)
- `npm pack --dry-run` — inspect published package contents (must not contain absolute local paths)

## Architecture

- `src/index.ts` — public barrel export (named + default `useTouchOutside`)
- `src/types.ts` — all public TypeScript interfaces and union types (no runtime code)
- `src/layerStack.ts` — `createLayerStack()`, `defaultLayerStack`, internal `resolveLayerStack()`, the shared `globalThis` registry (`Symbol.for('react-touch-outside.registry.v1')`) and render-order stacking (`pushLayerInRenderOrder`, `nextLayerSeq`)
- `src/utils.ts` — cross-realm DOM guards (`isDomNode`, `isDomElement`), Shadow DOM host-walking containment (`containsElement`), selector matching (`isElementIgnored`, `isTargetIgnored`), branch detection (`BRANCH_ATTRIBUTE`, `isBranchTarget`), iframe deep `activeElement` helper (`getDeepActiveElement`), `debounce`, platform helpers, `devWarn`
- `src/useTouchOutside.ts` — `useTouchOutside`, `useDismissableLayer`, `TAP_MOVE_THRESHOLD_PX`, press-origin drag-out guard, opening-gesture guard, mobile tap dedupe, `Escape` IME guard, `focusin` focus-outside detection, hardened `detectIframe`, LIFO `LayerStack` commit-ordered registration
- `src/native.ts` — zero-`react-native`-import React Native support via `TouchOutsideProvider`, `useNativeLayer`, and `useTouchOutsideNative`
- `src/TouchOutside.tsx` — `TouchOutside` and `TouchOutsideNative` `forwardRef` components (`React.createElement` only, React 19 ref cleanup forwarding)
- `scripts/build-llms-full.mjs` — regenerates `llms-full.txt` on every build (never edit it by hand)
- `scripts/smoke-dist.cjs` — dist smoke (CJS/ESM parity, shared stack, SSR); also runs on Node 18 and 20 in CI
- `.github/workflows/release.yml` — release via npm trusted publishing (see `RELEASING.md`); `ci.yml` tests Node 22/24/26; all actions are pinned by commit SHA (keep it that way, Dependabot updates them)
- `scripts/check-prod-bundle.mjs` — bundles `dist/index.js` with `NODE_ENV=production` and fails if any development warning text is left; prints raw / production sizes
- `scripts/smoke-legacy-react.cjs` — React 16.8 / 17 smoke against the packed package (see CI)
- `demo/index.html` — GitHub Pages demo (loads `dist/index.js`; React from esm.sh)
- `src/index.test.tsx`, `src/regressions.test.tsx`, `src/v16.test.tsx`, `src/v17.test.tsx`, `src/v18.test.tsx`, `src/r3.test.tsx`, `src/r4.test.tsx`, `src/v183.test.tsx`, `src/gesture.test.tsx` — Vitest + Testing Library test suites (must also pass on React 18: CI runs a React 18 job; use `it.runIf` for React-19-only behaviour and filter React 18's dev `'error'` listeners when counting `addEventListener` calls)

## Non-Negotiable Invariants

1. **Zero runtime dependencies.** Do not add entries to `dependencies` and never import `react-native` at module scope.
2. **100% backwards compatibility.** Preserve existing exports, defaults (`detectFocusOutside: false`, `detectIframe: false`, `detectEscapeKey: false`), and 0-/1-arg callback ergonomics.
3. **`"use client";` at byte 0** of both `dist/index.js` and `dist/index.cjs` (handled in `tsup.config.ts` `onSuccess`).
4. **Declaration hygiene.** Zero `Buffer`, `BufferEncoding`, `NodeJS.*`, or `React.JSX` in `dist/index.d.ts` and `dist/index.d.cts`. Use `ReturnType<typeof setTimeout>` and `React.ElementType` / `React.createElement`.
5. **React 19 / Concurrent Mode purity.** Sync callback and option refs inside `useIsomorphicLayoutEffect`, never mutate shared state during render, and preserve React 19 callback ref cleanup functions in `mergeRefs`.
6. **Non-starving `LayerStack`.** Track handled events **per stack** (`markEventHandledByStack` / `isEventHandledByStack`); independent stacks must not affect each other; do not call `stopImmediatePropagation()`.
7. **Cross-realm & Shadow DOM safety.** Use duck-typed `isDomNode` / `isDomElement` instead of `instanceof Node` / `Element`, inspect `event.composedPath()`, and walk ShadowRoot hosts as fallback. Use `!isDomNode(event.target)` on `window` `blur` checks (avoids both capture-phase element blurs and Proxy window mismatches).
8. **Docs & trust files stay in sync.** When changing public API or version, update `package.json`, `package-lock.json`, `llms.txt`, `llms-full.txt` (via `npm run build`), `skills/react-touch-outside/SKILL.md`, `README.md`, `docs/GUIDE.md`, `demo/index.html` (version pill), `examples/` and `CHANGELOG.md`.
9. **Stack top = topmost *live* layer.** Use `isEffectiveTop()` (skips registered layers whose element is unmounted), never raw `stack.isTop()`, inside `useTouchOutside.ts`; it walks down from the top through the `Symbol.for('react-touch-outside.stack.at.v1')` hook of `createLayerStack()` stacks (never cache its result across a dispatch: callbacks can open or close layers synchronously). Push through `pushLayerInRenderOrder()` with the layer's render sequence (`useMemo(nextLayerSeq, [enabled, stack])`).
10. **Source maps stay aligned.** `tsup.config.ts` shifts `mappings` by one line when it prepends `"use client";` and keeps exactly one `sourceMappingURL` comment.
11. **Registry contract.** The `globalThis` registry key `react-touch-outside.registry.v1` is shared across installed versions: only add fields; any incompatible change needs a new key. Never overwrite a value of unknown shape, and validate every method you call on an adopted registry (`isSharedRegistry`). Newer copies must not require newly added fields in `isSharedRegistry` (an older copy may have created the registry first); add missing fields lazily to the existing object. The same applies to the stack hooks `Symbol.for('react-touch-outside.stack.batch.v1')` and `Symbol.for('react-touch-outside.stack.at.v1')`.
12. **No absolute local paths** in shipped files (CI greps the packed tarball).
13. **Strippable dev warnings.** Write every warning site as `try { if (process.env.NODE_ENV !== 'production') { devWarn(...) } } catch {}`: the literal is replaced by bundlers (dead code in production, `'development'` in browser dev builds) and a missing `process` / `process.env` throws inside the `try` (silent). Never add a `typeof process` guard (bundlers do not replace it, which silences browser dev builds) and never read `process.env` outside a `try`. `scripts/check-prod-bundle.mjs` enforces this.

14. **jsdom is not a browser.** Browsers run microtasks between two listeners of one user event; jsdom does not. So React has already rendered, run effects and settled promises before a real click reaches `window`. Never use a microtask to mean "after this event" (that broke the opening-click guard in 1.8.4 to 1.8.6), and test event-order changes with `openDuring` in `src/gesture.test.tsx` and in a real browser.
15. **One file for React Native.** `exports["."]["react-native"]` stays first and points to `dist/index.cjs`. Otherwise Metro bundles both builds and the provider's React context is not shared.

## Conventions

- Keep tests deterministic with `vi.useFakeTimers()` and restore `document.activeElement` / `document.visibilityState` descriptors in `afterEach`.
- Development needs Node `^22.13 || ^24 || >=26` (vitest 5 / vite 8, jest-dom 8, ESLint 10); the published package supports Node `>=18`.
- Before finishing any change, verify `type-check`, `lint`, `test`, `build`, `node scripts/smoke-dist.cjs`, `node scripts/check-prod-bundle.mjs`, byte-0 `"use client";`, `.d.ts`/`.d.cts` leak checks, publint, attw and `npm pack --dry-run`.
