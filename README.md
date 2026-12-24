# react-touch-outside

[![npm version](https://img.shields.io/npm/v/react-touch-outside.svg)](https://www.npmjs.com/package/react-touch-outside)
[![bundle size](https://img.shields.io/bundlephobia/minzip/react-touch-outside)](https://bundlephobia.com/package/react-touch-outside)
[![Live Demo](https://img.shields.io/badge/demo-live-059669)](https://ytahirkose.github.io/react-touch-outside/)
[![CI](https://github.com/ytahirkose/react-touch-outside/actions/workflows/ci.yml/badge.svg)](https://github.com/ytahirkose/react-touch-outside/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-3178c6)](https://www.typescriptlang.org/)

Zero-dependency React hook and component for outside clicks, touches, focus leaving, `Escape`, and external `<iframe>` focus — with nested `LayerStack` coordination, portal branches, Shadow DOM support, and React Native support.

**[Live Demo →](https://ytahirkose.github.io/react-touch-outside/)** · **[Full Guide →](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)** · **[llms.txt →](https://github.com/ytahirkose/react-touch-outside/blob/main/llms.txt)**

```tsx
import { useTouchOutside } from 'react-touch-outside';

const { ref } = useTouchOutside(() => setOpen(false), { enabled: open, detectEscapeKey: true });
return open ? <div ref={ref}>Menu</div> : null;
```

## Features

- **Nested layer stack** — `useDismissableLayer` and `createLayerStack()` dismiss Modal -> Dropdown -> Tooltip one layer at a time in render order without starving other listeners
- **Focus, Escape & iframe** — `detectFocusOutside`, IME-safe `Escape`, and hardened `detectIframe` (window `blur` with hidden-tab and descendant guards)
- **Portals & branches** — `branchRefs` (alias `additionalRefs`) and `data-touch-outside-branch` treat portaled submenus and panels as one logical layer
- **Drag-out, scrollbar & mobile tap safety** — Pressing inside and releasing outside never dismisses; RTL-aware scrollbar presses are ignored; touch taps under `10px` are deduplicated against ghost mouse events
- **Shadow DOM & cross-realm** — `event.composedPath()` plus open-shadow-root host walking and duck-typed DOM guards
- **Web + React Native** — `useTouchOutside`, `useDismissableLayer`, `TouchOutside`, plus `<TouchOutsideProvider as={View}>` and `useTouchOutsideNative` ([guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md#react-native-usage))

## Comparison

Checked against each library's published source in December 2026. "No" means not offered by that API.

| Capability | `react-touch-outside` | Radix `DismissableLayer` | Floating UI `useDismiss` | React Aria `useInteractOutside` | `usehooks-ts` `useOnClickOutside` |
| --- | --- | --- | --- | --- | --- |
| Runtime dependencies | 0 | 5 `@radix-ui/*` | 3 | `react-aria` + 2 | 1 (`lodash.debounce`) |
| Standalone hook for any element | Yes | Internal primitive | Needs Floating UI context | Yes | Yes |
| Nested layer stack | Public `createLayerStack` | Internal | `FloatingTree` | No | No |
| `Escape` (IME-safe) | Yes | Yes | Yes | Via `useOverlay` | No |
| Focus-outside | Yes | Yes | `FloatingFocusManager` | No | No |
| Portals / multiple regions | `branchRefs`, attribute | React tree + `Branch` | React tree | No | Ref array |
| Scrollbar presses ignored | Yes (page + containers, RTL) | No | Yes | No | No |
| Detached-target guard | Yes (by press origin) | No | No | Yes | Yes |
| External `<iframe>` focus | `detectIframe` | No | No | No | No |
| Mobile tap / scroll-safe | Yes | `deferPointerDownOutside` | Drag guard | Pointerdown -> click | No |
| Shadow DOM `composedPath` | Yes (open roots) | No | Unknown | Yes (open roots) | No |
| Dismiss `reason` argument | Yes | Separate callbacks | `reason` on `onOpenChange` | No | No |
| React Native | `TouchOutsideProvider` | No | No | No | No |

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

Requires React `>=16.8` and Node `>=18` for SSR.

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

## Links

- [Live Interactive Demo](https://ytahirkose.github.io/react-touch-outside/)
- [Full Documentation & Recipes](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)
- [Changelog](https://github.com/ytahirkose/react-touch-outside/blob/main/CHANGELOG.md)
- [Security Policy](https://github.com/ytahirkose/react-touch-outside/blob/main/SECURITY.md)
- [GitHub Repository](https://github.com/ytahirkose/react-touch-outside)

## License

MIT © [Yaşar Tahir Köse](https://github.com/ytahirkose)
