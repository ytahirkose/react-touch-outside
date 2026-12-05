# react-touch-outside — Full Guide

Complete documentation for `useTouchOutside`, `useDismissableLayer`, `TouchOutside`, `createLayerStack`, `defaultLayerStack`, Shadow DOM support, mobile dedupe, debouncing, and React Native integration.

- **[Live Interactive Demo →](https://ytahirkose.github.io/react-touch-outside/)**
- **[NPM Package →](https://www.npmjs.com/package/react-touch-outside)**

---

## Hook vs Component

### `useTouchOutside(callback, options?)`

Ideal when you want full control over DOM elements and reactive state:

```tsx
import { useRef, useState } from 'react';
import { useTouchOutside } from 'react-touch-outside';

export function Dropdown() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const { ref, isInside, isOutside } = useTouchOutside<HTMLDivElement>(
    () => setOpen(false),
    {
      enabled: open,
      detectEscapeKey: true,
      ignoreRefs: [triggerRef],
      ignoreSelector: '[data-outside-ignore]'
    }
  );

  return (
    <div>
      <button ref={triggerRef} onClick={() => setOpen((v) => !v)}>
        Toggle Menu
      </button>
      {open && (
        <div ref={ref} className="menu">
          <p>Inside: {String(isInside)} | Outside: {String(isOutside)}</p>
        </div>
      )}
    </div>
  );
}
```

### `TouchOutside` Component

Declarative wrapper supporting `as`, `className`, `style`, `wrapperProps`, and imperative `TouchOutsideRef`:

```tsx
import { useRef, useState } from 'react';
import { TouchOutside, type TouchOutsideRef } from 'react-touch-outside';

export function ProfileMenu() {
  const [open, setOpen] = useState(true);
  const wrapperRef = useRef<TouchOutsideRef>(null);

  return (
    <TouchOutside
      ref={wrapperRef}
      as="section"
      enabled={open}
      detectEscapeKey
      onOutside={() => setOpen(false)}
      onInside={() => console.log('Clicked inside menu')}
      className="dropdown-wrapper"
    >
      <div>Profile Actions</div>
    </TouchOutside>
  );
}
```

---

## Full API & Options (`TouchOutsideOptions`)

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | Enable/disable event & keyboard listeners |
| `eventType` | `TouchOutsideEventType \| TouchOutsideEventType[]` | `'click'` (web) / `'touchstart'` (RN) | `'pointerdown' \| 'mousedown' \| 'mouseup' \| 'click' \| 'touchstart' \| 'touchend'` |
| `capture` | `boolean` | `false` | Listen during the DOM capture phase |
| `stopPropagation` | `boolean` | `false` | Call `event.stopPropagation()` on outside hits |
| `onOutside` | `(event: Event) => void` | — | Extra outside callback (alongside hook `callback`) |
| `onInside` | `(event: Event) => void` | — | Callback fired when interaction lands inside |
| `debounceMs` | `number` | `0` | Debounce outside callbacks in `ms` (auto-cancelled on unmount) |
| `ignoreRefs` | `Array<RefObject<HTMLElement \| null>>` | — | External trigger/portal refs excluded from outside detection |
| `ignoreSelector` | `string` | — | CSS selector (e.g. `'[data-outside-ignore]'`) excluded safely |
| `detectEscapeKey` | `boolean` | `false` | Trigger outside callback when pressing `Escape` |
| `enableEscape` | `boolean` | — | Ergonomic alias for `detectEscapeKey` (overrides when provided) |
| `stack` | `boolean \| LayerStack` | `false` | Coordinate dismissal across nested overlays (`true` uses `defaultLayerStack`) |

---

## Nested Layer Stack & `useDismissableLayer`

For nested overlays such as **Modal -> Dropdown -> Tooltip**, pass `stack: true` (or a custom `createLayerStack()`) or use the `useDismissableLayer` convenience hook (which defaults `stack: true` and `enableEscape: true`):

```tsx
import { useRef, useState } from 'react';
import { useDismissableLayer } from 'react-touch-outside';

export function ModalWithDropdown() {
  const [modalOpen, setModalOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  const modalRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const modalLayer = useDismissableLayer(modalRef, () => setModalOpen(false), {
    enabled: modalOpen
  });
  const menuLayer = useDismissableLayer(menuRef, () => setMenuOpen(false), {
    enabled: menuOpen
  });

  return (
    modalOpen && (
      <div ref={modalRef}>
        <span>Modal Depth: {modalLayer.depth} (top: {String(modalLayer.isTopLayer)})</span>
        <button onClick={() => setMenuOpen(true)}>Open Menu</button>
        {menuOpen && (
          <div ref={menuRef}>
            Dropdown Depth: {menuLayer.depth} (top: {String(menuLayer.isTopLayer)})
          </div>
        )}
      </div>
    )
  );
}
```

### `LayerStack` API (`createLayerStack()` / `defaultLayerStack`)

- `push(id: symbol | string): number` — Pushes or promotes `id` and returns 1-based depth.
- `remove(id: symbol | string): void` — Removes `id` and shifts remaining depths cleanly.
- `isTop(id: symbol | string): boolean` — Returns `true` only if `id` is currently topmost.
- `getDepth(id: symbol | string): number` — Returns 1-based depth (`0` if not stacked).
- `size(): number` — Current active layer count.
- `subscribe?(listener: () => void): () => void` — Subscribe to stack push/remove changes.

---

## Mobile Deduplication & Performance

- **Mobile `touchstart` + `click` Deduplication:** When `'click'` is active on web, `useTouchOutside` listens passively to `'touchstart'` and ignores any synthetic `'click'` arriving within `500ms`, preventing double-firing on iOS/Android browsers.
- **Zero Listener Churn:** Inline `callback`, `onOutside`, `onInside`, and `ignoreRefs` are stored in refs so `window` listeners are never torn down and re-attached across re-renders.
- **Debouncing:** Passing `debounceMs` debounces outside events and automatically calls `.cancel()` on unmount or when `enabled` changes.

---

## Shadow DOM & Portals

`containsElement` and `isTargetIgnored` inspect `event.composedPath()` before falling back to `element.contains(target)`. Clicks inside open Shadow Roots nested within the monitored element (or inside ignored selectors across Shadow boundaries) are accurately recognized.

For floating portals (tooltips, datepickers, snackbars) mounted under `document.body`, pass their ref via `ignoreRefs` or tag them with `ignoreSelector="[data-outside-ignore]"`.

---

## React Native Usage

Use `useTouchOutsideNative` or `TouchOutsideNative`:

```tsx
import { View, Text } from 'react-native';
import { useTouchOutsideNative, TouchOutsideNative } from 'react-touch-outside';

export function MobilePopover({ onClose }: { onClose: () => void }) {
  const { ref, isOutside } = useTouchOutsideNative(() => onClose(), {
    eventType: 'touchstart'
  });

  return (
    <View ref={ref}>
      <Text>Tap outside to close ({String(isOutside)})</Text>
    </View>
  );
}
```

---

## SSR & Bundle Size

- **SSR Safe:** Guards `window`, `document`, and `navigator` cleanly (`renderToString` works without side effects).
- **RSC Compatible:** Built bundles carry the `"use client";` directive.
- **Bundle Size:** ~1.68 KB gzipped ESM (`3.85 KB` minified) / ~1.77 KB gzipped CJS (`4.07 KB` minified), 0 dependencies.
