# react-touch-outside

[![npm version](https://badge.fury.io/js/react-touch-outside.svg)](https://badge.fury.io/js/react-touch-outside)
[![Live Demo](https://img.shields.io/badge/demo-live-059669)](https://ytahirkose.github.io/react-touch-outside/)
[![CI](https://github.com/ytahirkose/react-touch-outside/workflows/CI/badge.svg)](https://github.com/ytahirkose/react-touch-outside/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-3178c6)](https://www.typescriptlang.org/)

Lightweight, zero-dependency React hook & component for detecting clicks and touches outside elements — with nested `LayerStack` coordination (`useDismissableLayer`), mobile deduplication, Shadow DOM support, `ignoreRefs`/`ignoreSelector`, and `Escape` handling.

**[Live Demo →](https://ytahirkose.github.io/react-touch-outside/)** · **[Full Guide →](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)**

## Features

- **Nested layer stack** — `useDismissableLayer` + `createLayerStack()` peel off Modal → Dropdown → Tooltip one layer at a time
- **Mobile taps** — In `click` mode touches are evaluated as taps (`touchstart` → `touchend`, < 10px movement), so scrolling never dismisses, and the ghost `click` is suppressed so handlers fire once
- **Shadow DOM & Portals** — Uses `event.composedPath()`, `ignoreRefs`, and `ignoreSelector`
- **Zero listener churn** — Inline callbacks never re-bind `window` listeners
- **Hook + Component + React Native** — `useTouchOutside`, `useDismissableLayer`, `TouchOutside`; on React Native wrap the app in `<TouchOutsideProvider as={View}>` and use `TouchOutsideNative as={View}` / `useTouchOutsideNative` ([guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md#react-native-usage))

## Install

```bash
npm install react-touch-outside
```

## Quick Start

```tsx
import { useRef } from 'react';
import { useTouchOutside, useDismissableLayer } from 'react-touch-outside';

export function Dropdown({ onClose }: { onClose: () => void }) {
  const { ref } = useTouchOutside<HTMLDivElement>(() => onClose(), {
    detectEscapeKey: true,
    ignoreSelector: '[data-outside-ignore]'
  });
  return <div ref={ref}>Click outside or press Escape to close</div>;
}

export function StackedModal({ onClose }: { onClose: () => void }) {
  const modalRef = useRef<HTMLDivElement>(null);
  const { isTopLayer, depth } = useDismissableLayer(modalRef, onClose);
  return <div ref={modalRef}>Layer depth {depth} (top: {String(isTopLayer)})</div>;
}
```

## API Overview

| Export / Option | Type | Default | Description |
| --- | --- | --- | --- |
| `useTouchOutside(cb, opts?)` | Hook | — | Returns `{ ref, isInside, isOutside }` |
| `useDismissableLayer(ref, cb, opts?)` | Hook | `stack: true, enableEscape: true` | Returns `{ isTopLayer, depth }` |
| `TouchOutside` / `TouchOutsideNative` | Component | `as="div"` / `as` required on RN | Declarative wrapper (`onOutside`, `stack`, `ref`) |
| `TouchOutsideProvider` | Component | — | Required root for React Native (`as={View}`) |
| `useTouchOutsideNative(cb, opts?)` | Hook | `eventType: 'touchstart'` | Returns `{ ref, touchProps, isInside, isOutside }` |
| `createLayerStack` / `defaultLayerStack` | `() => LayerStack` | — | LIFO overlay stack manager |
| `enabled` | `boolean` | `true` | Enable or pause outside detection |
| `stack` | `boolean \| LayerStack` | `false` | Coordinate dismissal across nested overlays |
| `eventType` | `EventType \| EventType[]` | `'click'` | `'pointerdown' \| 'mousedown' \| 'mouseup' \| 'click' \| 'touchstart' \| 'touchend'` |
| `ignoreRefs` / `ignoreSelector` | Refs / `string` | — | External targets excluded from outside hits |
| `ignoreEvents` | `(event: Event) => boolean` | — | Predicate to ignore specific events cleanly |
| `detectIframe` | `boolean` | `false` | Detect focus/clicks into external `<iframe>` elements via window `blur` |
| `detectEscapeKey` / `enableEscape` | `boolean` | `false` | Trigger outside callback on `Escape` |
| `debounceMs` | `number` | `0` | Debounce delay (`ms`, cancelled on unmount) |
| `capture` / `stopPropagation` | `boolean` | `false` | Capture phase & propagation control (stacked layers no longer stop propagation implicitly) |

Requires React `>=16.8`.

See the **[Full Guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)** for `LayerStack` recipes, `TouchOutside` props, React Native usage, Shadow DOM behavior, and debouncing.

## Links

- [Live Interactive Demo](https://ytahirkose.github.io/react-touch-outside/)
- [Full Documentation & Recipes](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)
- [Changelog](https://github.com/ytahirkose/react-touch-outside/blob/main/CHANGELOG.md)
- [GitHub Repository](https://github.com/ytahirkose/react-touch-outside)

## License

MIT © [Yaşar Tahir Köse](https://github.com/ytahirkose)
