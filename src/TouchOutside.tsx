import React, { forwardRef, useImperativeHandle } from 'react';
import { useTouchOutside } from './useTouchOutside';
import type { TouchOutsideProps, TouchOutsideRef, TouchOutsideNativeProps } from './types';

/**
 * A declarative component wrapper for touch/click outside detection.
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
      (event) => onOutside?.(event),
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

    return React.createElement(
      as,
      {
        ref: elementRef,
        className,
        style,
        ...wrapperProps
      },
      children
    );
  }
);

TouchOutside.displayName = 'TouchOutside';

/**
 * React Native specific TouchOutside component
 */
export const TouchOutsideNative = forwardRef<TouchOutsideRef, TouchOutsideNativeProps>(
  (
    {
      children,
      style,
      as = 'View' as any,
      wrapperProps = {},
      onOutside,
      onInside,
      ...options
    },
    ref
  ) => {
    const { ref: elementRef, isInside, isOutside } = useTouchOutside<any>(
      (event) => onOutside?.(event),
      {
        ...options,
        eventType: 'touchstart',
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

    return React.createElement(
      as,
      {
        ref: elementRef,
        style,
        ...wrapperProps
      },
      children
    );
  }
);

TouchOutsideNative.displayName = 'TouchOutsideNative';
