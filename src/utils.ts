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
 * Check if element contains the target element (Shadow DOM aware when event is supplied)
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

  if (!target || typeof Node === 'undefined' || !(target instanceof Node)) {
    return false;
  }

  return element.contains(target);
}

/**
 * Check whether an event target should be ignored via ignoreRefs or ignoreSelector
 */
export function isTargetIgnored(
  event: Event,
  ignoreRefs?: Array<RefObject<HTMLElement | null>>,
  ignoreSelector?: string
): boolean {
  const target = event.target;

  if (ignoreRefs && ignoreRefs.length > 0) {
    for (const ref of ignoreRefs) {
      if (ref.current && containsElement(ref.current, target, event)) {
        return true;
      }
    }
  }

  if (ignoreSelector) {
    if (typeof Element !== 'undefined' && target instanceof Element && target.closest(ignoreSelector)) {
      return true;
    }
    if (typeof event.composedPath === 'function') {
      for (const node of event.composedPath()) {
        if (
          typeof Element !== 'undefined' &&
          node instanceof Element &&
          (node.matches(ignoreSelector) || Boolean(node.closest(ignoreSelector)))
        ) {
          return true;
        }
      }
    }
  }

  return false;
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
