# AGENTS.md — react-touch-outside

Guidance for coding agents working in this repository.

## Commands

Run from the package root (`/Users/yasartahirkose/Desktop/npm-packages/react-touch-outside` or repo root):

- `npm run type-check` — TypeScript check (`tsc --noEmit`)
- `npm run lint` — ESLint (`eslint src`)
- `npm test` — Vitest unit & regression suite (`vitest --run`)
- `npm run build` — tsup ESM/CJS/DTS build (`dist/index.js`, `dist/index.cjs`, `dist/index.d.ts`, `dist/index.d.cts`)
- `npm pack --dry-run --json --cache /tmp/npm-cache` — inspect published package contents

## Architecture

- `src/index.ts` — public barrel export (named + default `useTouchOutside`)
- `src/types.ts` — all public TypeScript interfaces and union types (no runtime code)
- `src/layerStack.ts` — `createLayerStack()`, `defaultLayerStack`, and internal `resolveLayerStack()`
- `src/utils.ts` — cross-realm DOM guards (`isDomNode`, `isDomElement`), Shadow DOM host-walking containment (`containsElement`), selector matching (`isElementIgnored`, `isTargetIgnored`), branch detection (`BRANCH_ATTRIBUTE`, `isBranchTarget`), iframe deep `activeElement` helper (`getDeepActiveElement`), `debounce`, platform helpers, `devWarn`
- `src/useTouchOutside.ts` — `useTouchOutside`, `useDismissableLayer`, `TAP_MOVE_THRESHOLD_PX`, press-origin drag-out guard, mobile tap dedupe, `Escape` IME guard, `focusin` focus-outside detection, hardened `detectIframe`, LIFO `LayerStack` commit-ordered registration
- `src/native.ts` — zero-`react-native`-import React Native support via `TouchOutsideProvider`, `useNativeLayer`, and `useTouchOutsideNative`
- `src/TouchOutside.tsx` — `TouchOutside` and `TouchOutsideNative` `forwardRef` components (`React.createElement` only, React 19 ref cleanup forwarding)
- `src/index.test.tsx`, `src/regressions.test.tsx`, `src/v16.test.tsx` — Vitest + Testing Library test suites

## Non-Negotiable Invariants

1. **Zero runtime dependencies.** Do not add entries to `dependencies` and never import `react-native` at module scope.
2. **100% backwards compatibility.** Preserve existing exports, defaults (`detectFocusOutside: false`, `detectIframe: false`, `detectEscapeKey: false`), and 0-/1-arg callback ergonomics.
3. **`"use client";` at byte 0** of both `dist/index.js` and `dist/index.cjs` (handled in `tsup.config.ts` `onSuccess`).
4. **Declaration hygiene.** Zero `Buffer`, `BufferEncoding`, `NodeJS.*`, or `React.JSX` in `dist/index.d.ts` and `dist/index.d.cts`. Use `ReturnType<typeof setTimeout>` and `React.ElementType` / `React.createElement`.
5. **React 19 / Concurrent Mode purity.** Sync callback and option refs inside `useIsomorphicLayoutEffect`, never mutate shared state during render, and preserve React 19 callback ref cleanup functions in `mergeRefs`.
6. **Non-starving `LayerStack`.** Track handled events per layer stack via `WeakSet<Event>`; do not call `stopImmediatePropagation()`.
7. **Cross-realm & Shadow DOM safety.** Use duck-typed `isDomNode` / `isDomElement` instead of `instanceof Node` / `Element`, inspect `event.composedPath()`, and walk ShadowRoot hosts as fallback. Use `!isDomNode(event.target)` on `window` `blur` checks (avoids both capture-phase element blurs and Proxy window mismatches).
8. **Docs & trust files stay in sync.** When changing public API or version, update `package.json`, `package-lock.json`, `llms.txt`, `skills/react-touch-outside/SKILL.md`, `README.md`, and `CHANGELOG.md`.

## Conventions

- Keep tests deterministic with `vi.useFakeTimers()` and restore `document.activeElement` / `document.visibilityState` descriptors in `afterEach`.
- Before finishing any change, verify `type-check`, `lint`, `test`, `build`, byte-0 `"use client";`, `.d.ts`/`.d.cts` leak checks, and `npm pack --dry-run`.
