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

export interface TouchOutsideOptions {
  /** Whether the hook is enabled (default: true) */
  enabled?: boolean;
  /** Event type(s) to listen for ('click' on web, 'touchstart' on React Native by default) */
  eventType?: TouchOutsideEventType | TouchOutsideEventType[];
  /** Whether to capture events during the capture phase */
  capture?: boolean;
  /** Whether to stop propagation when outside is detected */
  stopPropagation?: boolean;
  /** Optional extra callback for outside touches */
  onOutside?: (event: Event) => void;
  /** Optional callback for inside touches */
  onInside?: (event: Event) => void;
  /** Debounce delay in milliseconds */
  debounceMs?: number;
  /** Element refs to treat as inside / ignore when clicked */
  ignoreRefs?: Array<RefObject<HTMLElement | null>>;
  /** CSS selector for elements that should be ignored on outside click */
  ignoreSelector?: string;
  /** Optional predicate to ignore specific events from triggering outside callbacks */
  ignoreEvents?: (event: Event) => boolean;
  /** Detect clicks/focus moving into external <iframe> elements via window blur (default: false) */
  detectIframe?: boolean;
  /** Trigger the outside callback when the Escape key is pressed (default: false) */
  detectEscapeKey?: boolean;
  /** Ergonomic alias for `detectEscapeKey` (overrides `detectEscapeKey` when provided) */
  enableEscape?: boolean;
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
    callback: (event: Event) => void,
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
