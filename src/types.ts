import type React from 'react';
import type { RefObject } from 'react';
import type { LayerStack } from './layerStack';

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

export interface TouchOutsideOptions {
  /** Whether the hook is enabled (default: true) */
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
  /** Coordinate dismissal across nested overlays (`true` uses `defaultLayerStack`, or pass a custom `LayerStack`) */
  stack?: boolean | LayerStack;
}

export type UseTouchOutsideOptions = TouchOutsideOptions;

export interface DismissableLayerReturn {
  /** Whether this layer is currently the topmost active layer in its stack */
  isTopLayer: boolean;
  /** 1-based depth in the layer stack (0 when inactive/unstacked) */
  depth: number;
}

export interface TouchOutsideReturn<T extends HTMLElement = HTMLDivElement> {
  /** Ref to attach to the element you want to monitor */
  ref: RefObject<T | null>;
  /** Whether the last interaction was inside the element */
  isInside: boolean;
  /** Whether the last interaction was outside the element */
  isOutside: boolean;
}

export interface TouchOutsideHook {
  <T extends HTMLElement = HTMLDivElement>(
    callback: (event: Event, reason: TouchOutsideReason) => void,
    options?: TouchOutsideOptions
  ): TouchOutsideReturn<T>;
}

// React Native specific types
export interface TouchOutsideNativeOptions extends Omit<TouchOutsideOptions, 'eventType'> {
  /** The event type to listen for on React Native */
  eventType?: 'touchstart' | 'touchend';
}

export interface TouchOutsideNativeReturn extends Omit<TouchOutsideReturn<any>, 'ref'> {
  /** Ref to attach to the React Native element you want to monitor */
  ref: RefObject<any>;
  /** Spread onto the monitored React Native view; marks touches that start inside it */
  touchProps: { onTouchStartCapture: (event: any) => void };
}

// Component props types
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

export interface TouchOutsideRef {
  /** The underlying element ref */
  element: HTMLElement | null;
  /** Whether the last interaction was inside */
  isInside: boolean;
  /** Whether the last interaction was outside */
  isOutside: boolean;
}

export interface TouchOutsideNativeProps extends Omit<TouchOutsideProps, 'as' | 'className' | 'style'> {
  /** React Native style object */
  style?: any;
  /**
   * Host component to render as. Required on React Native (pass `View` from 'react-native');
   * defaults to 'div' on the web.
   */
  as?: React.ElementType;
}
