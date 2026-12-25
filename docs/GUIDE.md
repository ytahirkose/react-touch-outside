# react-touch-outside — Full Guide

This guide covers every option and the less obvious behaviour. For a quick start, see the [README](https://github.com/ytahirkose/react-touch-outside#readme).

- **[Live Interactive Demo →](https://ytahirkose.github.io/react-touch-outside/)**
- **[NPM Package →](https://www.npmjs.com/package/react-touch-outside)**

---

## Hook vs Component

### `useTouchOutside(callback, options?)`

Use the hook when you render the element yourself:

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

Use the component when you want a wrapper element. It renders a `<div>` unless you pass `as`:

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
| `stack` | `boolean \| LayerStack` | `false` | Coordinate dismissal across nested overlays (`true` uses `defaultLayerStack`); create custom stacks once, never inline in render |
| `tapMoveThreshold` | `number` | `10` (`TAP_MOVE_THRESHOLD_PX`) | Max finger travel (px) for a touch to count as a tap in `'click'` mode (web); `Infinity` disables the check |

`useTouchOutside<T>` / `useDismissableLayer<T>` accept any `Element` type, e.g. `useTouchOutside<SVGSVGElement>(close)`.

### `TouchOutside` props

All options above, plus `children`, `as` (default `'div'`; a component passed here must forward its ref to a DOM element — a development warning is logged otherwise), `className`, `style`, `wrapperProps` (extra props/`ref` for the rendered element) and a `ref` exposing `TouchOutsideRef` (`{ element, isInside, isOutside }`).


---

## Nested Layer Stack & `useDismissableLayer`

Use a stack when one overlay can open another, for example a dropdown inside a modal. Only the top layer reacts to a click or `Escape`. `useDismissableLayer` turns on `stack` and `enableEscape` for you. With `useTouchOutside`, pass `stack: true` or your own `createLayerStack()`:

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

> **One press, one layer:** if the top layer closes during a press (on `pointerdown`, or because
> an item in it was clicked), the click that ends that press does not also close the layer below.

> **Order:** layers that open in the same commit are stacked in render order — a child (even a
> portaled one) is above its parent (since 1.8.0). Layers opened later go on top.

> **Stable stacks:** create custom stacks once, at module scope or with
> `const [stack] = useState(() => createLayerStack())`. A stack created inline during render is
> a new stack on every render (a development warning is logged). Separate stacks are independent:
> each one has its own top layer for the same event.

> **Focus with stacks:** with `stack` + `detectFocusOutside`, the focus-outside decision runs one
> microtask after `focusin` (so an `autoFocus` inside a child opening in the same commit is seen as
> belonging to the child). The callback gets the original `focusin` event after dispatch
> (`composedPath()` is empty, `currentTarget` is `null`); `stopPropagation` is applied
> synchronously, only when the layer is the top layer at `focusin`.

> **Portaled children of a stacked layer** must be in the same stack or listed in `branchRefs`
> (or carry `data-touch-outside-branch`). Otherwise they are outside the parent like any other
> element: clicking an item that closes such a child also dismisses the parent.

### `LayerStack` API (`createLayerStack()` / `defaultLayerStack`)

- `push(id: symbol | string): number` — Pushes or promotes `id` and returns 1-based depth.
- `remove(id: symbol | string): void` — Removes `id` and shifts remaining depths cleanly.
- `isTop(id: symbol | string): boolean` — Returns `true` only if `id` is currently topmost.
- `getDepth(id: symbol | string): number` — Returns 1-based depth (`0` if not stacked).
- `size(): number` — Current active layer count.
- `subscribe?(listener: () => void): () => void` — Subscribe to stack push/remove changes.

---

## Events and Edge Cases

- **Opening the layer:** the event that opens a layer never dismisses it. The same goes for the rest of that gesture, so you can open on `click`, `pointerdown`, `mousedown` or `focus`. For a press or focus this needs React to render during the event. If it renders later (in a transition, after a timer, or on React 17 and older), add the trigger to `ignoreRefs`.
- **Labels:** the browser repeats a click on a `<label>` on its form control. The pair counts as one click.
- **Mobile taps in `'click'` mode:** When `'click'` is requested (without explicit `'touchstart'`/`'touchend'`), `useTouchOutside` also tracks touches passively: `touchstart` only records the start point and the interaction is evaluated on `touchend` if the finger moved less than `tapMoveThreshold` (default `TAP_MOVE_THRESHOLD_PX`, 10px) and the touch was not cancelled or multi-finger. A touch that starts a scroll outside therefore no longer dismisses. The synthetic `'click'` that follows a handled tap within `500ms` is ignored, so handlers fire once (also on iOS, where `click` is not fired on non-interactive elements).
- **Compatibility mouse events:** after a handled touch, the `mousedown` / `mouseup` / `click` that mobile browsers synthesize are swallowed once each (same inside/outside side, within `500ms`), so the classic `eventType: ['mousedown', 'touchstart']` fires once per tap (since 1.7.0). This also applies across a layer stack, so the synthetic event cannot dismiss the next layer.
- **Scrollbars:** presses on a scrollbar never count as outside (`excludeScrollbar`, default `true`). Only relevant for `pointerdown` / `mousedown` / `mouseup` / `click`. The page scrollbar is detected in viewport coordinates; overlay scrollbars (macOS, mobile) are drawn over content and cannot be detected.
- **Detached targets:** if the click target was removed from the document while the event was dispatched, the decision uses where the press started: a press that began inside (e.g. a portaled `branchRefs` submenu item that unmounts itself) or a keyboard-activated click is skipped; a press that began outside (e.g. a "delete row" button that removes itself) dismisses (since 1.8.0). Only real pointer clicks (`event.detail > 0`) whose press started at most 2 s earlier use the press origin.
- **Explicit `'touchstart'`:** Passing `eventType: 'touchstart'` (or `['click', 'touchstart']`) keeps the immediate dismiss-on-touch-start behaviour.
- **Layer stack & other listeners:** With `stack`, only the top layer handles an outside event (tracked per event), but the event is **not** stopped — other `window`/`document` listeners still receive it. Use `stopPropagation: true` if you want to stop it.
- **Inline options are fine:** you do not need `useCallback` or `useMemo`. New callbacks, refs and predicates on each render do not re-attach the listeners.
- **Debouncing:** `debounceMs` delays the callback. A pending call is cancelled on unmount or when `enabled` changes.

---

## Shadow DOM & Portals

Clicks inside an open shadow root count as inside when the shadow host is inside the element. `ignoreRefs`, `ignoreSelector` and branches work across open shadow roots too.

**Closed shadow roots are not supported for the monitored element itself.** The listeners live on `window` / `document`, where an event from inside a closed root is retargeted to the shadow host and `composedPath()` stops at the host, so a press or focus *inside* a layer rendered within a closed root looks like an outside one. Render the layer into an open root (`attachShadow({ mode: 'open' })`), or pass a ref to the shadow **host** element instead (everything inside the closed root then counts as inside).

### Other documents (iframes, popup windows)

Listeners are attached to the `ownerDocument` / `defaultView` of the layer's element when the layer is enabled (or when one of its options changes). While the element is not rendered they fall back to the page's `document` / `window`. So a hook called in the parent page whose element only later renders into an iframe or a popup window (`createPortal` into `iframe.contentDocument`, react-frame-component, react-new-window) listens in the **parent** page: clicks and `Escape` inside the frame do not dismiss it. Call the hook in a component that is itself rendered inside the frame / window, so the element exists in that document when the layer is enabled:

```tsx
function FramePopover({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismissableLayer(ref, onClose); // rendered inside the frame: listens in the frame's document
  return <div ref={ref}>…</div>;
}
// parent: {open && createPortal(<FramePopover onClose={close} />, frameDocument.body)}
```

For portaled parts of the same layer (submenus, popovers, datepicker panels) mounted under `document.body`, pass their ref via `branchRefs` or put `data-touch-outside-branch` (`BRANCH_ATTRIBUTE`) on the portal root: they count as **inside** (`onInside` fires). For unrelated floating UI that should not dismiss the layer (toasts, snackbars), use `ignoreRefs` or `ignoreSelector: '[data-outside-ignore]'`. Clicks on them also count as inside, so `onInside` fires. To skip an event completely, return `true` from `ignoreEvents`.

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
// Only look at `defaultPrevented` for keydown: router links call preventDefault() on click,
// so `(event) => event.defaultPrevented` alone would also ignore outside clicks on links.
useDismissableLayer(ref, close, {
  ignoreEvents: (event) => event.type === 'keydown' && event.defaultPrevented
});
```

This only works when the child's handler runs before the layer's `document` `keydown` listener: true for React 17+ handlers on the child (root delegation, bubbling) without `capture: true`; with `capture: true`, or React 16 (document-level delegation, order of registration), check `event.key` / your own state instead.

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

## Migrating from other click-outside hooks

| You used | Use |
| --- | --- |
| `usehooks-ts` `useOnClickOutside(ref, handler, 'mousedown')` | `useTouchOutside(handler, { eventType: 'mousedown' })`, or keep your ref: `useDismissableLayer(ref, handler, { stack: false, enableEscape: false, eventType: 'mousedown' })` |
| `react-use` / `ahooks` `useClickAway(ref, handler)` | `useTouchOutside(handler)` (default `'click'` is scroll-safe on touch) |
| `@mantine/hooks` `useClickOutside(handler, events, nodes)` | `useTouchOutside(handler, { eventType: events, branchRefs })` |
| `react-onclickoutside` `excludeScrollbar` / `outsideClickIgnoreClass` | on by default / `ignoreSelector: '.ignore-react-onclickoutside'` |
| Radix `onPointerDownOutside` / `onEscapeKeyDown` / `onFocusOutside` | one callback with `reason` (`'pointer' \| 'escape' \| 'focus'`); skip cases with `ignoreEvents` |
| Floating UI `useDismiss({ outsidePress })` | `useDismissableLayer(refs.floating, close, { enabled: open, ignoreRefs: [refs.domReference] })` |

---

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Closes immediately when the trigger button is clicked | Pass `enabled: open`, and do not use 1.8.4 to 1.8.6, which had a bug here. Add the trigger to `ignoreRefs` when it toggles the layer or when the hook is always enabled. |
| Outside clicks are missed in one part of the page | A handler there calls `stopPropagation()`. Pass `capture: true`. |
| Portaled submenu click closes the parent menu | Add the portal ref to `branchRefs`, or put `data-touch-outside-branch` on the portal root. |
| Parent overlay ignores outside clicks while a child is open | Both use `stack`; only the top layer dismisses. Close the child first, or give the child `enabled: open`. |
| Fires twice on mobile | Use the default `'click'` mode, or upgrade to ≥1.7.0 for `['mousedown', 'touchstart']`. |
| Nothing happens on React Native | Render `<TouchOutsideProvider as={View}>` at the root and spread `touchProps` (a dev warning is logged). |
| Nothing happens with `<TouchOutside as={MyComponent}>` | `MyComponent` must forward its ref to a DOM element (a dev warning is logged). |
| "Maximum update depth exceeded" / warning about a new `LayerStack` | `createLayerStack()` is called during render; create it once (module scope or `useState`). |
| Outside clicks on links are ignored | An `ignoreEvents` predicate checks `event.defaultPrevented` for all events; restrict it to `keydown`. |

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
  `ignoreEvents`, `stack` (nested `TouchOutsideNative` / `useTouchOutsideNative` layers are
  ordered parent → child). DOM-only options (`ignoreRefs`, `ignoreSelector`, `capture`,
  `stopPropagation`, `detectEscapeKey`, `detectIframe`, `tapMoveThreshold` — use the
  provider's) have no effect on native.
- To exclude a button that toggles the layer, spread the same `touchProps` on it:
  `<Pressable {...touchProps} onPress={toggle}>`. `ignoreRefs` does not work on native.
- Without a provider (or without `as` on `TouchOutsideNative`) nothing is detected and a
  development warning is logged.
- On the web (including react-native-web) `TouchOutsideNative` renders `as` (default `'div'`)
  and `useTouchOutsideNative` behaves like `useTouchOutside` with `eventType: 'touchstart'`
  unless you pass another `eventType`.

---

## SSR & Bundle Size

- **SSR:** nothing touches the DOM during server rendering.
- **RSC Compatible:** Built bundles carry the `"use client";` directive.
- **Bundle Size:** ~8.1 KB gzipped in a production bundle (whole package incl. React Native provider; development warnings are stripped when `process.env.NODE_ENV` is `'production'`); the published `dist/index.js` is ~9.0 KB gzipped / ~25.7 KB minified — tree-shakeable (`sideEffects: false`), 0 dependencies.
- **One shared stack per page:** the ESM and CJS builds (and other installed or separately bundled 1.8+ copies, e.g. micro-frontends) share `defaultLayerStack` (`stack: true`) through a versioned `globalThis` registry, so mixed module formats still coordinate. To keep one app's layers independent of another's, give it its own `createLayerStack()`.
- **React:** `>=16.8` (hooks; CI smoke-tests 16.8 and 17, full tests on 18 and 19). **Node:** `>=18` for SSR (CI tests Node 22, 24 and 26 and smoke-tests the build on end-of-life Node 18 and 20). The build uses `React.createElement` only (no `react/jsx-runtime`), and public types avoid `React.JSX`, so older `@types/react` work too.
