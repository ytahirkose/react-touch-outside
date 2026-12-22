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
- **Global state:** the only global is a non-enumerable, read-only `globalThis[Symbol.for('react-touch-outside.registry.v1')]` holding the shared layer stack and weak maps. Its shape is validated before use and it is never overwritten; it stores no user data beyond event/element references held in `WeakMap`/`WeakSet`.
- **Safe selector handling:** `ignoreSelector` matching is wrapped in `try/catch` and guards against non-Element/cross-realm targets so invalid selectors cannot throw uncaught exceptions.
- **Cross-realm & Shadow DOM safety:** DOM type checks use duck-typed `nodeType`/`nodeName` guards rather than `instanceof` assumptions, and ShadowRoot host walking tracks visited nodes to prevent infinite loops on cyclic mocks.
- **Event & IME isolation:** Listeners respect `ownerDocument` / `ownerDocument.defaultView`, ignore `Escape` during IME composition, ignore capture-phase descendant `blur` events during `detectIframe`, ignore hidden-tab blur events, and never call `stopImmediatePropagation()`.
- **Client-only execution:** Guards `window`, `document`, and `navigator` during SSR and emits `"use client";` at byte 0 of ESM/CJS outputs for React Server Components compatibility.
- **Client UI boundary:** Outside/dismiss detection is a UX helper, not an authorization or security boundary. Always enforce permissions and state validation server-side or in trusted application logic.
