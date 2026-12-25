import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { flushSync } from 'react-dom';
import React, { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDismissableLayer, useTouchOutside } from './index';
import type { TouchOutsideOptions } from './types';

/**
 * jsdom differs from browsers in one way that matters here: browsers run microtasks between two
 * listeners of the same (user-generated) event, so React has rendered and run effects, and pending
 * promises have settled, before that event reaches `window`. `openDuring` reproduces that order.
 */
const originalEvent = Object.getOwnPropertyDescriptor(window, 'event');

function setWindowEvent(event: Event | undefined) {
  Object.defineProperty(window, 'event', { configurable: true, get: () => event });
}

afterEach(() => {
  cleanup();
  if (originalEvent) Object.defineProperty(window, 'event', originalEvent);
  else delete (window as unknown as Record<string, unknown>).event;
});

function Layer({ enabled, onOutside, ...options }: TouchOutsideOptions & { onOutside: any }) {
  const { ref } = useTouchOutside<HTMLDivElement>(onOutside, { enabled, ...options });
  return <div ref={ref}>layer</div>;
}

/** Dispatches `event` on `target`; `open` runs mid-dispatch, then the event goes on to `window`. */
async function openDuring(event: Event, target: Element, open: () => void) {
  let path: EventTarget[] = [];
  const stop = (e: Event) => {
    path = e.composedPath();
    e.stopPropagation();
  };
  target.addEventListener(event.type, stop, { once: true });
  target.dispatchEvent(event);
  Object.defineProperty(event, 'composedPath', { configurable: true, value: () => path });
  Object.defineProperty(event, 'target', { configurable: true, value: target });
  setWindowEvent(event);
  act(open);
  // Microtasks only: an async `act` would also wait for a task.
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
  const receiver: EventTarget = /^(key|focus)/.test(event.type) ? document : window;
  act(() => void receiver.dispatchEvent(event));
  setWindowEvent(undefined);
}

const nextTask = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
const mouse = (type: string, detail = 1, init: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, detail, ...init });

async function setup(options: TouchOutsideOptions, opening: Event) {
  const onOutside = vi.fn();
  const ui = (enabled: boolean) => (
    <>
      <button>trigger</button>
      <Layer enabled={enabled} onOutside={onOutside} {...options} />
    </>
  );
  const { rerender } = render(ui(false));
  const trigger = screen.getByText('trigger');
  await openDuring(opening, trigger, () => rerender(ui(true)));
  return { onOutside, trigger };
}

describe('the gesture that opens a layer does not dismiss it (browser event order)', () => {
  it('click: ignored even though microtasks run before it reaches window', async () => {
    const { onOutside } = await setup({}, mouse('click'));
    expect(onOutside).not.toHaveBeenCalled();
    await nextTask();
    fireEvent.click(document.body);
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it.each(['pointerdown', 'mousedown', 'pointerup', 'focusin'])(
    '%s: the click that ends the same press is ignored, the next press dismisses',
    async (type) => {
      const { onOutside, trigger } = await setup({}, mouse(type));
      await nextTask();
      fireEvent(trigger, mouse('mouseup'));
      fireEvent(trigger, mouse('click'));
      expect(onOutside).not.toHaveBeenCalled();
      fireEvent(document.body, mouse('pointerdown'));
      fireEvent(document.body, mouse('click'));
      expect(onOutside).toHaveBeenCalledTimes(1);
    }
  );

  it('pointerdown: the touchend of the same tap is ignored, the next tap dismisses', async () => {
    const { onOutside, trigger } = await setup({}, mouse('pointerdown'));
    const point = { clientX: 1, clientY: 1 };
    const tap = (el: Element) => {
      fireEvent.touchStart(el, { touches: [point], changedTouches: [point] });
      fireEvent.touchEnd(el, { touches: [], changedTouches: [point] });
    };
    tap(trigger);
    expect(onOutside).not.toHaveBeenCalled();
    fireEvent(document.body, mouse('pointerdown'));
    tap(document.body);
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it('focus: the opening focusin does not count as focus outside, a later one does', async () => {
    const { onOutside, trigger } = await setup(
      { detectFocusOutside: true },
      new FocusEvent('focusin', { bubbles: true })
    );
    expect(onOutside).not.toHaveBeenCalled();
    await nextTask();
    fireEvent.keyDown(trigger, { key: 'Tab' });
    fireEvent.focusIn(trigger);
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it('Escape: the key press that opened a confirm layer does not close it', async () => {
    const { onOutside } = await setup(
      { detectEscapeKey: true },
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(onOutside).not.toHaveBeenCalled();
    await nextTask();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  const Activity = (React as unknown as { Activity?: React.ElementType }).Activity;
  it.runIf(Activity)('<Activity>: the click that shows a hidden layer does not dismiss it', async () => {
    const onOutside = vi.fn();
    const A = Activity as React.ElementType;
    const ui = (open: boolean) => (
      <>
        <button>trigger</button>
        <A mode={open ? 'visible' : 'hidden'}>
          <Layer onOutside={onOutside} />
        </A>
      </>
    );
    const { rerender } = render(ui(true));
    rerender(ui(false));
    await openDuring(mouse('click'), screen.getByText('trigger'), () => rerender(ui(true)));
    expect(onOutside).not.toHaveBeenCalled();
    await nextTask();
    fireEvent.click(document.body);
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it('shadow root (no window.event): the opening click is ignored', () => {
    const onOutside = vi.fn();
    const host = document.body.appendChild(document.createElement('div'));
    const container = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    const early = mouse('click');
    // Browsers use the `performance.now()` clock for `timeStamp`; jsdom uses `Date.now()`.
    Object.defineProperty(early, 'timeStamp', { value: document.defaultView!.performance.now() });
    setWindowEvent(undefined);
    render(<Layer onOutside={onOutside} />, { container });
    fireEvent(window, early);
    expect(onOutside).not.toHaveBeenCalled();
    fireEvent(document.body, mouse('click'));
    expect(onOutside).toHaveBeenCalledTimes(1);
    host.remove();
  });
});

describe('one press dismisses at most one stacked layer', () => {
  function Stacked({ onParent, childType }: { onParent: () => void; childType?: any }) {
    const [childOpen, setChildOpen] = useState(true);
    const parentRef = useRef<HTMLDivElement>(null);
    const childRef = useRef<HTMLDivElement>(null);
    useDismissableLayer(parentRef, onParent);
    useDismissableLayer(childRef, () => setChildOpen(false), {
      enabled: childOpen,
      eventType: childType
    });
    // The child stays in the document after closing, as with an exit animation.
    return (
      <>
        <div ref={parentRef}>parent</div>
        <div ref={childRef}>
          <button onClick={() => flushSync(() => setChildOpen(false))}>item</button>
        </div>
      </>
    );
  }
  const press = (el: Element) => {
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      fireEvent(el, mouse(type));
    }
  };

  it('a child that closes itself on click but stays mounted does not dismiss the parent', () => {
    const onParent = vi.fn();
    render(<Stacked onParent={onParent} />);
    press(screen.getByText('item'));
    expect(onParent).not.toHaveBeenCalled();
    press(document.body);
    expect(onParent).toHaveBeenCalledTimes(1);
  });

  it.each(['pointerdown', 'mousedown'])('a child dismissed on %s keeps the click', (childType) => {
    const onParent = vi.fn();
    render(<Stacked onParent={onParent} childType={childType} />);
    press(document.body);
    expect(onParent).not.toHaveBeenCalled();
    press(document.body);
    expect(onParent).toHaveBeenCalledTimes(1);
  });
});

it('two script clicks in the same millisecond both count', () => {
  const onOutside = vi.fn();
  function App() {
    const [open, setOpen] = useState(false);
    const { ref } = useTouchOutside<HTMLDivElement>(onOutside, { enabled: open });
    return (
      <>
        <button onClick={() => setOpen(true)}>open</button>
        <div ref={ref}>layer</div>
      </>
    );
  }
  render(<App />);
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
  fireEvent.click(screen.getByText('open'));
  fireEvent.click(document.body);
  fireEvent.click(document.body);
  now.mockRestore();
  expect(onOutside).toHaveBeenCalledTimes(2);
});

describe('clicks repeated on a label control', () => {
  // Chrome keeps `detail`, Safari sends 0; both keep the timestamp.
  const repeat = (first: Event, detail: number) => {
    const event = mouse('click', detail);
    Object.defineProperty(event, 'timeStamp', { value: first.timeStamp });
    return event;
  };

  it.each([1, 0])('fire once (detail %i), and not at all from a label inside the layer', (detail) => {
    const onOutside = vi.fn();
    render(<Layer onOutside={onOutside} />);
    const outsideLabel = mouse('click');
    fireEvent(document.body, outsideLabel);
    fireEvent(document.body, repeat(outsideLabel, detail));
    expect(onOutside).toHaveBeenCalledTimes(1);

    const inside = screen.getByText('layer');
    fireEvent(inside, mouse('pointerdown'));
    const insideLabel = mouse('click');
    fireEvent(inside, insideLabel);
    fireEvent(document.body, repeat(insideLabel, detail));
    expect(onOutside).toHaveBeenCalledTimes(1);
  });
});

it('a keyboard click outside still dismisses after a right-click inside', () => {
  const onOutside = vi.fn();
  render(<Layer onOutside={onOutside} />);
  // The context menu swallows `pointerup` / `mouseup`.
  fireEvent(screen.getByText('layer'), mouse('pointerdown', 0, { button: 2 }));
  fireEvent(screen.getByText('layer'), mouse('mousedown', 1, { button: 2 }));
  fireEvent.click(document.body);
  expect(onOutside).toHaveBeenCalledTimes(1);
});
