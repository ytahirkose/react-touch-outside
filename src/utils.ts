import type { RefObject } from 'react';

/** `true` when running on React Native (`navigator.product === 'ReactNative'`). SSR-safe. */
export const isReactNative = (): boolean => {
  try {
    return typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
  } catch {
    return false;
  }
};

/** `true` when a DOM `window` exists and the runtime is not React Native. SSR-safe. */
export const isWeb = (): boolean => {
  return typeof window !== 'undefined' && !isReactNative();
};

export interface DebouncedFunction<T extends (...args: any[]) => any> {
  (...args: Parameters<T>): void;
  cancel: () => void;
}

/**
 * DOM attribute that marks an external/portaled element as a logical branch of an active layer
 * (set to `"false"` to opt a subtree out).
 */
export const BRANCH_ATTRIBUTE = 'data-touch-outside-branch';

const BRANCH_ANY_SELECTOR = `[${BRANCH_ATTRIBUTE}]`;

/**
 * Trailing-edge debounce with `cancel()`. Non-finite or negative waits are treated as `0`.
 */
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): DebouncedFunction<T> {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  const delay = Number.isFinite(wait) ? Math.max(0, wait) : 0;

  const executedFunction = ((...args: Parameters<T>) => {
    const later = () => {
      timeout = null;
      func(...args);
    };

    if (timeout !== null) {
      clearTimeout(timeout);
    }
    timeout = setTimeout(later, delay);
  }) as DebouncedFunction<T>;

  executedFunction.cancel = () => {
    if (timeout !== null) {
      clearTimeout(timeout);
      timeout = null;
    }
  };

  return executedFunction;
}

/**
 * Cross-realm / iframe-safe DOM Node type guard
 */
export function isDomNode(value: unknown): value is Node {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { nodeType?: unknown }).nodeType === 'number' &&
    typeof (value as { nodeName?: unknown }).nodeName === 'string'
  );
}

/**
 * Cross-realm / iframe-safe DOM Element type guard
 */
export function isDomElement(value: unknown): value is Element {
  return (
    isDomNode(value) &&
    value.nodeType === 1 &&
    typeof (value as { matches?: unknown }).matches === 'function' &&
    typeof (value as { closest?: unknown }).closest === 'function'
  );
}

/** @internal Host of the shadow root `node` is in, or `null`. */
export function getShadowHost(node: Node): Node | null {
  if (typeof (node as { getRootNode?: unknown }).getRootNode !== 'function') {
    return null;
  }
  const root = node.getRootNode();
  if (!root || root === node) {
    return null;
  }
  if ((root as { nodeType?: unknown }).nodeType === 11) {
    const host = (root as { host?: unknown }).host;
    if (isDomNode(host)) {
      return host;
    }
  }
  return null;
}

/**
 * Whether `target` is `element` or inside it. Uses `event.composedPath()` when an event is given
 * (open Shadow DOM, nodes removed mid-dispatch) and otherwise walks ShadowRoot hosts.
 * Cross-realm safe (no `instanceof`).
 */
export function containsElement(
  element: Element | null,
  target: EventTarget | null,
  event?: Event
): boolean {
  if (!element) {
    return false;
  }

  if (event && typeof event.composedPath === 'function') {
    const path = event.composedPath();
    if (path.length > 0 && path.includes(element)) {
      return true;
    }
  }

  if (!isDomNode(target)) {
    return false;
  }

  if (target === element || element.contains(target)) {
    return true;
  }

  let current: Node | null = getShadowHost(target);
  if (!current) {
    return false;
  }
  const visited = new Set<Node>();
  while (current && !visited.has(current)) {
    visited.add(current);
    if (current === element || element.contains(current)) {
      return true;
    }
    current = getShadowHost(current);
  }

  return false;
}

const INVALID_SELECTOR = 2;

/** 1 = matches, 0 = no match, 2 = invalid selector (warned once). `closest` also checks ancestors. */
function matchSelector(node: unknown, selector: string, withAncestors: boolean): 0 | 1 | 2 {
  if (!isDomElement(node)) {
    return 0;
  }
  try {
    return node.matches(selector) || (withAncestors && Boolean(node.closest(selector))) ? 1 : 0;
  } catch {
    try {
      if (process.env.NODE_ENV !== 'production') {
        devWarn(
          `invalid-selector:${selector}`,
          `ignoreSelector ${JSON.stringify(selector)} is not a valid CSS selector and is ignored.`
        );
      }
    } catch {
      // No `process` / `process.env` (unbundled ESM): stay silent.
    }
    return INVALID_SELECTOR;
  }
}

/**
 * Returns the event's composed path when it is usable for `target` (non-empty and containing
 * `target`), otherwise `null`. The path is frozen at dispatch time, so it still describes nodes
 * removed while the event was being dispatched. Callers that pass a target that is not the
 * event's own target (e.g. the focused `<iframe>` for a window `blur`) get `null`.
 */
function getUsablePath(target: EventTarget | null, event?: Event): EventTarget[] | null {
  if (!event || typeof event.composedPath !== 'function' || !target) {
    return null;
  }
  const path = event.composedPath();
  return path.length > 0 && path.includes(target) ? path : null;
}

function matchesSelectorWithShadowFallback(
  target: EventTarget | null,
  selector: string,
  event?: Event
): boolean {
  // Fast path: the composed path already lists every ancestor (across open shadow roots),
  // so a single `matches()` per node is enough (no O(depth²) `closest()` walks).
  const path = getUsablePath(target, event);
  if (path) {
    for (const node of path) {
      const result = matchSelector(node, selector, false);
      if (result !== 0) {
        return result === 1;
      }
    }
    return false;
  }

  if (!isDomNode(target)) {
    return false;
  }

  const first = matchSelector(isDomElement(target) ? target : target.parentElement, selector, true);
  if (first !== 0) {
    return first === 1;
  }

  let current: Node | null = getShadowHost(target);
  const visited = new Set<Node>();
  while (current && !visited.has(current)) {
    visited.add(current);
    const result = matchSelector(
      isDomElement(current) ? current : current.parentElement,
      selector,
      true
    );
    if (result !== 0) {
      return result === 1;
    }
    current = getShadowHost(current);
  }

  return false;
}

function isTargetInRefs(
  target: EventTarget | null,
  refs?: ReadonlyArray<RefObject<Element | null>>,
  event?: Event
): boolean {
  if (!refs || refs.length === 0) {
    return false;
  }
  for (const ref of refs) {
    if (ref?.current && containsElement(ref.current, target, event)) {
      return true;
    }
  }
  return false;
}

function getBranchAttributeState(node: unknown): boolean | null {
  if (!isDomElement(node) || !node.hasAttribute(BRANCH_ATTRIBUTE)) {
    return null;
  }
  return node.getAttribute(BRANCH_ATTRIBUTE) !== 'false';
}

function matchesBranchAttribute(target: EventTarget | null, event?: Event): boolean {
  const path = getUsablePath(target, event);
  if (path) {
    for (const node of path) {
      const state = getBranchAttributeState(node);
      if (state !== null) {
        return state;
      }
    }
    return false;
  }

  let current: Node | null = isDomNode(target) ? target : null;
  const visited = new Set<Node>();
  while (current && !visited.has(current)) {
    visited.add(current);
    const el = isDomElement(current) ? current : current.parentElement;
    if (el) {
      let nearest: Element | null;
      try {
        nearest = el.closest(BRANCH_ANY_SELECTOR);
      } catch {
        nearest = null;
      }
      if (nearest) {
        return nearest.getAttribute(BRANCH_ATTRIBUTE) !== 'false';
      }
    }
    current = getShadowHost(current);
  }

  return false;
}

/**
 * @internal Check whether a target belongs to `branchRefs`, `additionalRefs`, or `[data-touch-outside-branch]`.
 * The nearest ancestor carrying `data-touch-outside-branch` wins, so `"false"` opts a nested subtree out
 * (and an inner `"true"` opts back in).
 */
export function isBranchTarget(
  target: EventTarget | null,
  branchRefs?: ReadonlyArray<RefObject<Element | null>>,
  additionalRefs?: ReadonlyArray<RefObject<Element | null>>,
  event?: Event
): boolean {
  if (isTargetInRefs(target, branchRefs, event) || isTargetInRefs(target, additionalRefs, event)) {
    return true;
  }
  return matchesBranchAttribute(target, event);
}

/**
 * @internal Follows open ShadowRoot `activeElement` chains to locate the deepest focused element.
 */
export function getDeepActiveElement(doc: Document): Element | null {
  let active: Element | null = doc.activeElement;
  let depth = 0;
  while (active && depth < 32) {
    const shadowActive = (active as { shadowRoot?: { activeElement?: Element | null } | null })
      .shadowRoot?.activeElement;
    if (!shadowActive || shadowActive === active) {
      break;
    }
    active = shadowActive;
    depth += 1;
  }
  return active;
}

/**
 * Whether `target` is inside one of `ignoreRefs` or matches / is inside `ignoreSelector`
 * (Shadow DOM aware). Invalid selectors never throw (a dev-only warning is logged once).
 */
export function isElementIgnored(
  target: EventTarget | null,
  ignoreRefs?: ReadonlyArray<RefObject<Element | null>>,
  ignoreSelector?: string,
  event?: Event
): boolean {
  if (isTargetInRefs(target, ignoreRefs, event)) {
    return true;
  }

  const trimmedSelector = ignoreSelector?.trim();
  if (trimmedSelector && matchesSelectorWithShadowFallback(target, trimmedSelector, event)) {
    return true;
  }

  return false;
}

/** Event flavour of {@link isElementIgnored} (uses `event.target` and `composedPath()`). */
export function isTargetIgnored(
  event: Event,
  ignoreRefs?: ReadonlyArray<RefObject<Element | null>>,
  ignoreSelector?: string
): boolean {
  return isElementIgnored(event.target, ignoreRefs, ignoreSelector, event);
}

/**
 * @internal Returns `true` when a DOM target has been removed from its document (e.g. a menu item
 * or portaled branch that unmounted itself while the event was still being dispatched). Such
 * targets can no longer be located relative to the layer, so outside detection skips them.
 */
export function isDetachedTarget(target: EventTarget | null): boolean {
  return isDomNode(target) && (target as { isConnected?: unknown }).isConnected === false;
}

/**
 * Returns `true` when a mouse/pointer event was pressed on the scrollbar of its target element
 * (the page scrollbar targets `<html>` and is checked in viewport coordinates; nested scroll
 * containers target themselves). RTL-aware. Overlay scrollbars (macOS, mobile) draw over content
 * and cannot be told apart from a press on the content.
 * Used by the `excludeScrollbar` option so dragging a scrollbar never dismisses a layer.
 *
 * @example
 * ```ts
 * window.addEventListener('pointerdown', (e) => {
 *   if (isScrollbarEvent(e)) return; // user grabbed a scrollbar
 * });
 * ```
 */
export function isScrollbarEvent(event: Event): boolean {
  const target = event.target;
  if (!isDomElement(target)) {
    return false;
  }
  const { offsetX, offsetY } = event as MouseEvent;
  if (typeof offsetX !== 'number' || typeof offsetY !== 'number') {
    return false;
  }
  const el = target as HTMLElement;
  const { clientWidth, clientHeight, scrollWidth, scrollHeight, offsetWidth } = el;
  if (typeof clientWidth !== 'number' || typeof clientHeight !== 'number') {
    return false;
  }
  const isRtl = () => {
    try {
      return el.ownerDocument?.defaultView?.getComputedStyle?.(el).direction === 'rtl';
    } catch {
      return false;
    }
  };

  // The page scrollbar belongs to <html>, whose offsetX/Y are document-relative (they grow as the
  // page scrolls) while clientWidth/Height are the viewport size: compare viewport coordinates.
  if (el.ownerDocument && el === el.ownerDocument.documentElement) {
    const { clientX, clientY } = event as MouseEvent;
    if (typeof clientX !== 'number' || typeof clientY !== 'number' || clientWidth <= 0) {
      return false;
    }
    if (clientY >= clientHeight && clientHeight > 0) {
      return true;
    }
    if (isRtl()) {
      const viewportWidth = el.ownerDocument.defaultView?.innerWidth ?? clientWidth;
      const scrollbarWidth = viewportWidth - clientWidth;
      return scrollbarWidth > 0 && clientX < scrollbarWidth;
    }
    return clientX >= clientWidth;
  }
  const canScrollY = clientHeight > 0 && scrollHeight > clientHeight;
  const canScrollX = clientWidth > 0 && scrollWidth > clientWidth;
  if (canScrollY) {
    if (isRtl()) {
      let borderX = 0;
      try {
        const cs = el.ownerDocument?.defaultView?.getComputedStyle?.(el);
        if (cs) {
          borderX = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
        }
      } catch {
        // ignore style errors
      }
      const scrollbarWidth = Math.max(0, (offsetWidth ?? 0) - clientWidth - borderX);
      if (scrollbarWidth > 0 && offsetX <= scrollbarWidth) {
        return true;
      }
    } else if (offsetX > clientWidth) {
      return true;
    }
  }
  return canScrollX && offsetY > clientHeight;
}

/** Default `eventType`: `'touchstart'` on React Native, `'click'` everywhere else. */
export function getDefaultEventType(): 'click' | 'touchstart' {
  return isReactNative() ? 'touchstart' : 'click';
}

/**
 * Safe event listener management
 */
export function addEventListener(
  target: EventTarget,
  eventType: string,
  handler: EventListener,
  options?: boolean | AddEventListenerOptions
): void {
  if (target.addEventListener) {
    target.addEventListener(eventType, handler, options);
  }
}

export function removeEventListener(
  target: EventTarget,
  eventType: string,
  handler: EventListener,
  options?: boolean | AddEventListenerOptions
): void {
  if (target.removeEventListener) {
    target.removeEventListener(eventType, handler, options);
  }
}

const warned = new Set<string>();
// Bundlers replace the literal `process.env.NODE_ENV` (see `isDev`).
declare const process: { env: { NODE_ENV?: string } };

/**
 * Whether development-only checks run: the literal `process.env.NODE_ENV !== 'production'`,
 * read inside `try` so a missing `process` / `process.env` (unbundled ESM without a shim) means
 * silent instead of a crash. Warning sites use the same pattern inline —
 * `try { if (process.env.NODE_ENV !== 'production') devWarn(…) } catch {}` — so bundlers replace
 * the literal and minifiers drop the messages from production builds.
 */
export function isDev(): boolean {
  try {
    return process.env.NODE_ENV !== 'production';
  } catch {
    return false;
  }
}

/** @internal Development-only, de-duplicated console warning (guard call sites, see `isDev`). */
export function devWarn(key: string, message: string): void {
  if (warned.has(key)) {
    return;
  }
  warned.add(key);
  if (typeof console !== 'undefined') {
    console.warn(`[react-touch-outside] ${message}`);
  }
}
