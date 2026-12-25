import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React, { StrictMode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTouchOutside } from './index';

afterEach(cleanup);

/** jsdom implements `window.event`, like browsers. */
function Modal({ eventType, always }: { eventType?: any; always?: boolean }) {
  const [open, setOpen] = useState(false);
  const { ref } = useTouchOutside<HTMLDivElement>(() => setOpen(false), { enabled: always || open, eventType });
  const trigger = eventType === 'mousedown' ? { onMouseDown: () => setOpen(true) } : { onClick: () => setOpen(true) };
  return (
    <>
      <button {...trigger}>open</button>
      {open && <div ref={ref}>layer</div>}
    </>
  );
}

describe('1.8.3: the event that opened the layer does not dismiss it', () => {
  it.each([
    ['click', false],
    ['click', true],
    ['mousedown', false],
    ['mousedown', true]
  ])('%s, StrictMode: %s', (eventType, strict) => {
    const ui = <Modal eventType={eventType} />;
    render(strict ? <StrictMode>{ui}</StrictMode> : ui);
    const press = (el: Element) => (eventType === 'click' ? fireEvent.click(el) : fireEvent.mouseDown(el));
    for (let i = 0; i < 2; i++) {
      press(screen.getByText('open'));
      expect(screen.queryByText('layer')).not.toBeNull();
      press(document.body);
      expect(screen.queryByText('layer')).toBeNull();
    }
  });

  it('an option that changes during an outside click does not swallow that click', () => {
    const onOutside = vi.fn();
    const App = () => {
      const [stop, setStop] = useState(false);
      const { ref } = useTouchOutside<HTMLDivElement>(onOutside, { stopPropagation: stop });
      return (
        <>
          <button onClick={() => setStop((v) => !v)}>other</button>
          <div ref={ref}>layer</div>
        </>
      );
    };
    render(<App />);
    fireEvent.click(screen.getByText('other'));
    expect(onOutside).toHaveBeenCalledTimes(1);
  });
});

describe('1.8.3: mouse events after a long touch', () => {
  it.each([20, 560, 3000])('held for %i ms: fires once', (ms) => {
    vi.useFakeTimers();
    try {
      const onOutside = vi.fn();
      const App = () => {
        const { ref } = useTouchOutside<HTMLDivElement>(onOutside, { eventType: ['mousedown', 'touchstart'] });
        return <div ref={ref}>layer</div>;
      };
      render(<App />);
      const touch = { touches: [{ clientX: 1, clientY: 1 }], changedTouches: [{ clientX: 1, clientY: 1 }] } as any;
      fireEvent.touchStart(document.body, touch);
      act(() => void vi.advanceTimersByTime(ms));
      fireEvent.touchEnd(document.body, { ...touch, touches: [] });
      fireEvent.mouseDown(document.body);
      expect(onOutside).toHaveBeenCalledTimes(1);
      act(() => void vi.advanceTimersByTime(1000));
      fireEvent.mouseDown(document.body);
      expect(onOutside).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('review fixes: RTL scrollbar border, native mixed triggers, openingEventRef reset', () => {
  it('subtracts left and right border widths from RTL container scrollbar width', async () => {
    const { isScrollbarEvent } = await import('./utils');
    const div = document.createElement('div');
    div.style.direction = 'rtl';
    div.style.borderLeftWidth = '10px';
    div.style.borderRightWidth = '10px';
    document.body.appendChild(div);
    Object.defineProperty(div, 'offsetWidth', { configurable: true, value: 220 });
    Object.defineProperty(div, 'clientWidth', { configurable: true, value: 200 });
    Object.defineProperty(div, 'clientHeight', { configurable: true, value: 100 });
    Object.defineProperty(div, 'scrollHeight', { configurable: true, value: 300 });
    Object.defineProperty(div, 'scrollWidth', { configurable: true, value: 200 });
    try {
      // offsetWidth - clientWidth - borders = 0, so a click at offsetX=5 is content, not scrollbar
      const ev = { target: div, offsetX: 5, offsetY: 10 } as unknown as MouseEvent;
      expect(isScrollbarEvent(ev)).toBe(false);
    } finally {
      div.remove();
    }
  });

  it('TouchOutsideProvider does not dismiss two stacked layers on one tap with mixed triggers', async () => {
    const { TouchOutsideProvider, useTouchOutsideNative } = await import('./native');
    const { createLayerStack } = await import('./layerStack');
    const stack = createLayerStack();
    const onInner = vi.fn();
    const onOuter = vi.fn();
    function Inner() {
      const { ref } = useTouchOutsideNative<HTMLDivElement>(onInner, {
        eventType: 'touchstart',
        stack
      });
      return <div ref={ref} data-testid="inner" />;
    }
    function Outer() {
      const { ref } = useTouchOutsideNative<HTMLDivElement>(onOuter, {
        eventType: 'touchend',
        stack
      });
      return (
        <div ref={ref} data-testid="outer">
          <Inner />
        </div>
      );
    }
    const { getByTestId } = render(
      <TouchOutsideProvider wrapperProps={{ 'data-testid': 'root' }}>
        <Outer />
      </TouchOutsideProvider>
    );
    const root = getByTestId('root');
    const touchEvent = (type: string) => ({
      nativeEvent: { identifier: 1, pageX: 0, pageY: 0, touches: [{ identifier: 1, pageX: 0, pageY: 0 }], changedTouches: [{ identifier: 1, pageX: 0, pageY: 0 }] },
      persist() {},
      type
    });
    await act(async () => {
      fireEvent.touchStart(root, touchEvent('touchstart'));
      await Promise.resolve();
      fireEvent.touchEnd(root, touchEvent('touchend'));
    });
    expect(onInner).toHaveBeenCalledTimes(1);
    expect(onOuter).toHaveBeenCalledTimes(0);
  });

  it('clears openingEventRef when disabled and once the dispatch is over so a reused event object dismisses', async () => {
    const onOutside = vi.fn();
    function Controlled({ enabled }: { enabled: boolean }) {
      const { ref } = useTouchOutside<HTMLDivElement>(onOutside, { enabled, eventType: 'click' });
      return <div ref={ref}>layer</div>;
    }

    const reused = new MouseEvent('click', { bubbles: true });
    const origEvent = Object.getOwnPropertyDescriptor(window, 'event');
    const setWindowEvent = (ev: Event | undefined) => {
      Object.defineProperty(window, 'event', { configurable: true, get: () => ev });
    };

    try {
      setWindowEvent(reused);
      const { rerender } = render(<Controlled enabled={true} />);
      // Still same synchronous turn as activation: opening event is ignored
      window.dispatchEvent(reused);
      expect(onOutside).toHaveBeenCalledTimes(0);

      // Disabling clears openingEventRef; re-enabling without window.event lets reused dismiss
      rerender(<Controlled enabled={false} />);
      setWindowEvent(undefined);
      rerender(<Controlled enabled={true} />);
      window.dispatchEvent(reused);
      expect(onOutside).toHaveBeenCalledTimes(1);

      // The next task also releases openingEventRef even without disabling
      rerender(<Controlled enabled={false} />);
      setWindowEvent(reused);
      rerender(<Controlled enabled={true} />);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      setWindowEvent(undefined);
      window.dispatchEvent(reused);
      expect(onOutside).toHaveBeenCalledTimes(2);
    } finally {
      if (origEvent) {
        Object.defineProperty(window, 'event', origEvent);
      } else {
        delete (window as unknown as Record<string, unknown>).event;
      }
    }
  });
});
