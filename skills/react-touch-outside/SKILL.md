---
name: react-touch-outside
description: Use when a React or React Native app needs to close a dropdown, popover, menu or modal on an outside click, tap, focus change or Escape, or when code imports react-touch-outside. Shows which hook to pick, working examples and common mistakes.
---

# react-touch-outside

Written for version 1.8.7.

## When to Choose Which Export

| Need | Use |
| --- | --- |
| Single dropdown, popover, or menu | `useTouchOutside<T>(cb, options)` |
| Stacked modals / dropdowns / tooltips (auto `stack: true`, `enableEscape: true`) | `useDismissableLayer(ref, onDismiss, options)` |
| Declarative wrapper element | `<TouchOutside onOutside={...} ...>` |
| React Native root | `<TouchOutsideProvider as={View} style={{ flex: 1 }}>` |
| React Native layer (hook / component) | `useTouchOutsideNative` (spread `touchProps`) / `<TouchOutsideNative as={View}>` |
| Isolated overlay stack | `createLayerStack()` passed as `stack` |

## Recipes

### 1. Dropdown with Trigger Ref + Portaled Submenu (Branch) + Dismiss Reason
```tsx
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BRANCH_ATTRIBUTE,
  useTouchOutside,
  type TouchOutsideReason
} from 'react-touch-outside';

export function Dropdown() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const submenuRef = useRef<HTMLDivElement | null>(null);

  const close = (_event: Event, reason: TouchOutsideReason) => {
    if (reason === 'focus' || reason === 'escape' || reason === 'pointer' || reason === 'iframe') {
      setOpen(false);
    }
  };

  const { ref } = useTouchOutside<HTMLDivElement>(close, {
    enabled: open,
    detectEscapeKey: true,
    detectFocusOutside: true,
    detectIframe: true,
    ignoreRefs: [triggerRef],
    branchRefs: [submenuRef], // alias: additionalRefs
    ignoreSelector: '[data-outside-ignore]'
  });

  return (
    <>
      <button ref={triggerRef} onClick={() => setOpen((v) => !v)}>Menu</button>
      {open && (
        <div ref={ref} role="menu">
          Main menu
          {createPortal(
            <div ref={submenuRef} role="menu">Portaled submenu</div>,
            document.body
          )}
          {createPortal(
            <div {...{ [BRANCH_ATTRIBUTE]: '' }}>Attribute-marked branch</div>,
            document.body
          )}
        </div>
      )}
    </>
  );
}
```

### 2. Nested Dismissable Layers (Peel Top Layer Only)
```tsx
import { useRef } from 'react';
import { useDismissableLayer, createLayerStack } from 'react-touch-outside';

const dialogStack = createLayerStack(); // optional; omit to use defaultLayerStack

function Layer({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const { isTopLayer, depth } = useDismissableLayer(ref, () => onClose(), {
    stack: dialogStack,
    detectFocusOutside: true
  });
  return <div ref={ref} data-depth={depth} data-top={isTopLayer}>Overlay</div>;
}
```

### 3. React Native
```tsx
import { View, Text } from 'react-native';
import { TouchOutsideProvider, useTouchOutsideNative } from 'react-touch-outside';

export function App() {
  return (
    <TouchOutsideProvider as={View} style={{ flex: 1 }}>
      <Popover onClose={() => {}} />
    </TouchOutsideProvider>
  );
}

function Popover({ onClose }: { onClose: () => void }) {
  const { ref, touchProps } = useTouchOutsideNative((_event, reason) => {
    // reason === 'native' on React Native, or web reasons on react-native-web
    onClose();
  }, { eventType: 'touchend' });
  return <View ref={ref} {...touchProps}><Text>Tap outside</Text></View>;
}
```

## Common mistakes

- **Do not omit `touchProps` on React Native.** `ref` alone cannot intercept RN touches; always wrap the app root in `<TouchOutsideProvider as={View}>` and spread `{...touchProps}` (or use `<TouchOutsideNative as={View}>`).
- **On React Native, `ignoreRefs` has no effect.** For a button that toggles the layer, spread the same `touchProps` on the button.
- **Use `data-touch-outside-branch="false"` to opt a subtree out** of an enclosing branch marker.
- **Avoid redundant `stopPropagation: true` for stacked layers.** `LayerStack` already tracks handled events per stack without starving unrelated `window`/`document` listeners.
- **No memoization needed for inline callbacks or ref arrays.** `callback`, `onOutside`, `onInside`, `ignoreRefs`, `branchRefs`, `additionalRefs`, `ignoreSelector`, and `ignoreEvents` are synced via post-commit refs with zero listener churn.
- **Next.js App Router / RSC:** Bundles ship `"use client";` at byte 0; import directly inside client components.
- **Scrollbars never dismiss** (`excludeScrollbar` defaults to `true`); pass `excludeScrollbar: false` to restore the old behaviour.
- **`['mousedown', 'touchstart']` is safe on mobile** (≥1.7.0): synthetic mouse events after a touch are deduplicated. Prefer the default `'click'` mode anyway (scroll-safe taps).
- **Prefer `enabled: open` for stacked overlays.** Since 1.7.0 an enabled layer whose element is unmounted no longer blocks its parent, but disabling closed layers keeps `depth` accurate.
- **Let inner widgets keep `Escape`:** `ignoreEvents: (e) => e.type === 'keydown' && e.defaultPrevented` (a plain `e.defaultPrevented` check also ignores outside clicks on router links). Not reliable with `capture: true` or on React 16 (listener order); check `e.key` / own state there.
- **Create stacks once:** `createLayerStack()` at module scope or in `useState(() => createLayerStack())`, never inline in render. Separate stacks are independent.
- **SVG layers:** `useTouchOutside<SVGSVGElement>(close)` works (any `Element`).
- **`as={Component}` must forward its ref** to a DOM element, otherwise `TouchOutside` cannot detect anything (dev warning).
- **Dismiss reason checking:** `'pointer' | 'escape' | 'focus' | 'iframe' | 'native'` is passed as the 2nd argument to `callback`, `onOutside`, and `onDismiss` (0- and 1-arg handlers remain fully compatible).
