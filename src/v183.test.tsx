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
