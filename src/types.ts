import type React from 'react';
import type { RefObject } from 'react';
import type { LayerStack } from './layerStack';

/** DOM event(s) that count as an outside interaction (`'click'` is the web default). */
export type TouchOutsideEventType =
  | 'pointerdown'
  | 'mousedown'
  | 'mouseup'
  | 'click'
  | 'touchstart'
  | 'touchend';

/**
 * Reason explaining what triggered an outside/dismiss callback.
 *
 * - `'pointer'`: web pointer, mouse, touch, or click event outside the layer
 * - `'escape'`: `Escape` key press (when `detectEscapeKey` / `enableEscape` is enabled)
 * - `'focus'`: focus moved outside the layer via `focusin` (when `detectFocusOutside` is enabled)
 * - `'iframe'`: focus moved into an external `<iframe>` via window `blur` (when `detectIframe` is enabled)
 * - `'native'`: touch event detected via React Native `TouchOutsideProvider`
 */
export type TouchOutsideReason = 'pointer' | 'escape' | 'focus' | 'iframe' | 'native';

/** Callback invoked when an outside interaction or dismiss trigger is detected. */
export type TouchOutsideCallback = (event: Event, reason: TouchOutsideReason) => void;

/** Options shared by `useTouchOutside`, `useDismissableLayer` and the `TouchOutside` component. */
export interface TouchOutsideOptions {
  /** Whether detection is active (default: `true`). Use `enabled: open` for overlays. */
  enabled?: boolean;
  /** Event type(s) to listen for ('click' on web, 'touchstart' on React Native by default) */
  eventType?: TouchOutsideEventType | TouchOutsideEventType[];
  /** Whether to capture events during the capture phase */
  capture?: boolean;
  /** Whether to stop propagation when outside is detected */
  stopPropagation?: boolean;
  /** Optional extra callback for outside interactions */
  onOutside?: (event: Event, reason: TouchOutsideReason) => void;
  /** Optional callback for inside interactions */
  onInside?: (event: Event) => void;
  /** Debounce delay in milliseconds */
  debounceMs?: number;
  /** Element refs to treat as inside / ignore when interacted with (any `Element`, incl. SVG) */
  ignoreRefs?: ReadonlyArray<RefObject<Element | null>>;
  /**
   * Additional element refs treated as part of the same logical layer (for example,
   * portaled submenus, popovers, toolbars, or multi-region panels).
   */
  branchRefs?: ReadonlyArray<RefObject<Element | null>>;
  /**
   * Alias for `branchRefs`. When both are provided, refs from both arrays are treated as inside.
   */
  additionalRefs?: ReadonlyArray<RefObject<Element | null>>;
  /** CSS selector for elements that should be ignored on outside interactions */
  ignoreSelector?: string;
  /** Optional predicate to ignore specific events from triggering outside callbacks */
  ignoreEvents?: (event: Event) => boolean;
  /** Detect clicks/focus moving into external <iframe> elements via window blur (default: false) */
  detectIframe?: boolean;
  /** Detect keyboard or programmatic focus moving outside the layer and its branches via `focusin` (default: false) */
  detectFocusOutside?: boolean;
  /** Trigger the outside callback when the Escape key is pressed (default: false) */
  detectEscapeKey?: boolean;
  /** Ergonomic alias for `detectEscapeKey` (overrides `detectEscapeKey` when provided) */
  enableEscape?: boolean;
  /**
   * Ignore mouse/pointer presses on a scrollbar (the page scrollbar or a nested scroll container's,
   * RTL-aware) so dragging a scrollbar never dismisses the layer (default: `true`).
   * Only affects `pointerdown` / `mousedown` / `mouseup` / `click`.
   */
  excludeScrollbar?: boolean;
  /**
   * Coordinate dismissal across nested overlays (`true` uses `defaultLayerStack`, or pass a custom
   * `LayerStack`). Create custom stacks once (module scope or `useState(() => createLayerStack())`),
   * never inline during render.
   */
  stack?: boolean | LayerStack;
  /**
   * Max finger travel in px between `touchstart` and `touchend` for a touch to count as a tap in
   * the default `'click'` mode (default: `TAP_MOVE_THRESHOLD_PX`, `10`). Larger values tolerate
   * shaky taps; smaller values make scroll gestures less likely to dismiss.
   */
  tapMoveThreshold?: number;
}

/** Alias of {@link TouchOutsideOptions}. */
export type UseTouchOutsideOptions = TouchOutsideOptions;

/** Return value of `useDismissableLayer`. */
export interface DismissableLayerReturn {
  /** Whether this layer is currently the topmost active layer in its stack */
  isTopLayer: boolean;
  /** 1-based depth in the layer stack (0 when inactive/unstacked) */
  depth: number;
}

/** Return value of `useTouchOutside` (`T` can be any `Element`, e.g. `SVGSVGElement`). */
export interface TouchOutsideReturn<T extends Element = HTMLDivElement> {
  /** Ref to attach to the element you want to monitor */
  ref: RefObject<T | null>;
  /** Whether the last interaction was inside the element */
  isInside: boolean;
  /** Whether the last interaction was outside the element */
  isOutside: boolean;
}

/** Call signature of `useTouchOutside` (useful for wrappers and mocks). */
export interface TouchOutsideHook {
  <T extends Element = HTMLDivElement>(
    callback: (event: Event, reason: TouchOutsideReason) => void,
    options?: TouchOutsideOptions
  ): TouchOutsideReturn<T>;
}

/** Options for `useTouchOutsideNative` / `TouchOutsideNative` (default `eventType: 'touchstart'`). */
export interface TouchOutsideNativeOptions extends Omit<TouchOutsideOptions, 'eventType'> {
  /** The event type to listen for on React Native */
  eventType?: 'touchstart' | 'touchend';
}

/** Return value of `useTouchOutsideNative`. */
export interface TouchOutsideNativeReturn extends Omit<TouchOutsideReturn<any>, 'ref'> {
  /** Ref to attach to the React Native element you want to monitor */
  ref: RefObject<any>;
  /** Spread onto the monitored React Native view; marks touches that start inside it */
  touchProps: { onTouchStartCapture: (event: any) => void };
}

/** Props of the `TouchOutside` component (all {@link TouchOutsideOptions} plus rendering props). */
export interface TouchOutsideProps extends TouchOutsideOptions {
  /** Children to render */
  children: React.ReactNode;
  /** CSS class name */
  className?: string;
  /** Inline styles */
  style?: React.CSSProperties;
  /** Element type or component to render as (default: 'div') */
  as?: React.ElementType;
  /** Additional props to pass to the wrapper element */
  wrapperProps?: Record<string, any>;
}

/** Imperative handle exposed by `TouchOutside` / `TouchOutsideNative` refs. */
export interface TouchOutsideRef {
  /** The underlying element ref */
  element: HTMLElement | null;
  /** Whether the last interaction was inside */
  isInside: boolean;
  /** Whether the last interaction was outside */
  isOutside: boolean;
}

/** Props of the `TouchOutsideNative` component. */
export interface TouchOutsideNativeProps extends Omit<TouchOutsideProps, 'as' | 'className' | 'style'> {
  /** React Native style object */
  style?: any;
  /**
   * Host component to render as. Required on React Native (pass `View` from 'react-native');
   * defaults to 'div' on the web.
   */
  as?: React.ElementType;
}
