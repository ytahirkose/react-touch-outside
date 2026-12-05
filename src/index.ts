export {
  useTouchOutside,
  useTouchOutsideNative,
  useDismissableLayer
} from './useTouchOutside';
export { TouchOutside, TouchOutsideNative } from './TouchOutside';
export { createLayerStack, defaultLayerStack } from './layerStack';
export type { LayerStack, LayerId } from './layerStack';
export type {
  TouchOutsideEventType,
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
  isReactNative,
  isWeb,
  debounce,
  containsElement,
  isTargetIgnored,
  getDefaultEventType
} from './utils';

import { useTouchOutside } from './useTouchOutside';
export default useTouchOutside;
