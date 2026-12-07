import {
  useRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type RefObject
} from 'react';
import type {
  TouchOutsideOptions,
  TouchOutsideReturn,
  TouchOutsideEventType,
  UseTouchOutsideOptions,
  DismissableLayerReturn
} from './types';
import { defaultLayerStack, type LayerId, type LayerStack } from './layerStack';
import {
  isReactNative,
  isWeb,
  debounce,
  containsElement,
  isElementIgnored,
  isTargetIgnored,
  getDefaultEventType,
  addEventListener,
  removeEventListener
} from './utils';

const TOUCH_CLICK_DEDUPE_WINDOW_MS = 500;
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface CommitPushEntry {
  id: LayerId;
  element: HTMLElement | null;
}

interface StackTouchRecord {
  time: number;
  dedupedEvent: Event | null;
}

const commitBatches = new WeakMap<LayerStack, CommitPushEntry[]>();
const handledLayerEvents = new WeakSet<Event>();
const stackLastTouchDismissTime = new WeakMap<LayerStack, StackTouchRecord>();

function resolveLayerStack(stack?: boolean | LayerStack): LayerStack | null {
  if (stack === true) {
    return defaultLayerStack;
  }
  if (stack && typeof stack === 'object') {
    return stack;
  }
  return null;
}

function removeBatchEntry(stack: LayerStack, id: LayerId): void {
  const batch = commitBatches.get(stack);
  if (!batch) {
    return;
  }
  const idx = batch.findIndex((entry) => entry.id === id);
  if (idx !== -1) {
    batch.splice(idx, 1);
  }
}

function pushLayerOrdered(stack: LayerStack, id: LayerId, element: HTMLElement | null): void {
  let batch = commitBatches.get(stack);
  if (!batch) {
    batch = [];
    commitBatches.set(stack, batch);
    Promise.resolve().then(() => {
      commitBatches.delete(stack);
    });
  }

  removeBatchEntry(stack, id);
  stack.push(id);
  batch.push({ id, element });

  // React runs child layout effects before parent layout effects on simultaneous mounts.
  // Keep descendant DOM layers above ancestor layers mounted in the same synchronous commit.
  if (element) {
    const descendantEntries = batch
      .filter(
        (entry) =>
          entry.id !== id &&
          entry.element !== null &&
          entry.element !== element &&
          stack.getDepth(entry.id) > 0 &&
          element.contains(entry.element)
      )
      .sort((a, b) => stack.getDepth(a.id) - stack.getDepth(b.id));

    for (const entry of descendantEntries) {
      stack.remove(entry.id);
      stack.push(entry.id);
    }
  }
}

interface InternalLayeredOptions<T extends HTMLElement = HTMLDivElement> extends TouchOutsideOptions {
  externalRef?: RefObject<T | null>;
  trackStackState?: boolean;
}

function useTouchOutsideCore<T extends HTMLElement = HTMLDivElement>(
  callback: (event: Event) => void,
  options: InternalLayeredOptions<T> = {}
): TouchOutsideReturn<T> & DismissableLayerReturn {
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
    ignoreEvents,
    detectIframe = false,
    detectEscapeKey = false,
    enableEscape,
    stack,
    externalRef,
    trackStackState = false
  } = options;

  const escapeEnabled = enableEscape ?? detectEscapeKey;
  const activeStack = resolveLayerStack(stack);

  const internalRef = useRef<T | null>(null);
  const elementRef = (externalRef ?? internalRef) as RefObject<T | null>;

  const [layerId] = useState<symbol>(() => Symbol('touch-outside-layer'));

  const [, setStackTick] = useState(0);
  const [interactionState, setInteractionState] = useState({
    isInside: false,
    isOutside: false
  });

  // Keep callback and handler refs stable to avoid listener churn on inline functions
  const callbackRef = useRef(callback);
  const onOutsideRef = useRef(onOutside);
  const onInsideRef = useRef(onInside);
  const ignoreRefsRef = useRef(ignoreRefs);
  const ignoreEventsRef = useRef(ignoreEvents);
  const activeStackRef = useRef(activeStack);
  const lastTouchTimeRef = useRef(0);

  callbackRef.current = callback;
  onOutsideRef.current = onOutside;
  onInsideRef.current = onInside;
  ignoreRefsRef.current = ignoreRefs;
  ignoreEventsRef.current = ignoreEvents;
  activeStackRef.current = activeStack;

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

  // Register layer into active stack strictly inside layout effect (StrictMode / Concurrent safe)
  useIsomorphicLayoutEffect(() => {
    if (!enabled || !activeStack) {
      return;
    }

    const unsubscribe = trackStackState
      ? activeStack.subscribe?.(() => setStackTick((t) => t + 1))
      : undefined;

    pushLayerOrdered(activeStack, layerId, elementRef.current);
    if (trackStackState && !activeStack.subscribe) {
      setStackTick((t) => t + 1);
    }

    return () => {
      unsubscribe?.();
      removeBatchEntry(activeStack, layerId);
      activeStack.remove(layerId);
    };
  }, [enabled, activeStack, trackStackState, layerId, elementRef]);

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

      if (ignoreEventsRef.current?.(event)) {
        return;
      }

      const currentStack = activeStackRef.current;

      if (event.type === 'touchstart') {
        lastTouchTimeRef.current = Date.now();
      } else if (event.type === 'click') {
        if (
          lastTouchTimeRef.current > 0 &&
          Date.now() - lastTouchTimeRef.current < TOUCH_CLICK_DEDUPE_WINDOW_MS
        ) {
          // Ignore synthetic click immediately following touchstart on mobile browsers
          lastTouchTimeRef.current = 0;
          return;
        }
        if (currentStack) {
          const stackTouch = stackLastTouchDismissTime.get(currentStack);
          if (stackTouch) {
            if (stackTouch.dedupedEvent === event) {
              return;
            }
            if (
              stackTouch.dedupedEvent === null &&
              Date.now() - stackTouch.time < TOUCH_CLICK_DEDUPE_WINDOW_MS
            ) {
              stackTouch.dedupedEvent = event;
              return;
            }
            stackLastTouchDismissTime.delete(currentStack);
          }
        }
      }

      const isIgnored = isTargetIgnored(event, ignoreRefsRef.current, ignoreSelector);
      const isInside = isIgnored || containsElement(element, event.target, event);
      const isOutside = !isInside;

      if (isOutside) {
        if (currentStack) {
          if (handledLayerEvents.has(event) || !currentStack.isTop(layerId)) {
            return;
          }
          handledLayerEvents.add(event);
          if (event.type === 'touchstart') {
            stackLastTouchDismissTime.set(currentStack, {
              time: Date.now(),
              dedupedEvent: null
            });
          }
          event.stopImmediatePropagation?.();
        }

        setInteractionState((prev) =>
          !prev.isInside && prev.isOutside ? prev : { isInside: false, isOutside: true }
        );

        if (stopPropagation) {
          event.stopPropagation();
        }
        invokeOutside(event);
      } else {
        setInteractionState((prev) =>
          prev.isInside && !prev.isOutside ? prev : { isInside: true, isOutside: false }
        );
        onInsideRef.current?.(event);
      }
    },
    [elementRef, enabled, stopPropagation, invokeOutside, ignoreSelector, layerId]
  );

  const eventKey = Array.isArray(eventType) ? eventType.join(',') : eventType;

  // Set up pointer/mouse/touch event listeners on the element's ownerDocument/defaultView
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const ownerDoc =
      elementRef.current?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
    const ownerWin = ownerDoc?.defaultView ?? (typeof window !== 'undefined' ? window : null);
    const target: EventTarget | null = isReactNative() ? ownerDoc : ownerWin;
    if (!target) {
      return;
    }

    const requestedTypes = (
      Array.isArray(eventType) ? eventType : [eventType]
    ) as TouchOutsideEventType[];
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
  }, [elementRef, enabled, eventKey, capture, stopPropagation, handleInteraction]);

  // Optional Escape key listener on the element's ownerDocument
  useEffect(() => {
    if (!enabled || !escapeEnabled || !isWeb()) {
      return;
    }

    const ownerDoc =
      elementRef.current?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
    if (!ownerDoc) {
      return;
    }

    const handleKeyDown = (event: Event) => {
      const keyboardEvent = event as KeyboardEvent;
      if (keyboardEvent.key !== 'Escape') {
        return;
      }

      if (!elementRef.current || ignoreEventsRef.current?.(event)) {
        return;
      }

      const currentStack = activeStackRef.current;
      if (currentStack) {
        if (handledLayerEvents.has(event) || !currentStack.isTop(layerId)) {
          return;
        }
        handledLayerEvents.add(event);
        event.stopImmediatePropagation?.();
      }

      setInteractionState((prev) =>
        !prev.isInside && prev.isOutside ? prev : { isInside: false, isOutside: true }
      );

      if (stopPropagation) {
        event.stopPropagation();
      }

      invokeOutside(event);
    };

    addEventListener(ownerDoc, 'keydown', handleKeyDown, capture);
    return () => {
      removeEventListener(ownerDoc, 'keydown', handleKeyDown, capture);
    };
  }, [elementRef, enabled, escapeEnabled, stopPropagation, capture, invokeOutside, layerId]);

  // Optional iframe click/focus detection via ownerWin blur
  useEffect(() => {
    if (!enabled || !detectIframe || !isWeb()) {
      return;
    }

    const ownerDoc =
      elementRef.current?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
    const ownerWin = ownerDoc?.defaultView ?? (typeof window !== 'undefined' ? window : null);
    if (!ownerDoc || !ownerWin) {
      return;
    }

    const handleWindowBlur = (event: Event) => {
      const element = elementRef.current;
      if (!element || ignoreEventsRef.current?.(event)) {
        return;
      }

      const activeEl = ownerDoc.activeElement;
      if (!activeEl || activeEl.tagName !== 'IFRAME') {
        return;
      }

      if (
        containsElement(element, activeEl, event) ||
        isElementIgnored(activeEl, ignoreRefsRef.current, ignoreSelector)
      ) {
        return;
      }

      const currentStack = activeStackRef.current;
      if (currentStack) {
        if (handledLayerEvents.has(event) || !currentStack.isTop(layerId)) {
          return;
        }
        handledLayerEvents.add(event);
        event.stopImmediatePropagation?.();
      }

      setInteractionState((prev) =>
        !prev.isInside && prev.isOutside ? prev : { isInside: false, isOutside: true }
      );

      if (stopPropagation) {
        event.stopPropagation();
      }

      invokeOutside(event);
    };

    addEventListener(ownerWin, 'blur', handleWindowBlur, capture);
    return () => {
      removeEventListener(ownerWin, 'blur', handleWindowBlur, capture);
    };
  }, [
    elementRef,
    enabled,
    detectIframe,
    ignoreSelector,
    stopPropagation,
    capture,
    invokeOutside,
    layerId
  ]);

  const depth = enabled && activeStack ? activeStack.getDepth(layerId) : 0;
  const isTopLayer = enabled && activeStack ? activeStack.isTop(layerId) : false;

  return {
    ref: elementRef,
    isInside: interactionState.isInside,
    isOutside: interactionState.isOutside,
    isTopLayer,
    depth
  };
}

/**
 * A modern, performant hook for detecting clicks/touches outside of elements.
 * Works seamlessly with React (web), Shadow DOM, nested layer stacks, and React Native.
 */
export function useTouchOutside<T extends HTMLElement = HTMLDivElement>(
  callback: (event: Event) => void,
  options: TouchOutsideOptions = {}
): TouchOutsideReturn<T> {
  const { ref, isInside, isOutside } = useTouchOutsideCore<T>(callback, options);
  return { ref, isInside, isOutside };
}

/**
 * Convenience hook for stack-aware dismissable overlays (modals, dropdowns, popovers, tooltips).
 * Defaults to `stack: true` and `enableEscape: true`.
 */
export function useDismissableLayer<T extends HTMLElement = HTMLElement>(
  ref: RefObject<T | null>,
  onDismiss: () => void,
  options: UseTouchOutsideOptions = {}
): DismissableLayerReturn {
  const {
    stack = true,
    enableEscape = options.enableEscape ?? options.detectEscapeKey ?? true,
    ...restOptions
  } = options;

  const { isTopLayer, depth } = useTouchOutsideCore<T>(
    () => onDismiss(),
    {
      ...restOptions,
      stack,
      enableEscape,
      externalRef: ref,
      trackStackState: true
    }
  );

  return { isTopLayer, depth };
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
