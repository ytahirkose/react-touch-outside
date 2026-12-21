export { useTouchOutside, useDismissableLayer, TAP_MOVE_THRESHOLD_PX } from './useTouchOutside';
export { useTouchOutsideNative, TouchOutsideProvider } from './native';
export type { TouchOutsideProviderProps } from './native';
export { TouchOutside, TouchOutsideNative } from './TouchOutside';
export { createLayerStack, defaultLayerStack } from './layerStack';
export type { LayerStack, LayerId } from './layerStack';
export type {
  TouchOutsideEventType,
  TouchOutsideReason,
  TouchOutsideCallback,
  TouchOutsideOptions,
  UseTouchOutsideOptions,
  DismissableLayerReturn,
  TouchOutsideReturn,
  TouchOutsideHook,
  TouchOutsideNativeOptions,
  TouchOutsideNativeReturn,
  TouchOutsideProps,
  TouchOutsideRef,
  TouchOutsideNativeProps
} from './types';
export {
  BRANCH_ATTRIBUTE,
  isReactNative,
  isWeb,
  isDomNode,
  isDomElement,
  debounce,
  containsElement,
  isElementIgnored,
  isTargetIgnored,
  isScrollbarEvent,
  getDefaultEventType
} from './utils';

import { useTouchOutside } from './useTouchOutside';
export default useTouchOutside;
