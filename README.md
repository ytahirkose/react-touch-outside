# react-touch-outside

[![npm version](https://badge.fury.io/js/react-touch-outside.svg)](https://badge.fury.io/js/react-touch-outside)
[![Live Demo](https://img.shields.io/badge/demo-live-059669)](https://ytahirkose.github.io/react-touch-outside/)
[![CI](https://github.com/ytahirkose/react-touch-outside/workflows/CI/badge.svg)](https://github.com/ytahirkose/react-touch-outside/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-3178c6)](https://www.typescriptlang.org/)

Lightweight (~1.7 KB gzipped), zero-dependency React hook & component for detecting clicks and touches outside elements — with mobile deduplication, Shadow DOM support, `ignoreRefs`/`ignoreSelector`, and `Escape` key handling.

**[Live Demo →](https://ytahirkose.github.io/react-touch-outside/)** · **[Full Guide →](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)**

## Features

- **Mobile dedupe** — Suppresses synthetic `click` after `touchstart` so handlers fire once
- **Shadow DOM & Portals** — Uses `event.composedPath()`, `ignoreRefs`, and `ignoreSelector`
- **Zero listener churn** — Inline callbacks never re-bind `window` listeners
- **Hook + Component + React Native** — `useTouchOutside`, `TouchOutside`, and `*Native` variants
- **SSR & React 16.8–19 ready** — TypeScript types included, `"use client"` directive

## Install

```bash
npm install react-touch-outside
```

## Quick Start

```tsx
import { useTouchOutside } from 'react-touch-outside';

export function Dropdown({ onClose }: { onClose: () => void }) {
  const { ref } = useTouchOutside<HTMLDivElement>(() => onClose(), {
    detectEscapeKey: true,
    ignoreSelector: '[data-outside-ignore]'
  });
  return <div ref={ref}>Click outside or press Escape to close</div>;
}
```

## API Overview

| Export / Option | Type | Default | Description |
| --- | --- | --- | --- |
| `useTouchOutside(cb, opts?)` | Hook | — | Returns `{ ref, isInside, isOutside }` |
| `TouchOutside` | Component | `as="div"` | Declarative wrapper (`onOutside`, `onInside`, `ref`) |
| `useTouchOutsideNative` | RN Hook | `'touchstart'` | React Native outside touch hook |
| `TouchOutsideNative` | RN Component | `as={View}` | React Native declarative wrapper |
| `enabled` | `boolean` | `true` | Enable or pause outside detection |
| `eventType` | `EventType \| EventType[]` | `'click'` | `'pointerdown' \| 'mousedown' \| 'mouseup' \| 'click' \| 'touchstart' \| 'touchend'` |
| `onOutside` / `onInside` | `(event: Event) => void` | — | Optional outside & inside callbacks |
| `ignoreRefs` | `RefObject<HTMLElement \| null>[]` | — | Refs treated as inside (e.g. trigger buttons) |
| `ignoreSelector` | `string` | — | CSS selector excluded from outside hits |
| `detectEscapeKey` | `boolean` | `false` | Trigger outside callback on `Escape` |
| `debounceMs` | `number` | `0` | Debounce delay (`ms`, cancelled on unmount) |
| `capture` / `stopPropagation` | `boolean` | `false` | Capture-phase listening & propagation control |

> Or wrap declaratively: `<TouchOutside onOutside={onClose} detectEscapeKey>{children}</TouchOutside>`

See the **[Full Guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)** for `TouchOutside` component examples, React Native usage, Shadow DOM behavior, and debouncing recipes.

## Links

- [Live Interactive Demo](https://ytahirkose.github.io/react-touch-outside/)
- [Full Documentation & Recipes](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md)
- [Changelog](https://github.com/ytahirkose/react-touch-outside/blob/main/CHANGELOG.md)
- [GitHub Repository](https://github.com/ytahirkose/react-touch-outside)

## License

MIT © [Yaşar Tahir Köse](https://github.com/ytahirkose)
