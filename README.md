# react-touch-outside

A React hook that tells you when the user clicks, taps or moves focus outside an element, so you can close a dropdown, popover or modal. It works in the browser and in React Native, and has no dependencies.

[![npm](https://img.shields.io/npm/v/react-touch-outside.svg)](https://www.npmjs.com/package/react-touch-outside)
[![CI](https://github.com/ytahirkose/react-touch-outside/actions/workflows/ci.yml/badge.svg)](https://github.com/ytahirkose/react-touch-outside/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-yellow.svg)](https://github.com/ytahirkose/react-touch-outside/blob/main/LICENSE)

[Demo](https://ytahirkose.github.io/react-touch-outside/) · [Guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md) · [Changelog](https://github.com/ytahirkose/react-touch-outside/blob/main/CHANGELOG.md)

## Install

```bash
npm install react-touch-outside
```

React 16.8 or newer.

## Usage

```tsx
import { useRef, useState } from 'react';
import { useTouchOutside } from 'react-touch-outside';

export function Dropdown() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { ref } = useTouchOutside<HTMLUListElement>(() => setOpen(false), {
    enabled: open,
    detectEscapeKey: true,
    ignoreRefs: [buttonRef]
  });

  return (
    <>
      <button ref={buttonRef} onClick={() => setOpen((v) => !v)}>Menu</button>
      {open && <ul ref={ref}><li>Profile</li></ul>}
    </>
  );
}
```

The button toggles the menu, so it is listed in `ignoreRefs`. Otherwise a click on it would close the menu and open it again.

The callback receives `(event, reason)`. The reason is `'pointer'`, `'escape'`, `'focus'`, `'iframe'` or `'native'`.

## Nested layers

Use `useDismissableLayer` when a modal can contain a dropdown. Each click or `Escape` closes only the top layer. You pass your own ref, and `Escape` is on by default.

```tsx
import { useRef } from 'react';
import { useDismissableLayer } from 'react-touch-outside';

export function Modal({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismissableLayer(ref, onClose);
  return <div ref={ref} role="dialog">Hello</div>;
}
```

## React Native

React Native has no global touch event, so wrap the app once in a provider. Then spread `touchProps` on the view you want to watch.

```tsx
import { Text, View } from 'react-native';
import { TouchOutsideProvider, useTouchOutsideNative } from 'react-touch-outside';

function Popover({ onClose }: { onClose: () => void }) {
  const { touchProps } = useTouchOutsideNative(onClose, { eventType: 'touchend' });
  return <View {...touchProps}><Text>Tap outside to close</Text></View>;
}

export function App() {
  return (
    <TouchOutsideProvider as={View} style={{ flex: 1 }}>
      <Popover onClose={() => console.log('close')} />
    </TouchOutsideProvider>
  );
}
```

## Common options

| Option | What it does |
| --- | --- |
| `enabled` | Turns detection on and off. Pass your `open` state. |
| `eventType` | Event to listen for. The default is `'click'`. |
| `detectEscapeKey` | Also call back on `Escape`. |
| `detectFocusOutside` | Also call back when focus moves outside the element. |
| `detectIframe` | Also call back when the user clicks into an `<iframe>`. |
| `ignoreRefs`, `ignoreSelector`, `ignoreEvents` | Skip some elements or events. |
| `branchRefs` | Treat a portaled submenu as part of the element. |
| `stack` | Share a layer stack, as `useDismissableLayer` does. |

There is also a `<TouchOutside>` component if you prefer a wrapper element. The [guide](https://github.com/ytahirkose/react-touch-outside/blob/main/docs/GUIDE.md) covers every option, portals, Shadow DOM, iframes and moving from other libraries.

With the default `'click'`, scrolling on a touch screen, dragging a scrollbar, or selecting text from inside to outside does not count as an outside click.

## Limits

- It does not trap focus, lock scrolling or position anything. For that, use Radix UI, Floating UI or React Aria. If you already use one of them, use its own dismiss logic.
- A page handler that calls `stopPropagation()` on a click hides that click. Pass `capture: true` if your app does this.
- An element rendered inside a closed shadow root cannot be watched. Watch its host element instead.
- On React Native, `ignoreRefs`, `ignoreSelector` and the `detect*` options have no effect. To exclude a toggle button, spread the same `touchProps` on it.

## For coding agents

[llms.txt](https://github.com/ytahirkose/react-touch-outside/blob/main/llms.txt) lists the API with recipes. It ships in the package, together with a full version and a [skill file](https://github.com/ytahirkose/react-touch-outside/blob/main/skills/react-touch-outside/SKILL.md).

Security reports: see [SECURITY.md](https://github.com/ytahirkose/react-touch-outside/blob/main/SECURITY.md).

MIT © [Yaşar Tahir Köse](https://github.com/ytahirkose)
