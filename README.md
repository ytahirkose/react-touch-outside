# react-touch-outside

Zero-dependency React hook and component for detecting outside clicks, touches, focus changes, `Escape`, and external `<iframe>` focus on web and React Native (React `>=16.8`, Node `>=18` for SSR).

[![npm](https://img.shields.io/npm/v/react-touch-outside.svg)](https://www.npmjs.com/package/react-touch-outside)
[![CI](https://github.com/ytahirkose/react-touch-outside/actions/workflows/ci.yml/badge.svg)](https://github.com/ytahirkose/react-touch-outside/actions/workflows/ci.yml)
[![Demo](https://img.shields.io/badge/demo-live-059669)](https://ytahirkose.github.io/react-touch-outside/)
[![License](https://img.shields.io/badge/license-MIT-yellow.svg)](https://github.com/ytahirkose/react-touch-outside/blob/main/LICENSE)

[Demo](https://ytahirkose.github.io/react-touch-outside/) · [Guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md) · [Changelog](https://github.com/ytahirkose/react-touch-outside/blob/main/CHANGELOG.md) · [llms.txt](https://github.com/ytahirkose/react-touch-outside/blob/main/llms.txt)

## Install

```bash
npm install react-touch-outside
```

## Quick Start

```tsx
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDismissableLayer, useTouchOutside, type TouchOutsideReason } from 'react-touch-outside';

export function Dropdown({ open, onClose }: { open: boolean; onClose: (reason: TouchOutsideReason) => void }) {
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const { ref } = useTouchOutside<HTMLDivElement>((_event, reason) => onClose(reason), {
    enabled: open,
    detectEscapeKey: true,
    detectFocusOutside: true,
    branchRefs: [submenuRef],
  });

  return open ? (
    <>
      <div ref={ref}>Menu</div>
      {createPortal(<div ref={submenuRef}>Portaled submenu</div>, document.body)}
    </>
  ) : null;
}

export function StackedModal({ onClose }: { onClose: (reason: TouchOutsideReason) => void }) {
  const modalRef = useRef<HTMLDivElement>(null);
  const { isTopLayer, depth } = useDismissableLayer(modalRef, (_event, reason) => onClose(reason));
  return <div ref={modalRef}>Depth {depth} (top: {String(isTopLayer)})</div>;
}
```

Handles drag-out cancellation, RTL-aware scrollbar ignores, IME-safe `Escape`, open Shadow DOM `composedPath()`, detached-target presses, and mobile tap deduplication without re-binding listeners on every render.

## Core API

| Export / Option | Purpose |
| --- | --- |
| `useTouchOutside(cb, opts?)` | Returns `{ ref, isInside, isOutside }`; callback receives `(event, reason)` |
| `useDismissableLayer(ref, cb, opts?)` | Stacked dismissal (`stack: true, enableEscape: true`); returns `{ isTopLayer, depth }` |
| `TouchOutside` / `TouchOutsideNative` | Declarative wrapper components (`as="div"` on web; `as={View}` on RN) |
| `TouchOutsideProvider` / `useTouchOutsideNative` | React Native root provider and hook |
| `createLayerStack` / `defaultLayerStack` | Isolated or shared LIFO layer stacks |
| `branchRefs` / `BRANCH_ATTRIBUTE` | Treat portaled submenus and extra regions as the same layer |
| `ignoreRefs` / `ignoreSelector` / `ignoreEvents` | Exclude specific targets or events |
| `detectFocusOutside` / `detectIframe` / `detectEscapeKey` | Optional focus, external iframe blur, and Escape triggers |

## When to use

Pick Radix `DismissableLayer`, Floating UI `useDismiss`, or React Aria if you already use those libraries for focus management and positioning. Pick `react-touch-outside` when you only want standalone dismissal logic with zero dependencies across both web and React Native. Migration examples are in the [Guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md).

## Docs

- [Full Guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md) · [Changelog](https://github.com/ytahirkose/react-touch-outside/blob/main/CHANGELOG.md) · [SECURITY.md](https://github.com/ytahirkose/react-touch-outside/blob/main/SECURITY.md)
- [AGENTS.md](https://github.com/ytahirkose/react-touch-outside/blob/main/AGENTS.md) · [llms.txt](https://github.com/ytahirkose/react-touch-outside/blob/main/llms.txt) · [llms-full.txt](https://github.com/ytahirkose/react-touch-outside/blob/main/llms-full.txt)

MIT © [Yaşar Tahir Köse](https://github.com/ytahirkose)
