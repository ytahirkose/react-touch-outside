# react-touch-outside

[![npm version](https://img.shields.io/npm/v/react-touch-outside.svg)](https://www.npmjs.com/package/react-touch-outside)
[![bundle size](https://img.shields.io/bundlephobia/minzip/react-touch-outside)](https://bundlephobia.com/package/react-touch-outside)
[![Live Demo](https://img.shields.io/badge/demo-live-059669)](https://ytahirkose.github.io/react-touch-outside/)
[![CI](https://github.com/ytahirkose/react-touch-outside/actions/workflows/ci.yml/badge.svg)](https://github.com/ytahirkose/react-touch-outside/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-3178c6)](https://www.typescriptlang.org/)

Lightweight, zero-dependency React hook & component for detecting clicks, touches, focus leaving, `Escape`, and external `<iframe>` focus outside elements — with nested `LayerStack` coordination (`useDismissableLayer`), multi-ref & `[data-touch-outside-branch]` portal support, dismiss `reason` metadata, drag-out protection, Shadow DOM support, mobile tap deduplication, and React Native support.

**[Live Demo →](https://ytahirkose.github.io/react-touch-outside/)** · **[Full Guide →](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)** · **[llms.txt →](https://github.com/ytahirkose/react-touch-outside/blob/main/llms.txt)**

```tsx
import { useTouchOutside } from 'react-touch-outside';

const { ref } = useTouchOutside(() => setOpen(false), { enabled: open, detectEscapeKey: true });
return open ? <div ref={ref}>Menu</div> : null;
```

## Features

- **Nested layer stack** — `useDismissableLayer` + `createLayerStack()` peel off Modal → Dropdown → Tooltip one layer at a time (in render order, portals included) without starving unrelated window listeners or other stacks
- **Focus-outside detection** — `detectFocusOutside` catches keyboard/programmatic focus moving out via `focusin` across Shadow DOM and nested stacks
- **Multi-ref & portal branches** — `branchRefs` (alias `additionalRefs`) and `data-touch-outside-branch` (`BRANCH_ATTRIBUTE`) treat portaled submenus, popovers, and multi-region panels as one logical layer
- **Dismiss reason metadata** — Callbacks receive `(event, reason)` with `TouchOutsideReason` (`'pointer' | 'escape' | 'focus' | 'iframe' | 'native'`), 100% compatible with 0- and 1-arg handlers
- **Drag-out & IME safety** — Pressing inside (or in a branch/ignored element) and releasing outside never dismisses `'click'`/`'mouseup'`; `Escape` ignores IME composition (`isComposing` / `keyCode === 229`)
- **Mobile taps** — In `click` mode touches are evaluated as taps (`touchstart` → `touchend`, < 10px movement), so scrolling never dismisses, and the ghost `click` is suppressed; synthetic `mousedown`/`mouseup` after a touch are deduplicated too, so `['mousedown', 'touchstart']` fires once
- **Scrollbar & detached-target safe** — Grabbing the page or a container scrollbar never dismisses (`excludeScrollbar`, RTL-aware); a target that unmounts mid-click is classified by where the press started (an inside, branch or same-stack child item that closes itself never dismisses the layer, an outside "delete" button still does)
- **Shadow DOM, cross-realm & iframes** — Uses `event.composedPath()` + ShadowRoot host walking, duck-typed DOM guards, and hardened `detectIframe` (ignores capture-phase descendant blurs & hidden tabs). Open shadow roots only: see the GUIDE for closed roots
- **Zero listener churn** — Inline callbacks, selectors, predicates, and ref arrays never re-bind `window` listeners (synced post-commit for React 19 Concurrent Mode safety)
- **Hook + Component + React Native** — `useTouchOutside`, `useDismissableLayer`, `TouchOutside`; on React Native wrap the app in `<TouchOutsideProvider as={View}>` and use `TouchOutsideNative as={View}` / `useTouchOutsideNative` ([guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md#react-native-usage))

## Comparison

Checked against each library's published source in December 2026. "—" means not offered by that API.

| Capability | `react-touch-outside` | Radix `DismissableLayer` | Floating UI `useDismiss` | React Aria `useInteractOutside` | `usehooks-ts` `useOnClickOutside` |
| --- | --- | --- | --- | --- | --- |
| Runtime dependencies | 0 | 5 `@radix-ui/*` | 3 | `react-aria` + 2 | 1 (`lodash.debounce`) |
| Standalone hook for any element | ✅ | Component (internal primitive) | Needs Floating UI context | ✅ | ✅ |
| Nested layer stack | ✅ public `createLayerStack` | ✅ internal | ✅ `FloatingTree` | — | — |
| `Escape` (IME-safe) | ✅ | ✅ | ✅ | — (`useOverlay`) | — |
| Focus-outside | ✅ | ✅ | `FloatingFocusManager` | — | — |
| Portals / multiple regions | `branchRefs`, attribute | React tree + `Branch` | React tree | — | ref array |
| Scrollbar presses ignored | ✅ (page + containers, RTL) | — | ✅ | — | — |
| Detached-target guard | ✅ (by press origin) | — | — | ✅ | ✅ |
| External `<iframe>` focus | ✅ `detectIframe` | — | — | — | — |
| Mobile tap / scroll-safe | ✅ | `deferPointerDownOutside` | drag guard | pointerdown→click pairing | — |
| Shadow DOM `composedPath` | ✅ (+ host walk, open roots) | — | not verified | ✅ (open roots) | — |
| Dismiss `reason` argument | ✅ | separate callbacks | `reason` on `onOpenChange` | — | — |
| React Native | ✅ `TouchOutsideProvider` | — | — | — | — |

Pick Radix / Floating UI / React Aria if you already use those design-system primitives: they also
manage focus, positioning and ARIA. Pick `react-touch-outside` when you need just dismissal logic
with no dependencies, on any element, web and React Native.

## Install

```bash
npm install react-touch-outside
```

## Quick Start

```tsx
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  BRANCH_ATTRIBUTE,
  useTouchOutside,
  useDismissableLayer,
  type TouchOutsideReason
} from 'react-touch-outside';

export function Dropdown({ onClose }: { onClose: (reason: TouchOutsideReason) => void }) {
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const { ref } = useTouchOutside<HTMLDivElement>((_event, reason) => onClose(reason), {
    detectEscapeKey: true,
    detectFocusOutside: true,
    detectIframe: true,
    branchRefs: [submenuRef],
    ignoreSelector: '[data-outside-ignore]'
  });

  return (
    <>
      <div ref={ref}>Click/focus outside or press Escape to close</div>
      {createPortal(<div ref={submenuRef}>Portaled submenu (same layer)</div>, document.body)}
      {createPortal(<div {...{ [BRANCH_ATTRIBUTE]: '' }}>Attribute branch</div>, document.body)}
    </>
  );
}

export function StackedModal({ onClose }: { onClose: (reason: TouchOutsideReason) => void }) {
  const modalRef = useRef<HTMLDivElement>(null);
  const { isTopLayer, depth } = useDismissableLayer(modalRef, (_event, reason) => onClose(reason));
  return <div ref={modalRef}>Layer depth {depth} (top: {String(isTopLayer)})</div>;
}
```

## API Overview

| Export / Option | Type | Default | Description |
| --- | --- | --- | --- |
| `useTouchOutside<T extends Element>(cb, opts?)` | Hook | — | Returns `{ ref, isInside, isOutside }`; `cb(event, reason)` (SVG elements OK) |
| `useDismissableLayer(ref, cb, opts?)` | Hook | `stack: true, enableEscape: true` | Returns `{ isTopLayer, depth }`; `cb(event, reason)` |
| `TouchOutside` / `TouchOutsideNative` | Component | `as="div"` / `as` required on RN | Declarative wrapper (`onOutside(event, reason)`, `stack`, `ref`) |
| `TouchOutsideProvider` | Component | `tapMoveThreshold: 10` | Required root for React Native (`as={View}`) |
| `useTouchOutsideNative(cb, opts?)` | Hook | `eventType: 'touchstart'` | Returns `{ ref, touchProps, isInside, isOutside }`; `cb(event, reason)` |
| `createLayerStack` / `defaultLayerStack` | `() => LayerStack` | — | LIFO overlay stack manager (create stacks once, never inline in render) |
| `BRANCH_ATTRIBUTE` | `'data-touch-outside-branch'` | — | Attribute marking portaled elements as part of the layer (`"false"` opts out) |
| `TouchOutsideReason` | Union type | — | `'pointer' \| 'escape' \| 'focus' \| 'iframe' \| 'native'` |
| `enabled` | `boolean` | `true` | Enable or pause outside detection |
| `stack` | `boolean \| LayerStack` | `false` | Coordinate dismissal across nested overlays |
| `tapMoveThreshold` | `number` | `10` | Max finger travel (px) for a touch to count as a tap in `'click'` mode |
| `eventType` | `EventType \| EventType[]` | `'click'` | `'pointerdown' \| 'mousedown' \| 'mouseup' \| 'click' \| 'touchstart' \| 'touchend'` |
| `branchRefs` / `additionalRefs` | `ReadonlyArray<RefObject<Element \| null>>` | — | External/portaled refs treated as part of the same logical layer |
| `ignoreRefs` / `ignoreSelector` | `ReadonlyArray<RefObject<Element \| null>>` / `string` | — | External targets excluded from outside hits |
| `ignoreEvents` | `(event: Event) => boolean` | — | Predicate to ignore specific events cleanly |
| `excludeScrollbar` | `boolean` | `true` | Ignore presses on the page or a scroll container's scrollbar (RTL-aware) |
| `detectFocusOutside` | `boolean` | `false` | Dismiss when focus moves outside element & branches via `focusin` |
| `detectIframe` | `boolean` | `false` | Detect focus/clicks into external `<iframe>` elements via window `blur` |
| `detectEscapeKey` / `enableEscape` | `boolean` | `false` | Trigger outside callback on `Escape` (IME-composition safe) |
| `debounceMs` | `number` | `0` | Debounce delay (`ms`, cancelled on unmount) |
| `capture` / `stopPropagation` | `boolean` | `false` | Capture phase & propagation control (stacked layers never stop propagation implicitly) |
| `TAP_MOVE_THRESHOLD_PX` | `10` | — | Default tap travel |
| Utilities | functions | — | `isScrollbarEvent`, `containsElement`, `isElementIgnored`, `isTargetIgnored`, `isDomNode`, `isDomElement`, `isReactNative`, `isWeb`, `debounce`, `getDefaultEventType` |

Requires React `>=16.8` (CI smoke-tests 16.8, 17, 18 and 19) and works on Node `>=18` for SSR (CI tests Node 22, 24 and 26 and smoke-tests the build on Node 18 and 20).

## Migrating from other click-outside hooks

| You used | Use |
| --- | --- |
| `usehooks-ts` `useOnClickOutside(ref, handler, 'mousedown')` | `const { ref } = useTouchOutside(handler, { eventType: 'mousedown' })` (or keep your ref: `useDismissableLayer(ref, handler, { stack: false, enableEscape: false, eventType: 'mousedown' })`) |
| `react-use` / `ahooks` `useClickAway(ref, handler)` | `useTouchOutside(handler)` — default `'click'` is also scroll-safe on touch |
| `@mantine/hooks` `useClickOutside(handler, events, nodes)` | `useTouchOutside(handler, { eventType: events, branchRefs: nodeRefs })` |
| `react-onclickoutside` `excludeScrollbar` / `outsideClickIgnoreClass` | on by default (`excludeScrollbar: true`) / `ignoreSelector: '.ignore-react-onclickoutside'` |
| Radix `onPointerDownOutside` / `onEscapeKeyDown` + `preventDefault()` | one callback with `reason`; skip cases with `ignoreEvents` |
| Floating UI `useDismiss({ outsidePress })` | `useDismissableLayer(refs.floating, close, { enabled: open, ignoreRefs: [refs.domReference] })` |

See the **[Full Guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)** for `LayerStack` recipes, `TouchOutside` props, React Native usage, Shadow DOM behavior, and debouncing.

## AI & Agent Discoverability

Machine-readable documentation and coding-agent guidelines ship inside the npm package:

- [`llms.txt`](https://github.com/ytahirkose/react-touch-outside/blob/main/llms.txt) — concise API summary, recipes & gotchas (also exported as `react-touch-outside/llms.txt`)
- [`llms-full.txt`](https://github.com/ytahirkose/react-touch-outside/blob/main/llms-full.txt) — llms.txt + full guide + exact public TypeScript declarations, regenerated on every build (`react-touch-outside/llms-full.txt`)
- [`AGENTS.md`](https://github.com/ytahirkose/react-touch-outside/blob/main/AGENTS.md) — repository conventions, commands, architecture, and invariants
- [`skills/react-touch-outside/SKILL.md`](https://github.com/ytahirkose/react-touch-outside/blob/main/skills/react-touch-outside/SKILL.md) — practical agent skill guide with copy-ready patterns
- [`SECURITY.md`](https://github.com/ytahirkose/react-touch-outside/blob/main/SECURITY.md) — supported versions, reporting policy, and security model
- [`examples/ai-chat-panel.tsx`](https://github.com/ytahirkose/react-touch-outside/blob/main/examples/ai-chat-panel.tsx) — AI chat / command palette panel that stays open while streaming

```tsx
// AI-generated overlay example: accessible popover with branch portal + dismiss telemetry
const { ref } = useTouchOutside<HTMLDivElement>(
  (_event, reason) => analytics.track('popover_dismiss', { reason }),
  { detectEscapeKey: true, detectFocusOutside: true, branchRefs: [popoverPortalRef] }
);
```

## Links

- [Live Interactive Demo](https://ytahirkose.github.io/react-touch-outside/)
- [Full Documentation & Recipes](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)
- [Changelog](https://github.com/ytahirkose/react-touch-outside/blob/main/CHANGELOG.md)
- [Security Policy](https://github.com/ytahirkose/react-touch-outside/blob/main/SECURITY.md)
- [GitHub Repository](https://github.com/ytahirkose/react-touch-outside)

## License

MIT © [Yaşar Tahir Köse](https://github.com/ytahirkose)
