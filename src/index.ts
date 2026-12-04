export { useTouchOutside, useTouchOutsideNative } from './useTouchOutside';
export { TouchOutside, TouchOutsideNative } from './TouchOutside';
export type {
  TouchOutsideEventType,
  TouchOutsideOptions,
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
