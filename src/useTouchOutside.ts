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
  TouchOutsideReason,
  UseTouchOutsideOptions,
  DismissableLayerReturn
} from './types';
import {
  getLayerAt,
  isEventHandledByStack,
  markEventHandledByStack,
  nextLayerSeq,
  pushLayerInRenderOrder,
  removeCommitBatchEntry,
  resolveLayerStack,
  sharedRegistry,
  type LayerId,
  type LayerStack
} from './layerStack';
import {
  devWarn,
  isReactNative,
  isWeb,
  debounce,
  isDomNode,
  isDomElement,
  containsElement,
  isBranchTarget,
  isElementIgnored,
  isDetachedTarget,
  isScrollbarEvent,
  getDeepActiveElement,
  getShadowHost,
  getDefaultEventType,
  addEventListener,
  removeEventListener
} from './utils';

// Bundlers replace the literal `process.env.NODE_ENV` (see `isDev` in ./utils).
declare const process: { env: { NODE_ENV?: string } };

const TOUCH_CLICK_DEDUPE_WINDOW_MS = 500;
/** Max finger travel (px) between touchstart and touchend for a touch to count as a tap. */
export const TAP_MOVE_THRESHOLD_PX = 10;
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/** A press origin older than this is never used to classify a detached click target. */
const PRESS_ORIGIN_MAX_AGE_MS = 2000;

const scheduleMicrotask: (task: () => void) => void =
  typeof queueMicrotask === 'function'
    ? (task) => queueMicrotask(task)
    : (task) => {
        void Promise.resolve().then(task);
      };

/** Mouse events browsers synthesize after a touch (`mousedown` → `mouseup` → `click`). */
const COMPAT_MOUSE_EVENTS = new Set(['mousedown', 'mouseup', 'click']);
const POINTER_LIKE_EVENTS = new Set(['pointerdown', 'mousedown', 'mouseup', 'click']);

/** Opening events after which the browser can still send mouse / click / focus events of that gesture. */
const GESTURE_EVENT = /^(pointer|mouse|touch|focus)/;

const { layerLiveness, stackTouchRecords: stackLastTouchDismissTime } = sharedRegistry;

/**
 * Whether `id` is the topmost *live* layer of `stack`. Layers registered by this library whose
 * element is not mounted (e.g. an always-enabled hook whose popover is closed) are skipped, so a
 * dormant child never blocks its parent from dismissing. Ids pushed by other code count as live.
 */
function isEffectiveTop(stack: LayerStack, id: LayerId): boolean {
  const depth = stack.getDepth(id);
  if (depth === 0) {
    return false;
  }
  const size = stack.size();
  if (depth === size) {
    return true;
  }
  const registry = layerLiveness.get(stack);
  if (!registry) {
    return false;
  }
  const layerAt = getLayerAt(stack);
  if (layerAt) {
    // Walk down from the top: every layer above `id` must be a registered, dormant layer.
    // Usually stops at the first entry (O(1)), so n layers handling one event stay O(n).
    for (let index = size - 1; index >= depth; index -= 1) {
      const isLive = registry.get(layerAt(index) as LayerId);
      if (!isLive || isLive()) {
        return false;
      }
    }
    return true;
  }
  let dormantAbove = 0;
  for (const [otherId, isLive] of registry) {
    if (otherId !== id && stack.getDepth(otherId) > depth && !isLive()) {
      dormantAbove += 1;
    }
  }
  return size - depth === dormantAbove;
}

/**
 * Depth of the topmost live layer of `stack` (0 when none): `size` minus the dormant layers
 * registered right below the top. O(n) with an O(1) `getDepth`.
 */
function effectiveTopDepth(stack: LayerStack): number {
  let top = stack.size();
  const registry = layerLiveness.get(stack);
  if (!registry || top === 0) {
    return top;
  }
  const dormantDepths = new Set<number>();
  for (const [id, isLive] of registry) {
    if (!isLive()) {
      dormantDepths.add(stack.getDepth(id));
    }
  }
  while (top > 0 && dormantDepths.has(top)) {
    top -= 1;
  }
  return top;
}

/**
 * Press listeners of every layer run in the window capture phase, normally before any page
 * handler, so the top layer is computed once per event (keyed by the event object) and means
 * "top when the press began". A third-party window capture listener that changes the stack
 * mid-dispatch, or re-dispatching the same Event object later, sees that earlier answer.
 */
const pressTopDepthCache = new WeakMap<Event, Map<LayerStack, number>>();

function isEffectiveTopAtPress(stack: LayerStack, id: LayerId, event: Event): boolean {
  const depth = stack.getDepth(id);
  if (depth === 0) {
    return false;
  }
  if (depth === stack.size()) {
    return true;
  }
  let perStack = pressTopDepthCache.get(event);
  if (!perStack) {
    perStack = new Map();
    pressTopDepthCache.set(event, perStack);
  }
  let top = perStack.get(stack);
  if (top === undefined) {
    top = effectiveTopDepth(stack);
    perStack.set(stack, top);
  }
  return depth === top;
}

interface InternalLayeredOptions<T extends Element = HTMLDivElement> extends TouchOutsideOptions {
  externalRef?: RefObject<T | null>;
  trackStackState?: boolean;
}

function useTouchOutsideCore<T extends Element = HTMLDivElement>(
  callback: (event: Event, reason: TouchOutsideReason) => void,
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
    branchRefs,
    additionalRefs,
    ignoreSelector,
    ignoreEvents,
    detectIframe = false,
    detectFocusOutside = false,
    detectEscapeKey = false,
    enableEscape,
    excludeScrollbar = true,
    stack,
    tapMoveThreshold = TAP_MOVE_THRESHOLD_PX,
    externalRef,
    trackStackState = false
  } = options;

  const escapeEnabled = enableEscape ?? detectEscapeKey;
  const activeStack = resolveLayerStack(stack);

  const internalRef = useRef<T | null>(null);
  const elementRef = (externalRef ?? internalRef) as RefObject<T | null>;

  const [layerId] = useState<symbol>(() => Symbol('touch-outside-layer'));
  // Render order of the render that (re-)enabled this layer. Renders are pre-order (parents before
  // children), so this orders layers pushed in the same commit; a layer enabled in a later render
  // always gets a larger number. StrictMode / aborted renders only skip numbers.
  const layerSeq = useMemo(() => nextLayerSeq(), [enabled, activeStack]);

  const [, setStackTick] = useState(0);
  // Last stack position this layer rendered with: stack notifications only re-render the layer
  // when its own depth / top-layer state actually changed.
  const renderedStackStateRef = useRef<{ depth: number; isTopLayer: boolean } | null>(null);
  const previousStackRef = useRef<LayerStack | null>(null);
  const stackIdentityChangesRef = useRef(0);
  const [interactionState, setInteractionState] = useState({
    isInside: false,
    isOutside: false
  });

  // Keep callback and option refs synced post-commit to avoid listener churn and
  // prevent aborted concurrent renders in React 19 from leaking uncommitted closures.
  const callbackRef = useRef(callback);
  const onOutsideRef = useRef(onOutside);
  const onInsideRef = useRef(onInside);
  const ignoreRefsRef = useRef(ignoreRefs);
  const branchRefsRef = useRef(branchRefs);
  const additionalRefsRef = useRef(additionalRefs);
  const ignoreEventsRef = useRef(ignoreEvents);
  const ignoreSelectorRef = useRef(ignoreSelector);
  const activeStackRef = useRef(activeStack);
  const enabledRef = useRef(enabled);
  const lastTouchTimeRef = useRef(0);
  const lastTouchWasOutsideRef = useRef<boolean | null>(null);
  const dedupedCompatTypesRef = useRef<Set<string>>(new Set());
  const excludeScrollbarRef = useRef(excludeScrollbar);
  const tapMoveThresholdRef = useRef(TAP_MOVE_THRESHOLD_PX);
  const pressStartedInsideRef = useRef(false);
  /** Where the current pointer/mouse press started (`null` when no press is being tracked). */
  const pressOriginRef = useRef<'inside' | 'outside' | 'covered' | null>(null);
  /** `event.timeStamp` of the tracked press (stale origins are ignored). */
  const pressTimeRef = useRef(0);
  const pressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The tracked press opens a context menu; its `pointerup` may never arrive. */
  const contextPressRef = useRef(false);
  /** `timeStamp` of the last pointer click (a `<label>` click is repeated on its control). */
  const lastClickTimeRef = useRef<number | null>(null);
  const tracksClickRef = useRef(false);
  const tapStartRef = useRef<{
    x: number;
    y: number;
    valid: boolean;
    inside: boolean;
    covered: boolean;
  } | null>(null);
  /** Whether the listeners are attached since the layer was last enabled / shown. */
  const activatedRef = useRef(false);
  /** The event being dispatched when the layer was activated: it opened the layer. */
  const openingEventRef = useRef<Event | null>(null);
  /** Activation time of a layer in a shadow root, where `window.event` is `undefined`. */
  const shadowOpeningTimeRef = useRef(-1);
  /** An opening pointer / mouse / touch / focus event, kept until the next press or key. */
  const openingGestureRef = useRef<{ type: string; path: EventTarget[] } | null>(null);

  useIsomorphicLayoutEffect(() => {
    callbackRef.current = callback;
    onOutsideRef.current = onOutside;
    onInsideRef.current = onInside;
    ignoreRefsRef.current = ignoreRefs;
    branchRefsRef.current = branchRefs;
    additionalRefsRef.current = additionalRefs;
    ignoreEventsRef.current = ignoreEvents;
    ignoreSelectorRef.current = ignoreSelector;
    activeStackRef.current = activeStack;
    enabledRef.current = enabled;
    excludeScrollbarRef.current = excludeScrollbar;
    tapMoveThresholdRef.current =
      typeof tapMoveThreshold === 'number' && tapMoveThreshold >= 0
        ? tapMoveThreshold
        : TAP_MOVE_THRESHOLD_PX;
  });

  const isEventTargetWithin = useCallback(
    (element: Element, target: EventTarget | null, event?: Event): boolean =>
      containsElement(element, target, event) ||
      isBranchTarget(target, branchRefsRef.current, additionalRefsRef.current, event) ||
      isElementIgnored(target, ignoreRefsRef.current, ignoreSelectorRef.current, event),
    []
  );

  const clearPressResetTimer = useCallback(() => {
    if (pressResetTimerRef.current !== null) {
      clearTimeout(pressResetTimerRef.current);
      pressResetTimerRef.current = null;
    }
  }, []);

  const invokeOutside = useMemo(() => {
    const run = (event: Event, reason: TouchOutsideReason) => {
      callbackRef.current(event, reason);
      onOutsideRef.current?.(event, reason);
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

    // A stack re-created on consecutive renders (inline `createLayerStack()`) must not trigger
    // a re-render from this layer's own push, or every render would create a new stack again.
    const previousStack = previousStackRef.current;
    const unstableStack =
      previousStack !== null &&
      previousStack !== activeStack &&
      stackIdentityChangesRef.current >= 1;
    let selfPush = false;
    const unsubscribe = trackStackState
      ? activeStack.subscribe?.(() => {
          if (selfPush && unstableStack) {
            return;
          }
          const rendered = renderedStackStateRef.current;
          if (
            !rendered ||
            rendered.depth !== activeStack.getDepth(layerId) ||
            rendered.isTopLayer !== isEffectiveTop(activeStack, layerId)
          ) {
            setStackTick((t) => t + 1);
          }
        })
      : undefined;

    let registry = layerLiveness.get(activeStack);
    if (!registry) {
      registry = new Map();
      layerLiveness.set(activeStack, registry);
    }
    registry.set(layerId, () => elementRef.current != null);

    selfPush = true;
    pushLayerInRenderOrder(activeStack, { id: layerId, seq: layerSeq, element: elementRef.current });
    selfPush = false;
    if (trackStackState && !activeStack.subscribe && !unstableStack) {
      setStackTick((t) => t + 1);
    }

    return () => {
      unsubscribe?.();
      layerLiveness.get(activeStack)?.delete(layerId);
      removeCommitBatchEntry(activeStack, layerId);
      activeStack.remove(layerId);
    };
  }, [enabled, activeStack, trackStackState, layerId, layerSeq, elementRef]);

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

      if (!element || !enabledRef.current) {
        return;
      }

      if (ignoreEventsRef.current?.(event)) {
        return;
      }

      const currentStack = activeStackRef.current;
      const isTouchEvent = event.type === 'touchstart' || event.type === 'touchend';
      const isInside = isEventTargetWithin(element, event.target, event);
      const isOutside = !isInside;
      const pressOrigin = pressOriginRef.current;

      // A click on a <label> is followed by a second click on its control, with the same
      // timestamp (and `detail === 0` in Safari). It is one interaction, handled on the label.
      if (event.type === 'click') {
        if (event.timeStamp === lastClickTimeRef.current) {
          if (isOutside) {
            return;
          }
        } else if ((event as MouseEvent).detail !== 0) {
          lastClickTimeRef.current = event.timeStamp;
        }
      }

      // A target removed from the document while this event was dispatched can no longer be
      // located (e.g. a portaled `branchRefs` submenu item that unmounted itself). For `click` /
      // `mouseup`, decide by where the press started: a press that began outside (e.g. a "delete
      // row" button that removes itself) is a genuine outside interaction. Without a tracked
      // press (keyboard-activated or programmatic click: `detail === 0`), a stale press, or when
      // it began inside, the event is skipped.
      if (isOutside && isDetachedTarget(event.target)) {
        const pressedOutside =
          (event.type === 'click' || event.type === 'mouseup') &&
          pressOrigin === 'outside' &&
          (event as MouseEvent).detail !== 0 &&
          event.timeStamp - pressTimeRef.current <= PRESS_ORIGIN_MAX_AGE_MS;
        if (!pressedOutside) {
          return;
        }
      }

      if (isTouchEvent) {
        lastTouchTimeRef.current = Date.now();
        lastTouchWasOutsideRef.current = isOutside;
        dedupedCompatTypesRef.current.clear();
      } else if (COMPAT_MOUSE_EVENTS.has(event.type)) {
        // Mobile browsers synthesize mousedown → mouseup → click after a touch. Swallow each
        // compatibility event type once per handled touch (same inside/outside side), so
        // `eventType: ['mousedown', 'touchstart']` or the implicit tap + click mode fire once.
        if (
          lastTouchTimeRef.current > 0 &&
          Date.now() - lastTouchTimeRef.current < TOUCH_CLICK_DEDUPE_WINDOW_MS &&
          lastTouchWasOutsideRef.current === isOutside &&
          !dedupedCompatTypesRef.current.has(event.type)
        ) {
          dedupedCompatTypesRef.current.add(event.type);
          return;
        }
        if (currentStack) {
          const stackTouch = stackLastTouchDismissTime.get(currentStack);
          if (stackTouch) {
            if (stackTouch.dedupedEvents.has(event)) {
              return;
            }
            if (Date.now() - stackTouch.time >= TOUCH_CLICK_DEDUPE_WINDOW_MS) {
              stackLastTouchDismissTime.delete(currentStack);
            } else if (!stackTouch.dedupedTypes.has(event.type)) {
              stackTouch.dedupedTypes.add(event.type);
              stackTouch.dedupedEvents.add(event);
              return;
            }
          }
        }
      }

      if (
        isOutside &&
        excludeScrollbarRef.current &&
        POINTER_LIKE_EVENTS.has(event.type) &&
        isScrollbarEvent(event)
      ) {
        return;
      }

      // Suppress false dismissals caused by starting a pointer/mouse press inside the layer
      // (or a branch / ignored element) and dragging outside before releasing.
      if (event.type === 'click') {
        pressOriginRef.current = null;
        if (pressStartedInsideRef.current) {
          pressStartedInsideRef.current = false;
          clearPressResetTimer();
          // After a right-click inside, a keyboard-activated click is not the end of that press.
          const isStalePress = contextPressRef.current && (event as MouseEvent).detail === 0;
          if (isOutside && !isStalePress) {
            return;
          }
        }
      } else if (event.type === 'mouseup' && isOutside && pressStartedInsideRef.current) {
        if (!tracksClickRef.current) {
          pressStartedInsideRef.current = false;
          clearPressResetTimer();
        }
        return;
      }

      if (isOutside) {
        if (currentStack) {
          if (isEventHandledByStack(currentStack, event) || !isEffectiveTop(currentStack, layerId)) {
            return;
          }
          // The press began while another layer was on top (it closed since, e.g. on `pointerdown`
          // or from its own click handler): one press never dismisses two layers.
          if (
            pressOrigin === 'covered' &&
            (event.type === 'touchend' ||
              (COMPAT_MOUSE_EVENTS.has(event.type) && (event as MouseEvent).detail !== 0))
          ) {
            return;
          }
          // Mark the event as handled so lower layers sharing this stack skip it. We intentionally
          // do NOT call stopImmediatePropagation(): other (unrelated) listeners on the window must
          // still receive the event. Use the `stopPropagation` option to opt into stopping it.
          markEventHandledByStack(currentStack, event);
          if (isTouchEvent) {
            stackLastTouchDismissTime.set(currentStack, {
              time: Date.now(),
              dedupedTypes: new Set(),
              dedupedEvents: new Set()
            });
          }
        }

        setInteractionState((prev) =>
          !prev.isInside && prev.isOutside ? prev : { isInside: false, isOutside: true }
        );

        if (stopPropagation) {
          event.stopPropagation();
        }
        invokeOutside(event, 'pointer');
      } else {
        setInteractionState((prev) =>
          prev.isInside && !prev.isOutside ? prev : { isInside: true, isOutside: false }
        );
        onInsideRef.current?.(event);
      }
    },
    [elementRef, isEventTargetWithin, clearPressResetTimer, stopPropagation, invokeOutside, layerId]
  );

  // Implicit mobile tap detection used when `click` is requested without explicit touch events.
  // `touchstart` only records the start point; the interaction is evaluated on `touchend` when
  // the finger moved less than TAP_MOVE_THRESHOLD_PX (so a touch that starts a scroll outside
  // does not dismiss). The following synthetic click is then deduplicated.
  const handleTapTouch = useCallback(
    (event: Event) => {
      const touchEvent = event as TouchEvent;
      if (event.type === 'touchstart') {
        // The touch that opened the layer (`touchstart` directly follows its `pointerdown`).
        if (
          event === openingEventRef.current ||
          openingGestureRef.current?.type === 'pointerdown'
        ) {
          tapStartRef.current = null;
          return;
        }
        const point = touchEvent.touches?.[0] ?? touchEvent.changedTouches?.[0];
        const multiTouch = (touchEvent.touches?.length ?? 1) > 1;
        if (tapStartRef.current && multiTouch) {
          tapStartRef.current.valid = false;
          return;
        }
        const element = elementRef.current;
        tapStartRef.current = {
          x: point?.clientX ?? 0,
          y: point?.clientY ?? 0,
          valid: !multiTouch,
          inside: Boolean(element && isEventTargetWithin(element, event.target, event)),
          covered: pressOriginRef.current === 'covered'
        };
        return;
      }

      if (event.type === 'touchmove') {
        const start = tapStartRef.current;
        const point = touchEvent.touches?.[0] ?? touchEvent.changedTouches?.[0];
        if (start && point) {
          const dx = (point.clientX ?? 0) - start.x;
          const dy = (point.clientY ?? 0) - start.y;
          if (dx * dx + dy * dy > tapMoveThresholdRef.current * tapMoveThresholdRef.current) {
            start.valid = false;
          }
        }
        return;
      }

      if (event.type === 'touchcancel') {
        tapStartRef.current = null;
        return;
      }

      // touchend
      const start = tapStartRef.current;
      if ((touchEvent.touches?.length ?? 0) > 0) {
        // Other fingers still down: wait for the last one to lift.
        if (start) {
          start.valid = false;
        }
        return;
      }
      tapStartRef.current = null;
      if (!start || !start.valid) {
        return;
      }
      const point = touchEvent.changedTouches?.[0];
      if (point) {
        const dx = (point.clientX ?? 0) - start.x;
        const dy = (point.clientY ?? 0) - start.y;
        if (dx * dx + dy * dy > tapMoveThresholdRef.current * tapMoveThresholdRef.current) {
          return;
        }
      }
      const element = elementRef.current;
      if (start.inside && element && !isEventTargetWithin(element, event.target, event)) {
        // Touch started inside the layer and lifted outside — avoid false dismissal.
        return;
      }
      if (start.covered) {
        pressOriginRef.current = 'covered';
      }
      handleInteraction(event);
    },
    [elementRef, isEventTargetWithin, handleInteraction]
  );

  const eventKey = Array.isArray(eventType) ? eventType.join(',') : eventType;

  // Runs before the listener effect. The cleanup also runs when React hides the tree
  // (<Activity>), so showing it again counts as a new activation.
  useEffect(
    () => () => {
      activatedRef.current = false;
      lastClickTimeRef.current = null;
      openingEventRef.current = null;
      openingGestureRef.current = null;
    },
    [enabled]
  );

  // Set up pointer/mouse/touch event listeners on the element's ownerDocument/defaultView
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const ownerDoc =
      elementRef.current?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
    const ownerWin = ownerDoc?.defaultView ?? (typeof window !== 'undefined' ? window : null);
    const target: EventTarget | null = ownerWin;
    // React Native has no document/window event API: the DOM path is web-only.
    // React Native support goes through <TouchOutsideProvider> (see TouchOutsideNative).
    if (!target || !isWeb()) {
      if (isReactNative()) {
        try {
          if (process.env.NODE_ENV !== 'production') {
            devWarn(
              'web-hook-on-native',
              'useTouchOutside / TouchOutside only work with DOM events. On React Native use ' +
                '<TouchOutsideProvider as={View}> with TouchOutsideNative or useTouchOutsideNative.'
            );
          }
        } catch {
          // No `process` / `process.env` (unbundled ESM): stay silent.
        }
      }
      return;
    }

    const requestedTypes = (
      Array.isArray(eventType) ? eventType : [eventType]
    ) as TouchOutsideEventType[];
    const eventList = new Set<string>(requestedTypes);
    const tracksClick = eventList.has('click');
    const needsPressGuard = tracksClick || eventList.has('mouseup');
    tracksClickRef.current = tracksClick;

    // React runs this effect while the event that enabled the layer (`onClick={() => setOpen(true)}`)
    // is still on its way to `window`: that event opened the layer and must not dismiss it.
    // Only on activation, not when the listeners are re-attached because an option changed.
    if (!activatedRef.current) {
      activatedRef.current = true;
      const opening = ownerWin?.event ?? null;
      openingEventRef.current = opening;
      if (!opening && elementRef.current && getShadowHost(elementRef.current)) {
        shadowOpeningTimeRef.current = ownerWin?.performance?.now() ?? -1;
        setTimeout(() => {
          shadowOpeningTimeRef.current = -1;
        }, 0);
      }
      if (opening) {
        if (opening.type === 'click' && (opening as MouseEvent).detail !== 0) {
          lastClickTimeRef.current = opening.timeStamp;
        }
        if (GESTURE_EVENT.test(opening.type)) {
          openingGestureRef.current = {
            type: opening.type,
            path: opening.composedPath?.() ?? []
          };
        }
        // Not a microtask: browsers run microtasks between two listeners of the same event, so
        // the reference would be gone before the event reaches `window`.
        setTimeout(() => {
          if (openingEventRef.current === opening) {
            openingEventRef.current = null;
            lastClickTimeRef.current = null;
          }
        }, 0);
      }
    }
    // A layer opened on `pointerdown`, `mousedown` or `focus` still gets the rest of that gesture
    // (`mouseup`, `click`). Script-dispatched events without a pointer have `detail === 0`.
    const handleEvent = (event: Event) => {
      if (
        event === openingEventRef.current ||
        event.timeStamp <= shadowOpeningTimeRef.current
      ) {
        return;
      }
      if (
        openingGestureRef.current &&
        COMPAT_MOUSE_EVENTS.has(event.type) &&
        (event as MouseEvent).detail !== 0
      ) {
        return;
      }
      handleInteraction(event);
    };
    const endOpeningGesture = (event: Event) => {
      if (event !== openingEventRef.current) {
        openingGestureRef.current = null;
      }
    };
    const tracksOpeningGesture = openingGestureRef.current !== null;
    // Compatibility mouse events follow the *end* of a touch, however long the finger was held
    const tracksTouchEnd =
      eventList.has('touchstart') &&
      !eventList.has('touchend') &&
      [...eventList].some((type) => COMPAT_MOUSE_EVENTS.has(type));
    const handleTouchRelease = () => {
      const now = Date.now();
      if (lastTouchTimeRef.current > 0) lastTouchTimeRef.current = now;
      const stackTouch = activeStackRef.current && stackLastTouchDismissTime.get(activeStackRef.current);
      if (stackTouch) stackTouch.time = now;
    };

    const tapEvents =
      tracksClick && !eventList.has('touchstart') && !eventList.has('touchend')
        ? ['touchstart', 'touchmove', 'touchend', 'touchcancel']
        : [];

    const handlePressStart = (event: Event) => {
      clearPressResetTimer();
      const { button, ctrlKey } = event as MouseEvent;
      lastClickTimeRef.current = null;
      contextPressRef.current = button === 2 || (button === 0 && ctrlKey);
      const coveredAtPointerDown =
        event.type === 'mousedown' && pressOriginRef.current === 'covered';
      const element = elementRef.current;
      if (!element) {
        // Dormant layer (element not mounted): nothing to classify.
        pressStartedInsideRef.current = false;
        pressOriginRef.current = null;
        return;
      }
      const inside = isEventTargetWithin(element, event.target, event);
      pressStartedInsideRef.current = inside;
      pressTimeRef.current = event.timeStamp;
      if (inside) {
        pressOriginRef.current = 'inside';
        return;
      }
      // 'outside' only counts while this layer is the top layer of its stack: a press inside a
      // stacked child must not dismiss the parent when the child closes itself on click.
      const stackAtPress = activeStackRef.current;
      pressOriginRef.current =
        // The layer above may have closed on `pointerdown`; `mousedown` is still the same press.
        !coveredAtPointerDown &&
        (!stackAtPress || isEffectiveTopAtPress(stackAtPress, layerId, event))
          ? 'outside'
          : 'covered';
    };

    const handlePressEnd = () => {
      if (!pressStartedInsideRef.current && pressOriginRef.current === null) {
        return;
      }
      clearPressResetTimer();
      // Reset next tick so a synchronous click in the same gesture still sees the flags,
      // while a stopped click or drag without a click cannot leave them stale.
      pressResetTimerRef.current = setTimeout(() => {
        pressResetTimerRef.current = null;
        pressStartedInsideRef.current = false;
        pressOriginRef.current = null;
      }, 0);
    };

    const handlePressCancel = () => {
      clearPressResetTimer();
      pressStartedInsideRef.current = false;
      pressOriginRef.current = null;
    };

    if (tracksOpeningGesture) {
      addEventListener(target, 'pointerdown', endOpeningGesture, { capture: true, passive: true });
      addEventListener(target, 'keydown', endOpeningGesture, { capture: true, passive: true });
    }
    if (needsPressGuard) {
      addEventListener(target, 'pointerdown', handlePressStart, { capture: true, passive: true });
      addEventListener(target, 'mousedown', handlePressStart, { capture: true, passive: true });
      addEventListener(target, 'pointerup', handlePressEnd, { capture: true, passive: true });
      addEventListener(target, 'mouseup', handlePressEnd, { capture: true, passive: true });
      addEventListener(target, 'pointercancel', handlePressCancel, { capture: true, passive: true });
    }

    for (const evt of eventList) {
      const isTouchEvent = evt === 'touchstart' || evt === 'touchend';
      const listenerOptions: boolean | AddEventListenerOptions =
        isTouchEvent && !stopPropagation ? { capture, passive: true } : capture;
      addEventListener(target, evt, handleEvent, listenerOptions);
    }
    if (tracksTouchEnd) {
      addEventListener(target, 'touchend', handleTouchRelease, { capture: true, passive: true });
    }
    for (const evt of tapEvents) {
      // Tap tracking never calls preventDefault(), so these listeners are always passive.
      addEventListener(target, evt, handleTapTouch, { capture, passive: true });
    }

    return () => {
      if (tracksOpeningGesture) {
        removeEventListener(target, 'pointerdown', endOpeningGesture, true);
        removeEventListener(target, 'keydown', endOpeningGesture, true);
      }
      if (needsPressGuard) {
        removeEventListener(target, 'pointerdown', handlePressStart, true);
        removeEventListener(target, 'mousedown', handlePressStart, true);
        removeEventListener(target, 'pointerup', handlePressEnd, true);
        removeEventListener(target, 'mouseup', handlePressEnd, true);
        removeEventListener(target, 'pointercancel', handlePressCancel, true);
      }
      for (const evt of eventList) {
        removeEventListener(target, evt, handleEvent, capture);
      }
      if (tracksTouchEnd) {
        removeEventListener(target, 'touchend', handleTouchRelease, true);
      }
      for (const evt of tapEvents) {
        removeEventListener(target, evt, handleTapTouch, capture);
      }
      clearPressResetTimer();
      pressStartedInsideRef.current = false;
      pressOriginRef.current = null;
      tracksClickRef.current = false;
      tapStartRef.current = null;
    };
  }, [
    elementRef,
    enabled,
    eventKey,
    layerId,
    capture,
    stopPropagation,
    handleInteraction,
    handleTapTouch,
    isEventTargetWithin,
    clearPressResetTimer
  ]);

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
      if (
        event === openingEventRef.current ||
        keyboardEvent.key !== 'Escape' ||
        keyboardEvent.isComposing ||
        keyboardEvent.keyCode === 229
      ) {
        return;
      }

      if (!elementRef.current || !enabledRef.current || ignoreEventsRef.current?.(event)) {
        return;
      }

      const currentStack = activeStackRef.current;
      if (currentStack) {
        if (isEventHandledByStack(currentStack, event) || !isEffectiveTop(currentStack, layerId)) {
          return;
        }
        markEventHandledByStack(currentStack, event);
      }

      setInteractionState((prev) =>
        !prev.isInside && prev.isOutside ? prev : { isInside: false, isOutside: true }
      );

      if (stopPropagation) {
        event.stopPropagation();
      }

      invokeOutside(event, 'escape');
    };

    addEventListener(ownerDoc, 'keydown', handleKeyDown, capture);
    return () => {
      removeEventListener(ownerDoc, 'keydown', handleKeyDown, capture);
    };
  }, [elementRef, enabled, escapeEnabled, stopPropagation, capture, invokeOutside, layerId]);

  // Optional focus-outside detection via ownerDoc focusin
  useEffect(() => {
    if (!enabled || !detectFocusOutside || !isWeb()) {
      return;
    }

    const ownerDoc =
      elementRef.current?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
    if (!ownerDoc) {
      return;
    }

    const handleFocusIn = (event: Event) => {
      const element = elementRef.current;
      if (!element || !enabledRef.current) {
        return;
      }

      if (!event.target || !isDomElement(event.target)) {
        return;
      }

      // The focus that opened the layer, or the trigger taking focus from the opening press.
      if (
        event === openingEventRef.current ||
        openingGestureRef.current?.path.includes(event.target)
      ) {
        return;
      }

      if (ignoreEventsRef.current?.(event)) {
        return;
      }

      if (isEventTargetWithin(element, event.target, event)) {
        return;
      }

      const dismiss = () => {
        setInteractionState((prev) =>
          !prev.isInside && prev.isOutside ? prev : { isInside: false, isOutside: true }
        );
        invokeOutside(event, 'focus');
      };

      const currentStack = activeStackRef.current;
      if (!currentStack) {
        if (stopPropagation) {
          event.stopPropagation();
        }
        dismiss();
        return;
      }

      if (stopPropagation && isEffectiveTop(currentStack, layerId)) {
        event.stopPropagation();
      }

      // `autoFocus` inside a child layer that mounts in this commit fires `focusin` before the
      // child's layout effect registers it, so decide after the current commit has finished.
      const target = event.target;
      scheduleMicrotask(() => {
        if (
          disposed ||
          !enabledRef.current ||
          elementRef.current !== element ||
          activeStackRef.current !== currentStack ||
          isDetachedTarget(target)
        ) {
          return;
        }
        if (isEventHandledByStack(currentStack, event) || !isEffectiveTop(currentStack, layerId)) {
          return;
        }
        markEventHandledByStack(currentStack, event);
        dismiss();
      });
    };

    let disposed = false;
    addEventListener(ownerDoc, 'focusin', handleFocusIn, capture);
    return () => {
      disposed = true;
      removeEventListener(ownerDoc, 'focusin', handleFocusIn, capture);
    };
  }, [
    elementRef,
    enabled,
    detectFocusOutside,
    capture,
    stopPropagation,
    invokeOutside,
    isEventTargetWithin,
    layerId
  ]);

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

    let pendingTimer: ReturnType<typeof setTimeout> | null = null;

    const evaluateBlur = (event: Event) => {
      pendingTimer = null;
      const element = elementRef.current;
      if (
        !element ||
        !enabledRef.current ||
        ownerDoc.visibilityState === 'hidden' ||
        ignoreEventsRef.current?.(event)
      ) {
        return;
      }

      // Read activeElement after the blur has settled: some browsers only update it
      // to the focused <iframe> after the window blur event has been dispatched.
      const activeEl = getDeepActiveElement(ownerDoc);
      if (!activeEl || activeEl.tagName.toUpperCase() !== 'IFRAME') {
        return;
      }

      if (isEventTargetWithin(element, activeEl, event)) {
        return;
      }

      const currentStack = activeStackRef.current;
      if (currentStack) {
        if (isEventHandledByStack(currentStack, event) || !isEffectiveTop(currentStack, layerId)) {
          return;
        }
        markEventHandledByStack(currentStack, event);
      }

      setInteractionState((prev) =>
        !prev.isInside && prev.isOutside ? prev : { isInside: false, isOutside: true }
      );

      invokeOutside(event, 'iframe');
    };

    const handleWindowBlur = (event: Event) => {
      // With `capture: true`, descendant element/document blur events also reach window; ignore them.
      // Checking `!isDomNode` (rather than strict `=== ownerWin`) also avoids Vitest/Proxy mismatches.
      if (isDomNode(event.target)) {
        return;
      }
      if (pendingTimer !== null) {
        clearTimeout(pendingTimer);
      }
      pendingTimer = setTimeout(() => evaluateBlur(event), 0);
    };

    addEventListener(ownerWin, 'blur', handleWindowBlur, capture);
    return () => {
      removeEventListener(ownerWin, 'blur', handleWindowBlur, capture);
      if (pendingTimer !== null) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
    };
  }, [elementRef, enabled, detectIframe, capture, invokeOutside, isEventTargetWithin, layerId]);

  const depth = enabled && activeStack ? activeStack.getDepth(layerId) : 0;
  const isTopLayer = enabled && activeStack ? isEffectiveTop(activeStack, layerId) : false;

  useIsomorphicLayoutEffect(() => {
    renderedStackStateRef.current = { depth, isTopLayer };

    // A `stack` object re-created on every render (e.g. `stack: createLayerStack()` inline)
    // re-registers the layer each render and can never coordinate with other layers.
    const previous = previousStackRef.current;
    previousStackRef.current = activeStack;
    if (activeStack && previous && previous !== activeStack) {
      stackIdentityChangesRef.current += 1;
      if (stackIdentityChangesRef.current >= 2) {
        try {
          if (process.env.NODE_ENV !== 'production') {
            devWarn(
              'unstable-stack',
              'The `stack` option received a new LayerStack on consecutive renders. Create stacks once ' +
                '(module scope or `useState(() => createLayerStack())`), not inline during render.'
            );
          }
        } catch {
          // No `process` / `process.env` (unbundled ESM): stay silent.
        }
      }
    } else {
      stackIdentityChangesRef.current = 0;
    }
  });

  return {
    ref: elementRef,
    isInside: interactionState.isInside,
    isOutside: interactionState.isOutside,
    isTopLayer,
    depth
  };
}

/**
 * Detects interactions outside an element: clicks/taps, and optionally `Escape`, focus leaving
 * (`detectFocusOutside`) and focus entering an external `<iframe>` (`detectIframe`).
 *
 * Attach the returned `ref` to the element to monitor. The callback receives the DOM event and a
 * {@link TouchOutsideReason}. Callbacks and option values are read from refs, so inline functions
 * and arrays never re-attach listeners. Web only: on React Native use `useTouchOutsideNative`.
 *
 * @param callback - Called with `(event, reason)` for every outside interaction.
 * @param options - See {@link TouchOutsideOptions}; everything is optional.
 * @returns `{ ref, isInside, isOutside }`.
 *
 * @example
 * ```tsx
 * function Menu({ onClose }: { onClose: () => void }) {
 *   const { ref } = useTouchOutside<HTMLUListElement>(() => onClose(), { detectEscapeKey: true });
 *   return <ul ref={ref}>…</ul>;
 * }
 * ```
 */
export function useTouchOutside<T extends Element = HTMLDivElement>(
  callback: (event: Event, reason: TouchOutsideReason) => void,
  options: TouchOutsideOptions = {}
): TouchOutsideReturn<T> {
  const { ref, isInside, isOutside } = useTouchOutsideCore<T>(callback, options);
  return { ref, isInside, isOutside };
}

/**
 * Stack-aware dismissal for overlays you already hold a ref to (modals, dropdowns, popovers,
 * tooltips). Defaults to `stack: true` (shared {@link defaultLayerStack}) and `enableEscape: true`,
 * so only the topmost open layer is dismissed per outside click or `Escape` press.
 *
 * Pass `enabled: open` (or render the hook only while open) so closed overlays leave the stack.
 *
 * @param ref - Ref to the overlay element (works with refs from Floating UI, forwardRef, etc.).
 * @param onDismiss - Called with `(event, reason)`.
 * @param options - Same as {@link TouchOutsideOptions}.
 * @returns `{ isTopLayer, depth }` (re-rendered when the stack changes).
 *
 * @example
 * ```tsx
 * const panelRef = useRef<HTMLDivElement>(null);
 * const { isTopLayer } = useDismissableLayer(panelRef, (_e, reason) => close(reason), { enabled: open });
 * ```
 */
export function useDismissableLayer<T extends Element = HTMLElement>(
  ref: RefObject<T | null>,
  onDismiss: (event: Event, reason: TouchOutsideReason) => void,
  options: UseTouchOutsideOptions = {}
): DismissableLayerReturn {
  const {
    stack = true,
    enableEscape = options.enableEscape ?? options.detectEscapeKey ?? true,
    ...restOptions
  } = options;

  const { isTopLayer, depth } = useTouchOutsideCore<T>(
    (event, reason) => onDismiss(event, reason),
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
