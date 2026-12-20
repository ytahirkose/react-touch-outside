# react-touch-outside

[![npm version](https://badge.fury.io/js/react-touch-outside.svg)](https://badge.fury.io/js/react-touch-outside)
[![Live Demo](https://img.shields.io/badge/demo-live-059669)](https://ytahirkose.github.io/react-touch-outside/)
[![CI](https://github.com/ytahirkose/react-touch-outside/workflows/CI/badge.svg)](https://github.com/ytahirkose/react-touch-outside/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-3178c6)](https://www.typescriptlang.org/)

Lightweight, zero-dependency React hook & component for detecting clicks, touches, focus leaving, `Escape`, and external `<iframe>` focus outside elements — with nested `LayerStack` coordination (`useDismissableLayer`), multi-ref & `[data-touch-outside-branch]` portal support, dismiss `reason` metadata, drag-out protection, Shadow DOM support, mobile tap deduplication, and React Native support.

**[Live Demo →](https://ytahirkose.github.io/react-touch-outside/)** · **[Full Guide →](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)** · **[llms.txt →](https://github.com/ytahirkose/react-touch-outside/blob/main/llms.txt)**

## Features

- **Nested layer stack** — `useDismissableLayer` + `createLayerStack()` peel off Modal → Dropdown → Tooltip one layer at a time without starving unrelated window listeners
- **Focus-outside detection** — `detectFocusOutside` catches keyboard/programmatic focus moving out via `focusin` across Shadow DOM and nested stacks
- **Multi-ref & portal branches** — `branchRefs` (alias `additionalRefs`) and `data-touch-outside-branch` (`BRANCH_ATTRIBUTE`) treat portaled submenus, popovers, and multi-region panels as one logical layer
- **Dismiss reason metadata** — Callbacks receive `(event, reason)` with `TouchOutsideReason` (`'pointer' | 'escape' | 'focus' | 'iframe' | 'native'`), 100% compatible with 0- and 1-arg handlers
- **Drag-out & IME safety** — Pressing inside (or in a branch/ignored element) and releasing outside never dismisses `'click'`/`'mouseup'`; `Escape` ignores IME composition (`isComposing` / `keyCode === 229`)
- **Mobile taps** — In `click` mode touches are evaluated as taps (`touchstart` → `touchend`, < 10px movement), so scrolling never dismisses, and the ghost `click` is suppressed
- **Shadow DOM, cross-realm & iframes** — Uses `event.composedPath()` + ShadowRoot host walking, duck-typed DOM guards, and hardened `detectIframe` (ignores capture-phase descendant blurs & hidden tabs)
- **Zero listener churn** — Inline callbacks, selectors, predicates, and ref arrays never re-bind `window` listeners (synced post-commit for React 19 Concurrent Mode safety)
- **Hook + Component + React Native** — `useTouchOutside`, `useDismissableLayer`, `TouchOutside`; on React Native wrap the app in `<TouchOutsideProvider as={View}>` and use `TouchOutsideNative as={View}` / `useTouchOutsideNative` ([guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md#react-native-usage))

## Comparison

| Capability | `react-touch-outside` | Radix `DismissableLayer` | `usehooks-ts` `useOnClickOutside` |
| --- | --- | --- | --- |
| Zero runtime dependencies | ✅ | ❌ (multiple `@radix-ui/*` deps) | ✅ (package ships full hook bundle) |
| Nested LIFO `LayerStack` | ✅ (public `createLayerStack`) | ✅ (internal stack) | ❌ |
| Focus-outside detection | ✅ (`detectFocusOutside`) | ✅ | ❌ |
| Portal / multi-ref branches | ✅ (`branchRefs` + `data-touch-outside-branch`) | ✅ (`DismissableLayerBranch`) | Multi-ref only |
| Dismiss `reason` metadata | ✅ (`'pointer' \| 'escape' \| 'focus' \| 'iframe' \| 'native'`) | Separate callbacks | ❌ |
| `Escape` + IME guard | ✅ | ✅ | ❌ |
| External `<iframe>` blur detection | ✅ (`detectIframe`) | ❌ | ❌ |
| Shadow DOM `composedPath` + host walk | ✅ | Partial | ❌ |
| Mobile tap scroll/ghost-click dedupe | ✅ | Partial | ❌ |
| React Native support | ✅ (`TouchOutsideProvider`) | ❌ | ❌ |
| `"use client";` + AI docs (`llms.txt`) | ✅ | Partial | ❌ |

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
| `useTouchOutside(cb, opts?)` | Hook | — | Returns `{ ref, isInside, isOutside }`; `cb(event, reason)` |
| `useDismissableLayer(ref, cb, opts?)` | Hook | `stack: true, enableEscape: true` | Returns `{ isTopLayer, depth }`; `cb(event, reason)` |
| `TouchOutside` / `TouchOutsideNative` | Component | `as="div"` / `as` required on RN | Declarative wrapper (`onOutside(event, reason)`, `stack`, `ref`) |
| `TouchOutsideProvider` | Component | — | Required root for React Native (`as={View}`) |
| `useTouchOutsideNative(cb, opts?)` | Hook | `eventType: 'touchstart'` | Returns `{ ref, touchProps, isInside, isOutside }`; `cb(event, reason)` |
| `createLayerStack` / `defaultLayerStack` | `() => LayerStack` | — | LIFO overlay stack manager |
| `BRANCH_ATTRIBUTE` | `'data-touch-outside-branch'` | — | Attribute marking portaled elements as part of the layer (`"false"` opts out) |
| `TouchOutsideReason` | Union type | — | `'pointer' \| 'escape' \| 'focus' \| 'iframe' \| 'native'` |
| `enabled` | `boolean` | `true` | Enable or pause outside detection |
| `stack` | `boolean \| LayerStack` | `false` | Coordinate dismissal across nested overlays |
| `eventType` | `EventType \| EventType[]` | `'click'` | `'pointerdown' \| 'mousedown' \| 'mouseup' \| 'click' \| 'touchstart' \| 'touchend'` |
| `branchRefs` / `additionalRefs` | `ReadonlyArray<RefObject<Element \| null>>` | — | External/portaled refs treated as part of the same logical layer |
| `ignoreRefs` / `ignoreSelector` | Refs / `string` | — | External targets excluded from outside hits |
| `ignoreEvents` | `(event: Event) => boolean` | — | Predicate to ignore specific events cleanly |
| `detectFocusOutside` | `boolean` | `false` | Dismiss when focus moves outside element & branches via `focusin` |
| `detectIframe` | `boolean` | `false` | Detect focus/clicks into external `<iframe>` elements via window `blur` |
| `detectEscapeKey` / `enableEscape` | `boolean` | `false` | Trigger outside callback on `Escape` (IME-composition safe) |
| `debounceMs` | `number` | `0` | Debounce delay (`ms`, cancelled on unmount) |
| `capture` / `stopPropagation` | `boolean` | `false` | Capture phase & propagation control (stacked layers never stop propagation implicitly) |

Requires React `>=16.8`.

See the **[Full Guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)** for `LayerStack` recipes, `TouchOutside` props, React Native usage, Shadow DOM behavior, and debouncing.

## AI & Agent Discoverability

Machine-readable documentation and coding-agent guidelines ship inside the npm package:

- [`llms.txt`](https://github.com/ytahirkose/react-touch-outside/blob/main/llms.txt) — concise API summary & recipes (also exported as `react-touch-outside/llms.txt`)
- [`AGENTS.md`](https://github.com/ytahirkose/react-touch-outside/blob/main/AGENTS.md) — repository conventions, commands, architecture, and invariants
- [`skills/react-touch-outside/SKILL.md`](https://github.com/ytahirkose/react-touch-outside/blob/main/skills/react-touch-outside/SKILL.md) — practical agent skill guide with copy-ready patterns
- [`SECURITY.md`](https://github.com/ytahirkose/react-touch-outside/blob/main/SECURITY.md) — supported versions, reporting policy, and security model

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
