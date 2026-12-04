import { useRef, useCallback, useEffect, useMemo, useState } from 'react';
import type { TouchOutsideOptions, TouchOutsideReturn, TouchOutsideEventType } from './types';
import {
  isReactNative,
  isWeb,
  debounce,
  containsElement,
  isTargetIgnored,
  getDefaultEventType,
  addEventListener,
  removeEventListener
} from './utils';

const TOUCH_CLICK_DEDUPE_WINDOW_MS = 500;

/**
 * A modern, performant hook for detecting clicks/touches outside of elements.
 * Works seamlessly with React (web), Shadow DOM, and React Native.
 */
export function useTouchOutside<T extends HTMLElement = HTMLDivElement>(
  callback: (event: Event) => void,
  options: TouchOutsideOptions = {}
): TouchOutsideReturn<T> {
  const {
    enabled = true,
    eventType = getDefaultEventType(),
    capture = false,
    stopPropagation = false,
    onOutside,
    onInside,
    debounceMs = 0,
    ignoreRefs,
    ignoreSelector,
    detectEscapeKey = false
  } = options;

  const elementRef = useRef<T | null>(null);
  const [interactionState, setInteractionState] = useState({
    isInside: false,
    isOutside: false
  });

  // Keep callback and handler refs stable to avoid listener churn on inline functions
  const callbackRef = useRef(callback);
  const onOutsideRef = useRef(onOutside);
  const onInsideRef = useRef(onInside);
  const ignoreRefsRef = useRef(ignoreRefs);
  const lastTouchTimeRef = useRef(0);

  callbackRef.current = callback;
  onOutsideRef.current = onOutside;
  onInsideRef.current = onInside;
  ignoreRefsRef.current = ignoreRefs;

  const invokeOutside = useMemo(() => {
    const run = (event: Event) => {
      callbackRef.current(event);
      onOutsideRef.current?.(event);
    };

    if (debounceMs > 0) {
      return debounce(run, debounceMs);
    }
    return run;
  }, [debounceMs]);

  // Cancel pending debounced execution on unmount or when disabled/reconfigured
  useEffect(() => {
    return () => {
      if ('cancel' in invokeOutside && typeof invokeOutside.cancel === 'function') {
        invokeOutside.cancel();
      }
    };
  }, [invokeOutside, enabled]);

  const handleInteraction = useCallback(
    (event: Event) => {
      const element = elementRef.current;

      if (!element || !enabled) {
        return;
      }

      if (event.type === 'touchstart') {
        lastTouchTimeRef.current = Date.now();
      } else if (
        event.type === 'click' &&
        lastTouchTimeRef.current > 0 &&
        Date.now() - lastTouchTimeRef.current < TOUCH_CLICK_DEDUPE_WINDOW_MS
      ) {
        // Ignore synthetic click immediately following touchstart on mobile browsers
        lastTouchTimeRef.current = 0;
        return;
      }

      const isIgnored = isTargetIgnored(event, ignoreRefsRef.current, ignoreSelector);
      const isInside = isIgnored || containsElement(element, event.target, event);
      const isOutside = !isInside;

      setInteractionState((prev) =>
        prev.isInside === isInside && prev.isOutside === isOutside
          ? prev
          : { isInside, isOutside }
      );

      if (isOutside) {
        if (stopPropagation) {
          event.stopPropagation();
        }
        invokeOutside(event);
      } else {
        onInsideRef.current?.(event);
      }
    },
    [enabled, stopPropagation, invokeOutside, ignoreSelector]
  );

  const eventKey = Array.isArray(eventType) ? eventType.join(',') : eventType;

  // Set up pointer/mouse/touch event listeners
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const target = isReactNative() ? document : window;
    const requestedTypes = (Array.isArray(eventType) ? eventType : [eventType]) as TouchOutsideEventType[];
    const eventList = new Set<string>(requestedTypes);

    if (isWeb() && eventList.has('click') && !eventList.has('touchstart')) {
      eventList.add('touchstart');
    }

    if (isWeb()) {
      for (const evt of eventList) {
        const isTouchEvent = evt === 'touchstart' || evt === 'touchend';
        const listenerOptions: boolean | AddEventListenerOptions =
          isTouchEvent && !stopPropagation ? { capture, passive: true } : capture;
        addEventListener(target, evt, handleInteraction, listenerOptions);
      }
    }

    return () => {
      if (isWeb()) {
        for (const evt of eventList) {
          removeEventListener(target, evt, handleInteraction, capture);
        }
      }
    };
  }, [enabled, eventKey, capture, stopPropagation, handleInteraction]);

  // Optional Escape key listener
  useEffect(() => {
    if (!enabled || !detectEscapeKey || !isWeb()) {
      return;
    }

    const handleKeyDown = (event: Event) => {
      const keyboardEvent = event as KeyboardEvent;
      if (keyboardEvent.key !== 'Escape') {
        return;
      }

      if (!elementRef.current) {
        return;
      }

      setInteractionState((prev) =>
        !prev.isInside && prev.isOutside ? prev : { isInside: false, isOutside: true }
      );

      if (stopPropagation) {
        event.stopPropagation();
      }

      invokeOutside(event);
    };

    addEventListener(document, 'keydown', handleKeyDown, capture);
    return () => {
      removeEventListener(document, 'keydown', handleKeyDown, capture);
    };
  }, [enabled, detectEscapeKey, stopPropagation, capture, invokeOutside]);

  return {
    ref: elementRef,
    isInside: interactionState.isInside,
    isOutside: interactionState.isOutside
  };
}

/**
 * React Native specific version of the hook
 */
export function useTouchOutsideNative(
  callback: (event: any) => void,
  options: Omit<TouchOutsideOptions, 'eventType'> & { eventType?: 'touchstart' | 'touchend' } = {}
): TouchOutsideReturn<any> {
  return useTouchOutside<any>(callback, {
    ...options,
    eventType: options.eventType || 'touchstart'
  });
}
