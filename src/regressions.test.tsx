import React, { useRef } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import {
  useTouchOutside,
  useDismissableLayer,
  useTouchOutsideNative,
  TouchOutside,
  TouchOutsideNative,
  TouchOutsideProvider,
  createLayerStack
} from './index';

function touchAt(x: number, y: number, identifier = 0) {
  return { identifier, clientX: x, clientY: y, pageX: x, pageY: y };
}

function Harness({
  onOutside,
  options
}: {
  onOutside: (e: Event) => void;
  options?: Parameters<typeof useTouchOutside>[1];
}) {
  const { ref } = useTouchOutside<HTMLDivElement>(onOutside, options);
  return (
    <div>
      <div ref={ref} data-testid="inside">
        Inside
      </div>
      <div data-testid="outside">Outside</div>
      <button data-testid="ignored-a" className="ignore-a">
        A
      </button>
      <button data-testid="ignored-b" className="ignore-b">
        B
      </button>
    </div>
  );
}

describe('regressions (unreleased fixes)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('mobile tap detection for click mode', () => {
    it('does not dismiss on touchstart alone; dismisses on a tap and dedupes the ghost click', () => {
      const onOutside = vi.fn();
      render(<Harness onOutside={onOutside} />);
      const outside = screen.getByTestId('outside');

      fireEvent.touchStart(outside, { touches: [touchAt(10, 10)] });
      expect(onOutside).not.toHaveBeenCalled();

      fireEvent.touchEnd(outside, { touches: [], changedTouches: [touchAt(13, 12)] });
      expect(onOutside).toHaveBeenCalledTimes(1);

      fireEvent.click(outside);
      expect(onOutside).toHaveBeenCalledTimes(1);
    });

    it('does not dismiss when the touch turns into a scroll', () => {
      const onOutside = vi.fn();
      render(<Harness onOutside={onOutside} />);
      const outside = screen.getByTestId('outside');

      fireEvent.touchStart(outside, { touches: [touchAt(10, 10)] });
      fireEvent.touchMove(outside, { touches: [touchAt(10, 80)] });
      fireEvent.touchEnd(outside, { touches: [], changedTouches: [touchAt(10, 12)] });
      expect(onOutside).not.toHaveBeenCalled();

      fireEvent.touchStart(outside, { touches: [touchAt(10, 10)] });
      fireEvent.touchEnd(outside, { touches: [], changedTouches: [touchAt(10, 60)] });
      expect(onOutside).not.toHaveBeenCalled();
    });

    it('ignores cancelled touches', () => {
      const onOutside = vi.fn();
      render(<Harness onOutside={onOutside} />);
      const outside = screen.getByTestId('outside');

      fireEvent.touchStart(outside, { touches: [touchAt(10, 10)] });
      fireEvent.touchCancel(outside, { touches: [] });
      fireEvent.touchEnd(outside, { touches: [], changedTouches: [touchAt(10, 10)] });
      expect(onOutside).not.toHaveBeenCalled();
    });

    it('still dismisses immediately on touchstart when touchstart is requested explicitly', () => {
      const onOutside = vi.fn();
      render(<Harness onOutside={onOutside} options={{ eventType: ['click', 'touchstart'] }} />);
      const outside = screen.getByTestId('outside');

      fireEvent.touchStart(outside, { touches: [touchAt(10, 10)] });
      expect(onOutside).toHaveBeenCalledTimes(1);
      fireEvent.click(outside);
      expect(onOutside).toHaveBeenCalledTimes(1);
    });

    it('a tap inside never dismisses', () => {
      const onOutside = vi.fn();
      render(<Harness onOutside={onOutside} />);
      const inside = screen.getByTestId('inside');
      fireEvent.touchStart(inside, { touches: [touchAt(1, 1)] });
      fireEvent.touchEnd(inside, { touches: [], changedTouches: [touchAt(1, 1)] });
      fireEvent.click(inside);
      expect(onOutside).not.toHaveBeenCalled();
    });
  });

  describe('layer stack does not starve other listeners', () => {
    it('lets unrelated window click/keydown listeners run while only the top layer dismisses', () => {
      const stack = createLayerStack();
      const onOuter = vi.fn();
      const onInner = vi.fn();
      const windowClick = vi.fn();
      const docKeydown = vi.fn();

      function Layers() {
        const outerRef = useRef<HTMLDivElement | null>(null);
        const innerRef = useRef<HTMLDivElement | null>(null);
        useDismissableLayer(outerRef, onOuter, { stack });
        useDismissableLayer(innerRef, onInner, { stack });
        return (
          <div>
            <div data-testid="outside">Outside</div>
            <div ref={outerRef}>
              <div ref={innerRef}>Inner</div>
            </div>
          </div>
        );
      }

      render(<Layers />);
      window.addEventListener('click', windowClick);
      document.addEventListener('keydown', docKeydown);

      fireEvent.click(screen.getByTestId('outside'));
      expect(onInner).toHaveBeenCalledTimes(1);
      expect(onOuter).not.toHaveBeenCalled();
      expect(windowClick).toHaveBeenCalledTimes(1);

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onInner).toHaveBeenCalledTimes(2);
      expect(onOuter).not.toHaveBeenCalled();
      expect(docKeydown).toHaveBeenCalledTimes(1);

      window.removeEventListener('click', windowClick);
      document.removeEventListener('keydown', docKeydown);
    });
  });

  describe('detectIframe', () => {
    it('reads activeElement after the blur settles and cancels the pending check on unmount', () => {
      const onOutside = vi.fn();
      function IframeHarness() {
        const { ref } = useTouchOutside<HTMLDivElement>(onOutside, { detectIframe: true });
        return (
          <div>
            <div ref={ref}>Panel</div>
            <iframe data-testid="external" title="external" />
          </div>
        );
      }
      const { unmount } = render(<IframeHarness />);
      const iframe = screen.getByTestId('external');

      // activeElement only becomes the iframe after the blur event has been dispatched
      fireEvent.blur(window);
      Object.defineProperty(document, 'activeElement', { configurable: true, value: iframe });
      expect(onOutside).not.toHaveBeenCalled();
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).toHaveBeenCalledTimes(1);

      fireEvent.blur(window);
      unmount();
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).toHaveBeenCalledTimes(1);

      delete (document as { activeElement?: Element | null }).activeElement;
    });
  });

  describe('ignoreSelector', () => {
    it('uses the latest selector without re-attaching window listeners', () => {
      const onOutside = vi.fn();
      const addSpy = vi.spyOn(window, 'addEventListener');
      const { rerender } = render(
        <Harness onOutside={onOutside} options={{ ignoreSelector: '.ignore-a' }} />
      );
      const initialAdds = addSpy.mock.calls.filter((c) => c[0] !== 'error').length;

      rerender(<Harness onOutside={onOutside} options={{ ignoreSelector: '.ignore-b' }} />);
      expect(addSpy.mock.calls.filter((c) => c[0] !== 'error').length).toBe(initialAdds);

      fireEvent.click(screen.getByTestId('ignored-b'));
      expect(onOutside).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('ignored-a'));
      expect(onOutside).toHaveBeenCalledTimes(1);
    });
  });

  describe('TouchOutside wrapperProps.ref', () => {
    it('keeps outside detection working and forwards the node to wrapperProps.ref', () => {
      const onOutside = vi.fn();
      const userRef = React.createRef<HTMLDivElement>();
      render(
        <div>
          <TouchOutside onOutside={onOutside} wrapperProps={{ ref: userRef }}>
            <span data-testid="child">Child</span>
          </TouchOutside>
          <div data-testid="outside">Outside</div>
        </div>
      );
      expect(userRef.current).toBeInstanceOf(HTMLDivElement);
      fireEvent.click(screen.getByTestId('child'));
      expect(onOutside).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('outside'));
      expect(onOutside).toHaveBeenCalledTimes(1);
    });
  });

  describe('TouchOutsideNative on the web', () => {
    it('respects a user-provided eventType instead of forcing touchstart', () => {
      const onOutside = vi.fn();
      render(
        <div>
          <TouchOutsideNative eventType="mousedown" onOutside={onOutside}>
            <span>Child</span>
          </TouchOutsideNative>
          <div data-testid="outside">Outside</div>
        </div>
      );
      fireEvent.touchStart(screen.getByTestId('outside'), { touches: [touchAt(0, 0)] });
      expect(onOutside).not.toHaveBeenCalled();
      fireEvent.mouseDown(screen.getByTestId('outside'));
      expect(onOutside).toHaveBeenCalledTimes(1);
    });

    it('renders a div by default (not an invalid <view> element)', () => {
      const { container } = render(
        <TouchOutsideNative onOutside={() => {}}>
          <span>Child</span>
        </TouchOutsideNative>
      );
      expect(container.firstElementChild?.tagName).toBe('DIV');
    });
  });

  describe('React Native (TouchOutsideProvider)', () => {
    beforeEach(() => {
      Object.defineProperty(window.navigator, 'product', {
        value: 'ReactNative',
        configurable: true
      });
    });

    afterEach(() => {
      delete (window.navigator as { product?: string }).product;
    });

    const flush = async () => {
      await act(async () => {
        await Promise.resolve();
      });
    };

    it('detects outside touches via the provider and ignores touches inside the layer', async () => {
      const onOutside = vi.fn();
      const onInside = vi.fn();
      render(
        <TouchOutsideProvider as="div">
          <TouchOutsideNative as="div" onOutside={onOutside} onInside={onInside}>
            <span data-testid="inside">Inside</span>
          </TouchOutsideNative>
          <span data-testid="outside">Outside</span>
        </TouchOutsideProvider>
      );

      fireEvent.touchStart(screen.getByTestId('inside'), { changedTouches: [touchAt(1, 1)] });
      await flush();
      expect(onInside).toHaveBeenCalledTimes(1);
      expect(onOutside).not.toHaveBeenCalled();

      fireEvent.touchStart(screen.getByTestId('outside'), { changedTouches: [touchAt(50, 50)] });
      await flush();
      expect(onOutside).toHaveBeenCalledTimes(1);
    });

    it('supports the hook with touchProps and tap semantics for touchend', async () => {
      const onOutside = vi.fn();
      function HookLayer() {
        const { ref, touchProps, isOutside } = useTouchOutsideNative(onOutside, {
          eventType: 'touchend'
        });
        return (
          <div ref={ref} {...touchProps} data-testid="inside">
            {String(isOutside)}
          </div>
        );
      }
      render(
        <TouchOutsideProvider as="div">
          <HookLayer />
          <span data-testid="outside">Outside</span>
        </TouchOutsideProvider>
      );
      const outside = screen.getByTestId('outside');

      // A touch that becomes a scroll does not dismiss
      fireEvent.touchStart(outside, { changedTouches: [touchAt(10, 10)] });
      fireEvent.touchEnd(outside, { changedTouches: [touchAt(10, 90)] });
      await flush();
      expect(onOutside).not.toHaveBeenCalled();

      fireEvent.touchStart(outside, { changedTouches: [touchAt(10, 10)] });
      fireEvent.touchEnd(outside, { changedTouches: [touchAt(12, 11)] });
      await flush();
      expect(onOutside).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('inside')).toHaveTextContent('true');

      // Inside tap does not dismiss
      fireEvent.touchStart(screen.getByTestId('inside'), { changedTouches: [touchAt(1, 1)] });
      fireEvent.touchEnd(screen.getByTestId('inside'), { changedTouches: [touchAt(1, 1)] });
      await flush();
      expect(onOutside).toHaveBeenCalledTimes(1);
    });

    it('only dismisses the top nested native layer when stacked', async () => {
      const stack = createLayerStack();
      const onOuter = vi.fn();
      const onInner = vi.fn();
      render(
        <TouchOutsideProvider as="div">
          <TouchOutsideNative as="div" stack={stack} onOutside={onOuter}>
            <TouchOutsideNative as="div" stack={stack} onOutside={onInner}>
              <span data-testid="inner">Inner</span>
            </TouchOutsideNative>
            <span data-testid="outer-only">Outer</span>
          </TouchOutsideNative>
          <span data-testid="outside">Outside</span>
        </TouchOutsideProvider>
      );

      expect(stack.size()).toBe(2);
      fireEvent.touchStart(screen.getByTestId('outside'), { changedTouches: [touchAt(5, 5)] });
      await flush();
      expect(onInner).toHaveBeenCalledTimes(1);
      expect(onOuter).not.toHaveBeenCalled();

      // Touch inside the outer layer but outside the inner one dismisses only the inner layer
      fireEvent.touchStart(screen.getByTestId('outer-only'), { changedTouches: [touchAt(5, 5)] });
      await flush();
      expect(onInner).toHaveBeenCalledTimes(2);
      expect(onOuter).not.toHaveBeenCalled();
    });

    it('warns instead of failing silently when the provider or host component is missing', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      function HookOnly() {
        const { ref, touchProps } = useTouchOutsideNative(() => {});
        return <div ref={ref} {...touchProps} />;
      }
      render(<HookOnly />);
      render(
        <TouchOutsideNative onOutside={() => {}}>
          <span data-testid="unwrapped">Child</span>
        </TouchOutsideNative>
      );
      expect(screen.getByTestId('unwrapped')).toBeInTheDocument();
      const messages = warn.mock.calls.map((call) => String(call[0]));
      expect(messages.some((m) => m.includes('TouchOutsideProvider'))).toBe(true);
      expect(messages.some((m) => m.includes('as={View}'))).toBe(true);
    });
  });
});
