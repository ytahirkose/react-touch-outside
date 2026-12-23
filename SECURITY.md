# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `1.8.x` | Yes (latest: 1.8.1) |
| `1.7.x` | Security fixes only |
| `< 1.7.0` | No |

Node.js: the package declares `engines: >=18` (it only runs on Node for SSR). CI tests the maintained lines (Node 22, 24 and 26) and smoke-tests the built package on end-of-life Node 18 and 20. Issues that only reproduce on an end-of-life Node release are fixed on a best-effort basis.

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
- **Untrusted (script-dispatched) events:** `event.isTrusted` is not checked, so `element.click()` or `dispatchEvent(new MouseEvent('click'))` on an outside element dismisses a layer like a real click (testing libraries rely on this). Any script that can dispatch such events can also call your close handler directly; never treat a dismissal as proof of user intent for security decisions.
- **Global state:** the package defines one non-enumerable, non-writable (but configurable) property, `globalThis[Symbol.for('react-touch-outside.registry.v1')]`, holding a mutable object with the shared default layer stack, a render counter and per-stack bookkeeping. Code in the same realm can read or replace it, as with any global; this is coordination state, not a security boundary. Its shape is validated before use — every method the package calls, a finite render counter and the default stack's methods (a throwing getter or incompatible value makes that copy fall back to a private registry) and an existing value is never overwritten. A script that plants a compatible-looking value before the package loads can observe layer ids, layer elements and events, which same-realm code can do anyway (e.g. by patching `addEventListener`); other realms (iframes) have their own `globalThis`. It holds no user data: only layer ids, layer elements while they are registered, and recent events (mostly in `WeakMap`/`WeakSet`; the touch-dedupe record keeps the last touch's synthetic events until the next touch). Stacks created with `createLayerStack()` also carry internal non-enumerable `Symbol.for('react-touch-outside.stack.batch.v1')` and `Symbol.for('react-touch-outside.stack.at.v1')` methods.
- **Safe selector handling:** `ignoreSelector` matching is wrapped in `try/catch` and guards against non-Element/cross-realm targets so invalid selectors cannot throw uncaught exceptions.
- **Cross-realm & Shadow DOM safety:** DOM type checks use duck-typed `nodeType`/`nodeName` guards rather than `instanceof` assumptions, and ShadowRoot host walking tracks visited nodes to prevent infinite loops on cyclic mocks.
- **Event & IME isolation:** Listeners respect `ownerDocument` / `ownerDocument.defaultView`, ignore `Escape` during IME composition, ignore capture-phase descendant `blur` events during `detectIframe`, ignore hidden-tab blur events, and never call `stopImmediatePropagation()`.
- **Client-only execution:** Guards `window`, `document`, and `navigator` during SSR and emits `"use client";` at byte 0 of ESM/CJS outputs for React Server Components compatibility.
- **Client UI boundary:** Outside/dismiss detection is a UX helper, not an authorization or security boundary. Always enforce permissions and state validation server-side or in trusted application logic.

## Releases and supply chain

- Releases published via `publish.yml` (from 1.8.1 on, see `RELEASING.md`) use npm trusted publishing (OIDC) and carry an npm provenance attestation; verify with `npm audit signatures` or the provenance badge on npmjs.com. A version without an attestation was not published through the workflow. 1.8.0 and earlier were published from a maintainer machine without provenance.
- The release workflow publishes the tarball built and tested by a separate job, with `--ignore-scripts`. It refuses commits that are not on `main`; that guarantee holds as long as the repository settings in `RELEASING.md` are in place (the `npm` environment limited to `main` and `v*` tags with a required reviewer, and a ruleset protecting `v*` tags).
- All GitHub Actions are pinned by commit SHA; Dependabot proposes updates after a cooldown.
