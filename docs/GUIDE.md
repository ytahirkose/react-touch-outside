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
| `enabled` | `boolean` | `true` | Enable/disable all listeners (use `enabled: open` for overlays) |
| `eventType` | `TouchOutsideEventType \| TouchOutsideEventType[]` | `'click'` (web) / `'touchstart'` (`*Native`) | `'pointerdown' \| 'mousedown' \| 'mouseup' \| 'click' \| 'touchstart' \| 'touchend'` |
| `capture` | `boolean` | `false` | Listen during the DOM capture phase |
| `stopPropagation` | `boolean` | `false` | Call `event.stopPropagation()` on outside hits |
| `onOutside` | `(event: Event, reason: TouchOutsideReason) => void` | — | Extra outside callback (alongside the hook `callback`) |
| `onInside` | `(event: Event) => void` | — | Callback fired when an interaction lands inside |
| `debounceMs` | `number` | `0` | Debounce outside callbacks in `ms` (auto-cancelled on unmount) |
| `ignoreRefs` | `ReadonlyArray<RefObject<Element \| null>>` | — | External trigger/portal refs excluded from outside detection (SVG refs OK) |
| `branchRefs` / `additionalRefs` | `ReadonlyArray<RefObject<Element \| null>>` | — | Portaled regions treated as part of the same layer |
| `ignoreSelector` | `string` | — | CSS selector (e.g. `'[data-outside-ignore]'`); invalid selectors are ignored with a dev warning |
| `ignoreEvents` | `(event: Event) => boolean` | — | Predicate to skip specific events |
| `excludeScrollbar` | `boolean` | `true` | Ignore presses on the page scrollbar or a scroll container's scrollbar (RTL-aware) |
| `detectFocusOutside` | `boolean` | `false` | Dismiss when focus moves outside the element and its branches (`focusin`) |
| `detectIframe` | `boolean` | `false` | Detect focus moving into external `<iframe>`s (checked one tick after window `blur`) |
| `detectEscapeKey` | `boolean` | `false` | Trigger the outside callback when pressing `Escape` (IME-safe) |
| `enableEscape` | `boolean` | — | Alias for `detectEscapeKey` (overrides when provided) |
| `stack` | `boolean \| LayerStack` | `false` | Coordinate dismissal across nested overlays (`true` uses `defaultLayerStack`) |

--- | --- | --- | --- |
| `enabled` | `boolean` | `true` | Enable/disable event & keyboard listeners |
| `eventType` | `TouchOutsideEventType \| TouchOutsideEventType[]` | `'click'` (web) / `'touchstart'` (`*Native`) | `'pointerdown' \| 'mousedown' \| 'mouseup' \| 'click' \| 'touchstart' \| 'touchend'` |
| `capture` | `boolean` | `false` | Listen during the DOM capture phase |
| `stopPropagation` | `boolean` | `false` | Call `event.stopPropagation()` on outside hits |
| `onOutside` | `(event: Event) => void` | — | Extra outside callback (alongside hook `callback`) |
| `onInside` | `(event: Event) => void` | — | Callback fired when interaction lands inside |
| `debounceMs` | `number` | `0` | Debounce outside callbacks in `ms` (auto-cancelled on unmount) |
| `ignoreRefs` | `Array<RefObject<HTMLElement \| null>>` | — | External trigger/portal refs excluded from outside detection |
| `ignoreSelector` | `string` | — | CSS selector (e.g. `'[data-outside-ignore]'`) excluded safely (web only) |
| `ignoreEvents` | `(event: Event) => boolean` | — | Predicate to skip specific events |
| `detectIframe` | `boolean` | `false` | Detect focus moving into external `<iframe>`s (checked one tick after window `blur`) |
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

> **Dormant layers:** a stacked hook that is enabled but whose element is not mounted (for
> example an always-enabled hook whose popover is closed) is skipped when deciding the top layer,
> so it never blocks its parent (since 1.7.0). Passing `enabled: open` is still recommended.

### `LayerStack` API (`createLayerStack()` / `defaultLayerStack`)

- `push(id: symbol | string): number` — Pushes or promotes `id` and returns 1-based depth.
- `remove(id: symbol | string): void` — Removes `id` and shifts remaining depths cleanly.
- `isTop(id: symbol | string): boolean` — Returns `true` only if `id` is currently topmost.
- `getDepth(id: symbol | string): number` — Returns 1-based depth (`0` if not stacked).
- `size(): number` — Current active layer count.
- `subscribe?(listener: () => void): () => void` — Subscribe to stack push/remove changes.

---

## Mobile Deduplication & Performance

- **Mobile taps in `'click'` mode:** When `'click'` is requested (without explicit `'touchstart'`/`'touchend'`), `useTouchOutside` also tracks touches passively: `touchstart` only records the start point and the interaction is evaluated on `touchend` if the finger moved less than `TAP_MOVE_THRESHOLD_PX` (10px) and the touch was not cancelled or multi-finger. A touch that starts a scroll outside therefore no longer dismisses. The synthetic `'click'` that follows a handled tap within `500ms` is ignored, so handlers fire once (also on iOS, where `click` is not fired on non-interactive elements).
- **Compatibility mouse events:** after a handled touch, the `mousedown` / `mouseup` / `click` that mobile browsers synthesize are swallowed once each (same inside/outside side, within `500ms`), so the classic `eventType: ['mousedown', 'touchstart']` fires once per tap (since 1.7.0). This also applies across a layer stack, so the synthetic event cannot dismiss the next layer.
- **Scrollbars:** presses on a scrollbar never count as outside (`excludeScrollbar`, default `true`). Only relevant for `pointerdown` / `mousedown` / `mouseup` / `click`.
- **Detached targets:** if the event target was removed from the document while the event was dispatched (e.g. a portaled submenu item that unmounts itself), it is skipped instead of being reported as outside.
- **Explicit `'touchstart'`:** Passing `eventType: 'touchstart'` (or `['click', 'touchstart']`) keeps the immediate dismiss-on-touch-start behaviour.
- **Layer stack & other listeners:** With `stack`, only the top layer handles an outside event (tracked per event), but the event is **not** stopped — other `window`/`document` listeners still receive it. Use `stopPropagation: true` if you want to stop it.
- **Zero Listener Churn:** Inline `callback`, `onOutside`, `onInside`, `ignoreRefs`, `ignoreSelector`, and `ignoreEvents` are stored in refs so `window` listeners are never torn down and re-attached across re-renders.
- **Debouncing:** Passing `debounceMs` debounces outside events and automatically calls `.cancel()` on unmount or when `enabled` changes.

---

## Shadow DOM & Portals

`containsElement` and `isTargetIgnored` inspect `event.composedPath()` before falling back to `element.contains(target)`. Clicks inside open Shadow Roots nested within the monitored element (or inside ignored selectors across Shadow boundaries) are accurately recognized.

For floating portals (tooltips, datepickers, snackbars) mounted under `document.body`, pass their ref via `ignoreRefs` or tag them with `ignoreSelector="[data-outside-ignore]"`.

---

## Recipes

### Only dismiss on some reasons

```tsx
useTouchOutside((_event, reason) => {
  if (reason === 'escape' || reason === 'pointer') close();
}, { detectEscapeKey: true, detectFocusOutside: true });
```

### Let a child handle `Escape` first

```tsx
// An inner combobox calls event.preventDefault() on Escape to clear itself instead.
useDismissableLayer(ref, close, { ignoreEvents: (event) => event.defaultPrevented });
```

### Ignore right/middle clicks with `pointerdown`

```tsx
useTouchOutside(close, {
  eventType: 'pointerdown',
  ignoreEvents: (event) => 'button' in event && (event as PointerEvent).button !== 0
});
```

### Keep an AI chat / command palette open while a response streams

```tsx
const { ref } = useTouchOutside(() => setOpen(false), {
  enabled: open && !isStreaming, // don't lose the panel mid-generation
  detectEscapeKey: true,
  ignoreSelector: '[data-toast], [data-outside-ignore]' // toasts and copy buttons outside the panel
});
```

### Floating UI / custom positioning refs

```tsx
const { refs } = useFloating();
useDismissableLayer(refs.floating, close, { enabled: open, ignoreRefs: [refs.domReference] });
```

---

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Closes immediately when the trigger button is clicked | The trigger is outside the layer: add it to `ignoreRefs`, or toggle with `setOpen((v) => !v)` only from the trigger. |
| Portaled submenu click closes the parent menu | Add the portal ref to `branchRefs`, or put `data-touch-outside-branch` on the portal root. |
| Parent overlay ignores outside clicks while a child is open | Both use `stack`; only the top layer dismisses. Close the child first, or give the child `enabled: open`. |
| Fires twice on mobile | Use the default `'click'` mode, or upgrade to ≥1.7.0 for `['mousedown', 'touchstart']`. |
| Nothing happens on React Native | Render `<TouchOutsideProvider as={View}>` at the root and spread `touchProps` (a dev warning is logged). |

---

## React Native Usage

React Native has no `document`/`window` event API, so the DOM listeners used on the web can't
see touches. Outside detection on native works through a root provider:

1. Wrap your app (or screen) **once** in `<TouchOutsideProvider as={View}>`. It renders that
   `View` and observes every touch via `onTouchStartCapture` / `onTouchEndCapture` (it never
   becomes the responder, so children keep working normally).
2. Use `TouchOutsideNative as={View}` or `useTouchOutsideNative` and spread the returned
   `touchProps` on the monitored view. Touches that start inside it are marked as inside;
   every other touch is reported as outside.

```tsx
import { View, Text } from 'react-native';
import {
  TouchOutsideProvider,
  TouchOutsideNative,
  useTouchOutsideNative
} from 'react-touch-outside';

export function App() {
  return (
    <TouchOutsideProvider as={View} style={{ flex: 1 }}>
      <MobilePopover onClose={() => {}} />
    </TouchOutsideProvider>
  );
}

export function MobilePopover({ onClose }: { onClose: () => void }) {
  const { ref, touchProps, isOutside } = useTouchOutsideNative(() => onClose(), {
    eventType: 'touchend' // tap semantics; 'touchstart' (default) dismisses immediately
  });

  return (
    <View ref={ref} {...touchProps}>
      <Text>Tap outside to close ({String(isOutside)})</Text>
    </View>
  );
}

// Component form — `as` is required on native:
<TouchOutsideNative as={View} onOutside={onClose} stack>
  <Text>Menu</Text>
</TouchOutsideNative>;
```

Notes:

- `eventType: 'touchstart'` (default) fires as soon as a finger touches outside;
  `'touchend'` (or `'click'`) fires on tap release only when the touch moved less than
  `tapMoveThreshold` (10pt by default, configurable on the provider).
- Supported on native: `enabled`, `eventType`, `onOutside`, `onInside`, `debounceMs`,
  `ignoreEvents`, `stack` (nested `TouchOutsideNative` layers are ordered parent → child).
  DOM-only options (`ignoreRefs`, `ignoreSelector`, `capture`, `stopPropagation`,
  `detectEscapeKey`, `detectIframe`) have no effect on native.
- Without a provider (or without `as` on `TouchOutsideNative`) nothing is detected and a
  development warning is logged.
- On the web (including react-native-web) `TouchOutsideNative` renders `as` (default `'div'`)
  and `useTouchOutsideNative` behaves like `useTouchOutside` with `eventType: 'touchstart'`
  unless you pass another `eventType`.

---

## SSR & Bundle Size

- **SSR Safe:** Guards `window`, `document`, and `navigator` cleanly (`renderToString` works without side effects).
- **RSC Compatible:** Built bundles carry the `"use client";` directive.
- **Bundle Size:** ~6.5 KB gzipped ESM (~18.6 KB minified, whole package incl. React Native provider) — tree-shakeable (`sideEffects: false`), 0 dependencies.
- **React:** `>=16.8` (hooks). The build uses `React.createElement` only (no `react/jsx-runtime`), and public types avoid `React.JSX`, so older `@types/react` work too.
