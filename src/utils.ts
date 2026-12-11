import type { RefObject } from 'react';

/**
 * Platform detection utilities
 */
export const isReactNative = (): boolean => {
  try {
    return typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
  } catch {
    return false;
  }
};

export const isWeb = (): boolean => {
  return typeof window !== 'undefined' && !isReactNative();
};

export interface DebouncedFunction<T extends (...args: any[]) => any> {
  (...args: Parameters<T>): void;
  cancel: () => void;
}

/**
 * Debounce utility function with cancellation support
 */
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): DebouncedFunction<T> {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  const executedFunction = ((...args: Parameters<T>) => {
    const later = () => {
      timeout = null;
      func(...args);
    };

    if (timeout !== null) {
      clearTimeout(timeout);
    }
    timeout = setTimeout(later, Math.max(0, wait));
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

/**
 * Check if element contains the target element (Shadow DOM & cross-realm aware when event is supplied)
 */
export function containsElement(
  element: HTMLElement | null,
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

  return element.contains(target);
}

function safeElementMatchesSelector(node: unknown, selector: string): boolean {
  if (!isDomElement(node)) {
    return false;
  }
  try {
    return node.matches(selector) || Boolean(node.closest(selector));
  } catch {
    return false;
  }
}

/**
 * Check whether a target node should be ignored via ignoreRefs or ignoreSelector
 */
export function isElementIgnored(
  target: EventTarget | null,
  ignoreRefs?: Array<RefObject<HTMLElement | null>>,
  ignoreSelector?: string,
  event?: Event
): boolean {
  if (ignoreRefs && ignoreRefs.length > 0) {
    for (const ref of ignoreRefs) {
      if (ref.current && containsElement(ref.current, target, event)) {
        return true;
      }
    }
  }

  const trimmedSelector = ignoreSelector?.trim();
  if (trimmedSelector) {
    if (safeElementMatchesSelector(target, trimmedSelector)) {
      return true;
    }
    if (
      isDomNode(target) &&
      target.parentElement &&
      safeElementMatchesSelector(target.parentElement, trimmedSelector)
    ) {
      return true;
    }
    if (event && typeof event.composedPath === 'function') {
      for (const node of event.composedPath()) {
        if (safeElementMatchesSelector(node, trimmedSelector)) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Check whether an event target should be ignored via ignoreRefs or ignoreSelector
 */
export function isTargetIgnored(
  event: Event,
  ignoreRefs?: Array<RefObject<HTMLElement | null>>,
  ignoreSelector?: string
): boolean {
  return isElementIgnored(event.target, ignoreRefs, ignoreSelector, event);
}

/**
 * Get the default event type based on platform
 */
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
/** @internal Development-only, de-duplicated console warning. */
export function devWarn(key: string, message: string): void {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  const isDev = !env || env.NODE_ENV !== 'production';
  if (!isDev || warned.has(key)) {
    return;
  }
  warned.add(key);
  if (typeof console !== 'undefined') {
    console.warn(`[react-touch-outside] ${message}`);
  }
}
