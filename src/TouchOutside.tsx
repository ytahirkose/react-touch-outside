import React, {
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  type Ref
} from 'react';
import { useTouchOutside } from './useTouchOutside';
import { NativeLayerAncestorsContext, useNativeLayer } from './native';
import { devWarn, isDev, isReactNative } from './utils';

function mergeRefs<T>(
  own: { current: T | null },
  user?: Ref<T>
): (node: T | null) => void | (() => void) {
  return (node) => {
    own.current = node;
    if (typeof user === 'function') {
      const cleanup = user(node);
      if (typeof cleanup === 'function') {
        return () => {
          own.current = null;
          cleanup();
        };
      }
    } else if (user && typeof user === 'object') {
      (user as { current: T | null }).current = node;
    }
  };
}
import type { TouchOutsideProps, TouchOutsideRef, TouchOutsideNativeProps } from './types';

// Bundlers replace the literal `process.env.NODE_ENV` (see `isDev` in ./utils).
declare const process: { env: { NODE_ENV?: string } };

/**
 * Development-only: the wrapper element must receive our ref, otherwise nothing is detected.
 * Happens with `as={Component}` when the component does not forward its ref to a DOM element.
 * Checked at the first user interaction (not at mount), so components that attach their DOM
 * later (lazy / Suspense inside `as`) do not trigger it.
 */
function useWarnIfRefNotAttached(
  elementRef: { current: unknown },
  enabled: boolean,
  componentName: string
): void {
  useEffect(() => {
    if (
      !enabled ||
      elementRef.current != null ||
      !isDev() ||
      // Web only: React Native defines `window` without `addEventListener`.
      isReactNative() ||
      typeof window === 'undefined' ||
      typeof window.addEventListener !== 'function'
    ) {
      return;
    }
    const check = () => {
      cleanup();
      if (elementRef.current == null) {
        try {
          if (process.env.NODE_ENV !== 'production') {
            devWarn(
              `unattached-ref:${componentName}`,
              `<${componentName}> has no DOM element attached, so outside interactions are not ` +
                'detected. When using `as={Component}`, the component must forward its ref ' +
                '(forwardRef, or the `ref` prop in React 19) to a DOM element. If it intentionally ' +
                'renders nothing, pass `enabled={false}` while it is hidden. (Ignore this if ' +
                'the component was still loading, e.g. a suspended lazy component.)'
            );
          }
        } catch {
          // No `process` / `process.env` (unbundled ESM): stay silent.
        }
      }
    };
    const cleanup = () => {
      window.removeEventListener('pointerdown', check, true);
      window.removeEventListener('keydown', check, true);
    };
    window.addEventListener('pointerdown', check, true);
    window.addEventListener('keydown', check, true);
    return cleanup;
  }, [elementRef, enabled, componentName]);
}

/**
 * Declarative wrapper around {@link useTouchOutside}: renders `as` (default `'div'`) and calls
 * `onOutside(event, reason)` for outside interactions. Accepts every {@link TouchOutsideOptions}
 * as a prop; the forwarded ref exposes `{ element, isInside, isOutside }`.
 *
 * @example
 * ```tsx
 * <TouchOutside onOutside={() => setOpen(false)} detectEscapeKey stack>
 *   <Menu />
 * </TouchOutside>
 * ```
 */
export const TouchOutside = forwardRef<TouchOutsideRef, TouchOutsideProps>(
  (
    {
      children,
      className,
      style,
      as = 'div',
      wrapperProps = {},
      onOutside,
      onInside,
      ...options
    },
    ref
  ) => {
    const { ref: elementRef, isInside, isOutside } = useTouchOutside<HTMLElement>(
      (event, reason) => onOutside?.(event, reason),
      {
        ...options,
        onInside
      }
    );

    useImperativeHandle(
      ref,
      () => ({
        get element() {
          return elementRef.current;
        },
        isInside,
        isOutside
      }),
      [elementRef, isInside, isOutside]
    );

    useWarnIfRefNotAttached(elementRef, options.enabled ?? true, 'TouchOutside');

    const userRef = wrapperProps.ref;
    const mergedRef = useMemo(() => mergeRefs(elementRef, userRef), [elementRef, userRef]);

    return React.createElement(
      as,
      {
        className,
        style,
        ...wrapperProps,
        // Our ref must always be attached (wrapperProps.ref used to silently replace it).
        ref: mergedRef
      },
      children
    );
  }
);

TouchOutside.displayName = 'TouchOutside';

/**
 * React Native flavour of `TouchOutside`.
 *
 * On React Native it must be rendered inside a `<TouchOutsideProvider as={View}>` and given a host
 * component via `as` (e.g. `as={View}`); without `as` it renders its children unwrapped, disables
 * detection and logs a development warning. On the web it renders `as` (default `'div'`) and
 * behaves like `TouchOutside` with `eventType: 'touchstart'` unless another `eventType` is given.
 */
export const TouchOutsideNative = forwardRef<TouchOutsideRef, TouchOutsideNativeProps>(
  ({ children, style, as, wrapperProps = {}, onOutside, onInside, ...options }, ref) => {
    const native = isReactNative();
    const missingNativeHost = native && !as;
    const ancestors = useContext(NativeLayerAncestorsContext);

    const enabled = (options.enabled ?? true) && !missingNativeHost;
    const eventType = options.eventType ?? 'touchstart';

    const web = useTouchOutside<any>((event, reason) => onOutside?.(event, reason), {
      ...options,
      eventType,
      onInside,
      enabled: enabled && !native
    });

    const nativeLayer = useNativeLayer((event, reason) => onOutside?.(event, reason), {
      enabled: enabled && native,
      eventType,
      stack: options.stack,
      debounceMs: options.debounceMs,
      ignoreEvents: options.ignoreEvents,
      onInside
    });

    const isInside = native ? nativeLayer.isInside : web.isInside;
    const isOutside = native ? nativeLayer.isOutside : web.isOutside;
    const elementRef = web.ref;

    useImperativeHandle(
      ref,
      () => ({
        get element() {
          return elementRef.current;
        },
        isInside,
        isOutside
      }),
      [elementRef, isInside, isOutside]
    );

    useWarnIfRefNotAttached(elementRef, enabled && !native, 'TouchOutsideNative');

    const childAncestors = useMemo(
      () => [...ancestors, nativeLayer.id],
      [ancestors, nativeLayer.id]
    );

    const userRef = wrapperProps.ref;
    const mergedRef = useMemo(() => mergeRefs(elementRef, userRef), [elementRef, userRef]);

    if (missingNativeHost) {
      try {
        if (process.env.NODE_ENV !== 'production') {
          devWarn(
            'native-as',
            '<TouchOutsideNative> needs a host component on React Native: pass `as={View}` ' +
              "(import { View } from 'react-native'). Outside detection is disabled until then."
          );
        }
      } catch {
        // No `process` / `process.env` (unbundled ESM): stay silent.
      }
      return React.createElement(React.Fragment, null, children);
    }

    const userTouchStartCapture = wrapperProps.onTouchStartCapture;
    const markInside = nativeLayer.touchProps.onTouchStartCapture;

    return React.createElement(
      NativeLayerAncestorsContext.Provider,
      { value: childAncestors },
      React.createElement(
        as ?? 'div',
        {
          style,
          ...wrapperProps,
          ref: mergedRef,
          onTouchStartCapture: (event: any) => {
            markInside(event);
            userTouchStartCapture?.(event);
          }
        },
        children
      )
    );
  }
);

TouchOutsideNative.displayName = 'TouchOutsideNative';
