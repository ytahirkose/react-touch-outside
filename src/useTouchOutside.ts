import { useRef, useCallback, useEffect, useMemo, useState, type RefObject } from 'react';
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
  isTargetIgnored,
  getDefaultEventType,
  addEventListener,
  removeEventListener
} from './utils';

const TOUCH_CLICK_DEDUPE_WINDOW_MS = 500;

interface CommitPushEntry {
  id: LayerId;
  seq: number;
}

interface StackTouchRecord {
  time: number;
  dedupedEvent: Event | null;
}

let layerActivationSeq = 0;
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

function pushLayerOrdered(stack: LayerStack, id: LayerId, seq: number): void {
  let batch = commitBatches.get(stack);
  if (!batch) {
    batch = [];
    commitBatches.set(stack, batch);
    Promise.resolve().then(() => {
      commitBatches.delete(stack);
    });
  }

  stack.push(id);
  batch.push({ id, seq });

  // React runs child useEffects before parent useEffects on simultaneous mounts.
  // Keep parent layers below child layers mounted in the same synchronous commit.
  const higherEntries = batch
    .filter((entry) => entry.id !== id && entry.seq > seq && stack.getDepth(entry.id) > 0)
    .sort((a, b) => a.seq - b.seq);

  for (const entry of higherEntries) {
    stack.remove(entry.id);
    stack.push(entry.id);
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

  const layerIdRef = useRef<symbol | null>(null);
  if (!layerIdRef.current) {
    layerIdRef.current = Symbol('touch-outside-layer');
  }

  const activationSeqRef = useRef<number | null>(null);
  if (enabled && activeStack) {
    if (activationSeqRef.current === null) {
      activationSeqRef.current = ++layerActivationSeq;
    }
  } else {
    activationSeqRef.current = null;
  }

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
  const activeStackRef = useRef(activeStack);
  const lastTouchTimeRef = useRef(0);

  callbackRef.current = callback;
  onOutsideRef.current = onOutside;
  onInsideRef.current = onInside;
  ignoreRefsRef.current = ignoreRefs;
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

  // Register layer into active stack when enabled, unregister on cleanup/disable
  useEffect(() => {
    if (!enabled || !activeStack) {
      return;
    }

    const id = layerIdRef.current!;
    const seq = activationSeqRef.current ?? ++layerActivationSeq;
    const unsubscribe = trackStackState
      ? activeStack.subscribe?.(() => setStackTick((t) => t + 1))
      : undefined;

    pushLayerOrdered(activeStack, id, seq);
    if (trackStackState && !activeStack.subscribe) {
      setStackTick((t) => t + 1);
    }

    return () => {
      unsubscribe?.();
      activeStack.remove(id);
    };
  }, [enabled, activeStack, trackStackState]);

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
          if (handledLayerEvents.has(event) || !currentStack.isTop(layerIdRef.current!)) {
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
    [elementRef, enabled, stopPropagation, invokeOutside, ignoreSelector]
  );

  const eventKey = Array.isArray(eventType) ? eventType.join(',') : eventType;

  // Set up pointer/mouse/touch event listeners
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const target = isReactNative() ? document : window;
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
  }, [enabled, eventKey, capture, stopPropagation, handleInteraction]);

  // Optional Escape key listener
  useEffect(() => {
    if (!enabled || !escapeEnabled || !isWeb()) {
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

      const currentStack = activeStackRef.current;
      if (currentStack) {
        if (handledLayerEvents.has(event) || !currentStack.isTop(layerIdRef.current!)) {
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

    addEventListener(document, 'keydown', handleKeyDown, capture);
    return () => {
      removeEventListener(document, 'keydown', handleKeyDown, capture);
    };
  }, [elementRef, enabled, escapeEnabled, stopPropagation, capture, invokeOutside]);

  const depth = enabled && activeStack ? activeStack.getDepth(layerIdRef.current) : 0;
  const isTopLayer = enabled && activeStack ? activeStack.isTop(layerIdRef.current) : false;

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
