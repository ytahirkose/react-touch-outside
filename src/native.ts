import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { resolveLayerStack, type LayerId, type LayerStack } from './layerStack';
import { debounce, devWarn, isReactNative } from './utils';
import { useTouchOutside } from './useTouchOutside';
import type {
  TouchOutsideEventType,
  TouchOutsideNativeOptions,
  TouchOutsideNativeReturn,
  TouchOutsideOptions,
  TouchOutsideReason
} from './types';

/**
 * React Native has no document-level event API, so outside-touch detection on native needs a
 * root view that observes every touch. `<TouchOutsideProvider as={View}>` renders that root view
 * and uses `onTouchStartCapture` / `onTouchEndCapture` (which fire for every touch inside it,
 * without becoming the responder or blocking children). Each `TouchOutsideNative` /
 * `useTouchOutsideNative` layer marks touches that start inside it via its own
 * `onTouchStartCapture`; every other registered layer receives the touch as "outside".
 *
 * Nothing here imports `react-native`, so the web bundle never pulls it in: pass `View` via `as`.
 */

const NATIVE_TAP_MOVE_THRESHOLD = 10;

type NativeTrigger = 'touchstart' | 'touchend';

export interface NativeLayerRecord {
  id: LayerId;
  triggers: () => Set<NativeTrigger>;
  isEnabled: () => boolean;
  getStack: () => LayerStack | null;
  handle: (event: any, inside: boolean) => void;
}

interface Gesture {
  x: number;
  y: number;
  inside: Set<LayerId>;
}

export interface TouchOutsideRegistry {
  register(layer: NativeLayerRecord): () => void;
  markInside(id: LayerId): void;
}

const TouchOutsideContext = createContext<TouchOutsideRegistry | null>(null);

/** Chain of enclosing TouchOutsideNative layer ids (outermost first). */
export const NativeLayerAncestorsContext = createContext<readonly LayerId[]>([]);

interface NativeBatchEntry {
  id: LayerId;
  ancestors: readonly LayerId[];
}
const nativeCommitBatches = new WeakMap<LayerStack, NativeBatchEntry[]>();

// React runs child layout effects before parent ones on a simultaneous mount. Re-push nested
// layers registered in the same commit so descendants stay above their ancestors.
function pushNativeLayerOrdered(stack: LayerStack, id: LayerId, ancestors: readonly LayerId[]) {
  let batch = nativeCommitBatches.get(stack);
  if (!batch) {
    batch = [];
    nativeCommitBatches.set(stack, batch);
    Promise.resolve().then(() => {
      nativeCommitBatches.delete(stack);
    });
  }
  removeNativeBatchEntry(stack, id);
  stack.push(id);
  batch.push({ id, ancestors });
  const descendants = batch
    .filter((entry) => entry.id !== id && entry.ancestors.includes(id) && stack.getDepth(entry.id) > 0)
    .sort((a, b) => stack.getDepth(a.id) - stack.getDepth(b.id));
  for (const entry of descendants) {
    stack.remove(entry.id);
    stack.push(entry.id);
  }
}

function removeNativeBatchEntry(stack: LayerStack, id: LayerId) {
  const batch = nativeCommitBatches.get(stack);
  const idx = batch ? batch.findIndex((entry) => entry.id === id) : -1;
  if (batch && idx !== -1) {
    batch.splice(idx, 1);
  }
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function getTouchPoint(nativeEvent: any): { id: number; x: number; y: number } {
  const touch = nativeEvent?.changedTouches?.[0] ?? nativeEvent ?? {};
  return {
    id: typeof touch.identifier === 'number' ? touch.identifier : 0,
    x: typeof touch.pageX === 'number' ? touch.pageX : 0,
    y: typeof touch.pageY === 'number' ? touch.pageY : 0
  };
}

export interface TouchOutsideProviderProps {
  children?: React.ReactNode;
  /**
   * Host component to render as the touch-observing root. On React Native pass `View`
   * (`import { View } from 'react-native'`). Defaults to `'div'` on the web.
   */
  as?: React.ElementType;
  /** Style for the root view (e.g. `{ flex: 1 }` on React Native). */
  style?: any;
  /** Max movement (in points/px) between touch start and end for `touchend` taps (default 10). */
  tapMoveThreshold?: number;
  /** Extra props forwarded to the root view. */
  wrapperProps?: Record<string, any>;
}

/**
 * Root provider required for React Native outside-touch detection. Wrap your app (or the screen
 * that contains popovers) once: `<TouchOutsideProvider as={View} style={{ flex: 1 }}>`.
 */
export function TouchOutsideProvider({
  children,
  as,
  style,
  tapMoveThreshold = NATIVE_TAP_MOVE_THRESHOLD,
  wrapperProps = {}
}: TouchOutsideProviderProps): React.ReactElement {
  const layersRef = useRef(new Map<LayerId, NativeLayerRecord>());
  const gesturesRef = useRef(new Map<number, Gesture>());
  const currentGestureRef = useRef<Gesture | null>(null);
  const mountedRef = useRef(true);
  const thresholdRef = useRef(tapMoveThreshold);

  useIsomorphicLayoutEffect(() => {
    thresholdRef.current = tapMoveThreshold;
  });

  useEffect(() => {
    mountedRef.current = true;
    const gestures = gesturesRef.current;
    return () => {
      mountedRef.current = false;
      currentGestureRef.current = null;
      gestures.clear();
    };
  }, []);

  const registry = useMemo<TouchOutsideRegistry>(
    () => ({
      register(layer) {
        layersRef.current.set(layer.id, layer);
        return () => {
          layersRef.current.delete(layer.id);
        };
      },
      markInside(id) {
        currentGestureRef.current?.inside.add(id);
      }
    }),
    []
  );

  const dispatch = useCallback((trigger: NativeTrigger, gesture: Gesture, event: any) => {
    const handledStacks = new Set<LayerStack>();
    for (const layer of Array.from(layersRef.current.values())) {
      if (!layer.isEnabled() || !layer.triggers().has(trigger)) {
        continue;
      }
      const inside = gesture.inside.has(layer.id);
      const stack = layer.getStack();
      if (!inside && stack) {
        if (handledStacks.has(stack) || !stack.isTop(layer.id)) {
          continue;
        }
        handledStacks.add(stack);
      }
      layer.handle(event, inside);
    }
  }, []);

  const onTouchStartCapture = useCallback(
    (event: any) => {
      wrapperProps.onTouchStartCapture?.(event);
      event?.persist?.();
      const point = getTouchPoint(event?.nativeEvent);
      const gesture: Gesture = { x: point.x, y: point.y, inside: new Set() };
      gesturesRef.current.set(point.id, gesture);
      // Children's onTouchStartCapture handlers run synchronously after this one during the same
      // dispatch and mark the gesture as inside their layer. Evaluate once the dispatch is over.
      currentGestureRef.current = gesture;
      Promise.resolve().then(() => {
        if (currentGestureRef.current === gesture) {
          currentGestureRef.current = null;
        }
        if (!mountedRef.current) {
          return;
        }
        dispatch('touchstart', gesture, event);
      });
    },
    [dispatch, wrapperProps.onTouchStartCapture]
  );

  const onTouchEndCapture = useCallback(
    (event: any) => {
      wrapperProps.onTouchEndCapture?.(event);
      event?.persist?.();
      const point = getTouchPoint(event?.nativeEvent);
      const gesture = gesturesRef.current.get(point.id);
      gesturesRef.current.delete(point.id);
      if (!gesture) {
        return;
      }
      const dx = point.x - gesture.x;
      const dy = point.y - gesture.y;
      const threshold = thresholdRef.current;
      if (dx * dx + dy * dy > threshold * threshold) {
        return;
      }
      dispatch('touchend', gesture, event);
    },
    [dispatch, wrapperProps.onTouchEndCapture]
  );

  const onTouchCancelCapture = useCallback(
    (event: any) => {
      wrapperProps.onTouchCancelCapture?.(event);
      const point = getTouchPoint(event?.nativeEvent);
      gesturesRef.current.delete(point.id);
    },
    [wrapperProps.onTouchCancelCapture]
  );

  let component = as;
  if (!component) {
    if (isReactNative()) {
      devWarn(
        'provider-as',
        '<TouchOutsideProvider> needs a host view on React Native: pass `as={View}` from react-native.'
      );
      return React.createElement(TouchOutsideContext.Provider, { value: null }, children);
    }
    component = 'div';
  }

  return React.createElement(
    TouchOutsideContext.Provider,
    { value: registry },
    React.createElement(
      component,
      {
        ...wrapperProps,
        style,
        onTouchStartCapture,
        onTouchEndCapture,
        onTouchCancelCapture
      },
      children
    )
  );
}

function toNativeTriggers(
  eventType: TouchOutsideEventType | TouchOutsideEventType[] | undefined
): Set<NativeTrigger> {
  const list = eventType === undefined ? ['touchstart'] : Array.isArray(eventType) ? eventType : [eventType];
  const triggers = new Set<NativeTrigger>();
  for (const type of list) {
    if (type === 'touchstart' || type === 'pointerdown' || type === 'mousedown') {
      triggers.add('touchstart');
    } else {
      // 'touchend' | 'click' | 'mouseup' => tap semantics (movement-thresholded touch end)
      triggers.add('touchend');
    }
  }
  return triggers;
}

export interface NativeLayerOptions {
  enabled: boolean;
  eventType?: TouchOutsideEventType | TouchOutsideEventType[];
  stack?: boolean | LayerStack;
  debounceMs?: number;
  ignoreEvents?: (event: any) => boolean;
  onOutside?: (event: any, reason: TouchOutsideReason) => void;
  onInside?: (event: any) => void;
}

export interface NativeLayerResult {
  id: LayerId;
  isInside: boolean;
  isOutside: boolean;
  touchProps: { onTouchStartCapture: (event: any) => void };
}

/**
 * Internal: registers a native layer with the nearest TouchOutsideProvider.
 */
export function useNativeLayer(
  callback: (event: any, reason: TouchOutsideReason) => void,
  options: NativeLayerOptions
): NativeLayerResult {
  const { enabled, eventType, stack, debounceMs = 0, ignoreEvents, onOutside, onInside } = options;
  const registry = useContext(TouchOutsideContext);
  const ancestors = useContext(NativeLayerAncestorsContext);
  const [id] = useState<symbol>(() => Symbol('touch-outside-native-layer'));
  const [state, setState] = useState({ isInside: false, isOutside: false });

  const activeStack = resolveLayerStack(stack);

  const callbackRef = useRef(callback);
  const onOutsideRef = useRef(onOutside);
  const onInsideRef = useRef(onInside);
  const ignoreEventsRef = useRef(ignoreEvents);
  const enabledRef = useRef(enabled);
  const stackRef = useRef(activeStack);

  const eventKey = Array.isArray(eventType) ? eventType.join(',') : String(eventType);
  const triggers = useMemo(() => toNativeTriggers(eventType), [eventKey]);
  const triggersRef = useRef(triggers);

  useIsomorphicLayoutEffect(() => {
    callbackRef.current = callback;
    onOutsideRef.current = onOutside;
    onInsideRef.current = onInside;
    ignoreEventsRef.current = ignoreEvents;
    enabledRef.current = enabled;
    stackRef.current = activeStack;
    triggersRef.current = triggers;
  });

  const invokeOutside = useMemo(() => {
    const run = (event: any, reason: TouchOutsideReason) => {
      callbackRef.current(event, reason);
      onOutsideRef.current?.(event, reason);
    };
    return debounceMs > 0 ? debounce(run, debounceMs) : run;
  }, [debounceMs]);

  useEffect(
    () => () => {
      if ('cancel' in invokeOutside && typeof invokeOutside.cancel === 'function') {
        invokeOutside.cancel();
      }
    },
    [invokeOutside, enabled]
  );

  useIsomorphicLayoutEffect(() => {
    if (!enabled || !activeStack) {
      return;
    }
    pushNativeLayerOrdered(activeStack, id, ancestors);
    return () => {
      removeNativeBatchEntry(activeStack, id);
      activeStack.remove(id);
    };
  }, [enabled, activeStack, id, ancestors]);

  useEffect(() => {
    if (!registry) {
      if (enabled && isReactNative()) {
        devWarn(
          'missing-provider',
          'useTouchOutsideNative / TouchOutsideNative require a <TouchOutsideProvider as={View}> ' +
            'at the root of your app. React Native has no global touch event API, so outside ' +
            'touches cannot be detected without it.'
        );
      }
      return;
    }
    return registry.register({
      id,
      triggers: () => triggersRef.current,
      isEnabled: () => enabledRef.current,
      getStack: () => stackRef.current,
      handle: (event, inside) => {
        if (ignoreEventsRef.current?.(event)) {
          return;
        }
        if (inside) {
          setState((prev) =>
            prev.isInside && !prev.isOutside ? prev : { isInside: true, isOutside: false }
          );
          onInsideRef.current?.(event);
        } else {
          setState((prev) =>
            !prev.isInside && prev.isOutside ? prev : { isInside: false, isOutside: true }
          );
          invokeOutside(event, 'native');
        }
      }
    });
  }, [registry, id, invokeOutside, enabled]);

  const onTouchStartCapture = useCallback(
    (_event: any) => {
      registry?.markInside(id);
    },
    [registry, id]
  );

  const touchProps = useMemo(() => ({ onTouchStartCapture }), [onTouchStartCapture]);

  return { id, isInside: state.isInside, isOutside: state.isOutside, touchProps };
}



/**
 * React Native flavour of `useTouchOutside`.
 *
 * - On React Native it requires a `<TouchOutsideProvider as={View}>` at the app root and
 *   `{...touchProps}` spread on the monitored view (`ref` alone is not enough on native).
 * - On the web (incl. react-native-web) it behaves like `useTouchOutside` with
 *   `eventType: 'touchstart'` by default.
 */
export function useTouchOutsideNative(
  callback: (event: any, reason: TouchOutsideReason) => void,
  options: TouchOutsideNativeOptions | TouchOutsideOptions = {}
): TouchOutsideNativeReturn {
  const native = isReactNative();
  const enabled = options.enabled ?? true;
  const eventType = options.eventType ?? 'touchstart';

  const web = useTouchOutside<any>(callback, {
    ...options,
    eventType,
    enabled: enabled && !native
  });

  const nativeLayer = useNativeLayer(callback, {
    enabled: enabled && native,
    eventType,
    stack: options.stack,
    debounceMs: options.debounceMs,
    ignoreEvents: options.ignoreEvents,
    onOutside: options.onOutside,
    onInside: options.onInside
  });

  if (native) {
    return {
      ref: web.ref,
      isInside: nativeLayer.isInside,
      isOutside: nativeLayer.isOutside,
      touchProps: nativeLayer.touchProps
    };
  }
  return { ...web, touchProps: nativeLayer.touchProps };
}
