# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `1.8.x` | Yes (active) |
| `1.7.x` | Security fixes only |
| `< 1.7.0` | No |

## Reporting a Vulnerability

If you discover a security vulnerability in `react-touch-outside`, please report it privately using GitHub Security Advisories:

- https://github.com/ytahirkose/react-touch-outside/security/advisories/new

Please include:
- Package version and environment (browser/OS, React version, bundler, SSR/RSC or React Native)
- Minimal reproduction steps or test case
- Expected vs. actual behavior and potential impact

Please avoid posting sensitive vulnerability details in public issues until a fix or mitigation is ready. We aim to acknowledge reports within 72 hours.

## Security Model

- **Zero runtime dependencies:** `react-touch-outside` ships no third-party runtime dependencies, keeping supply-chain risk minimal.
- **No network, storage, eval, or HTML injection:** The package never performs network requests, reads/writes storage or cookies, evaluates dynamic code, or injects HTML/DOM markup.
- **Global state:** the package defines one non-enumerable, non-writable (but configurable) property, `globalThis[Symbol.for('react-touch-outside.registry.v1')]`, holding a mutable object with the shared default layer stack, a render counter and per-stack bookkeeping. Code in the same realm can read or replace it, as with any global; this is coordination state, not a security boundary. Its shape is validated before use (a throwing getter or incompatible value makes that copy fall back to a private registry) and an existing value is never overwritten. It holds no user data: only layer ids, layer elements while they are registered, and recent events (mostly in `WeakMap`/`WeakSet`; the touch-dedupe record keeps the last touch's synthetic events until the next touch). Stacks created with `createLayerStack()` also carry an internal non-enumerable `Symbol.for('react-touch-outside.stack.batch.v1')` method.
- **Safe selector handling:** `ignoreSelector` matching is wrapped in `try/catch` and guards against non-Element/cross-realm targets so invalid selectors cannot throw uncaught exceptions.
- **Cross-realm & Shadow DOM safety:** DOM type checks use duck-typed `nodeType`/`nodeName` guards rather than `instanceof` assumptions, and ShadowRoot host walking tracks visited nodes to prevent infinite loops on cyclic mocks.
- **Event & IME isolation:** Listeners respect `ownerDocument` / `ownerDocument.defaultView`, ignore `Escape` during IME composition, ignore capture-phase descendant `blur` events during `detectIframe`, ignore hidden-tab blur events, and never call `stopImmediatePropagation()`.
- **Client-only execution:** Guards `window`, `document`, and `navigator` during SSR and emits `"use client";` at byte 0 of ESM/CJS outputs for React Server Components compatibility.
- **Client UI boundary:** Outside/dismiss detection is a UX helper, not an authorization or security boundary. Always enforce permissions and state validation server-side or in trusted application logic.
