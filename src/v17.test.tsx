import React, { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import {
  useTouchOutside,
  useDismissableLayer,
  createLayerStack,
  isScrollbarEvent,
  isElementIgnored
} from './index';

function touch(x = 1, y = 1) {
  return { identifier: 0, clientX: x, clientY: y, pageX: x, pageY: y };
}

function mouseAt(target: Element, type: string, offsetX: number, offsetY: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, composed: true });
  Object.defineProperty(event, 'offsetX', { value: offsetX });
  Object.defineProperty(event, 'offsetY', { value: offsetY });
  target.dispatchEvent(event);
  return event;
}

function makeScrollable(el: HTMLElement, opts: { rtl?: boolean } = {}) {
  Object.defineProperties(el, {
    clientWidth: { configurable: true, value: 100 },
    clientHeight: { configurable: true, value: 100 },
    offsetWidth: { configurable: true, value: 115 },
    scrollWidth: { configurable: true, value: 100 },
    scrollHeight: { configurable: true, value: 500 }
  });
  if (opts.rtl) {
    el.style.direction = 'rtl';
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('v1.7.0 fixes', () => {
  describe('compatibility mouse events after touch', () => {
    it("fires once for eventType ['mousedown', 'touchstart'] on a touch device", () => {
      const cb = vi.fn();
      function C() {
        const { ref } = useTouchOutside(cb, { eventType: ['mousedown', 'touchstart'] });
        return (
          <div>
            <div ref={ref}>in</div>
            <div data-testid="o">o</div>
          </div>
        );
      }
      render(<C />);
      const o = screen.getByTestId('o');
      fireEvent.touchStart(o, { touches: [touch()] });
      fireEvent.mouseDown(o);
      expect(cb).toHaveBeenCalledTimes(1);
      // A later genuine mousedown (outside the dedupe window semantics: second of its type) fires.
      fireEvent.mouseDown(o);
      expect(cb).toHaveBeenCalledTimes(2);
    });

    it("fires once for eventType ['mouseup', 'touchend']", () => {
      const cb = vi.fn();
      function C() {
        const { ref } = useTouchOutside(cb, { eventType: ['mouseup', 'touchend'] });
        return (
          <div>
            <div ref={ref}>in</div>
            <div data-testid="o">o</div>
          </div>
        );
      }
      render(<C />);
      const o = screen.getByTestId('o');
      fireEvent.touchEnd(o, { touches: [], changedTouches: [touch()] });
      fireEvent.mouseUp(o);
      expect(cb).toHaveBeenCalledTimes(1);
    });

    it('does not let the compat mousedown dismiss the next stacked layer after a touch dismissal', () => {
      const stack = createLayerStack();
      const parent = vi.fn();
      function Child({ onClose }: { onClose: () => void }) {
        const { ref } = useTouchOutside(onClose, {
          stack,
          eventType: ['mousedown', 'touchstart']
        });
        return <div ref={ref}>child</div>;
      }
      function P() {
        const [open, setOpen] = useState(true);
        const { ref } = useTouchOutside(parent, { stack, eventType: ['mousedown', 'touchstart'] });
        return (
          <div>
            <div ref={ref}>{open && <Child onClose={() => setOpen(false)} />}</div>
            <div data-testid="o">o</div>
            <span data-testid="state">{String(open)}</span>
          </div>
        );
      }
      render(<P />);
      const o = screen.getByTestId('o');
      act(() => {
        fireEvent.touchStart(o, { touches: [touch()] });
      });
      expect(screen.getByTestId('state').textContent).toBe('false');
      fireEvent.mouseDown(o);
      expect(parent).not.toHaveBeenCalled();
    });
  });

  describe('dormant stacked layers', () => {
    it('an enabled stacked hook whose element is not mounted does not block its parent', () => {
      const stack = createLayerStack();
      const parent = vi.fn();
      function Child() {
        const { ref } = useTouchOutside(() => {}, { stack });
        const [open] = useState(false);
        return open ? <div ref={ref} /> : null;
      }
      function P() {
        const r = useRef<HTMLDivElement>(null);
        const [child, setChild] = useState(false);
        const { isTopLayer } = useDismissableLayer(r, parent, { stack });
        return (
          <div>
            <div ref={r}>
              {child && <Child />}
              <button data-testid="mount" onClick={() => setChild(true)}>
                mount
              </button>
              <span data-testid="top">{String(isTopLayer)}</span>
            </div>
            <div data-testid="o">o</div>
          </div>
        );
      }
      render(<P />);
      fireEvent.click(screen.getByTestId('mount'));
      expect(stack.size()).toBe(2);
      expect(screen.getByTestId('top').textContent).toBe('true');
      fireEvent.click(screen.getByTestId('o'));
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(parent).toHaveBeenCalledTimes(2);
      expect(parent.mock.calls.map((c) => c[1])).toEqual(['pointer', 'escape']);
    });

    it('a mounted child layer still blocks its parent', () => {
      const stack = createLayerStack();
      const parent = vi.fn();
      const child = vi.fn();
      function Child() {
        const { ref } = useTouchOutside(child, { stack });
        return <div ref={ref} />;
      }
      function P() {
        const [show, setShow] = useState(false);
        const { ref } = useTouchOutside(parent, { stack });
        return (
          <div>
            <div ref={ref}>
              {show && <Child />}
              <button data-testid="mount" onClick={() => setShow(true)} />
            </div>
            <div data-testid="o">o</div>
          </div>
        );
      }
      render(<P />);
      fireEvent.click(screen.getByTestId('mount'));
      fireEvent.click(screen.getByTestId('o'));
      expect(child).toHaveBeenCalledTimes(1);
      expect(parent).not.toHaveBeenCalled();
    });
  });

  describe('detached targets', () => {
    it('does not dismiss when a branch removes itself synchronously during the click', () => {
      const cb = vi.fn();
      function C() {
        const branch = useRef<HTMLDivElement>(null);
        const [show, setShow] = useState(true);
        const { ref } = useTouchOutside(cb, { branchRefs: [branch] });
        return (
          <div>
            <div ref={ref}>in</div>
            {show && (
              <div ref={branch}>
                <button data-testid="x" onClick={() => flushSync(() => setShow(false))}>
                  x
                </button>
              </div>
            )}
            <div data-testid="o">o</div>
          </div>
        );
      }
      render(<C />);
      fireEvent.click(screen.getByTestId('x'));
      expect(cb).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('o'));
      expect(cb).toHaveBeenCalledTimes(1);
    });
  });

  describe('excludeScrollbar', () => {
    function Harness({ cb, exclude }: { cb: () => void; exclude?: boolean }) {
      const { ref } = useTouchOutside(cb, { eventType: 'mousedown', excludeScrollbar: exclude });
      return (
        <div>
          <div ref={ref}>in</div>
          <div data-testid="scroller">scroll</div>
        </div>
      );
    }

    it('ignores presses on a scroll container scrollbar by default (LTR + RTL)', () => {
      const cb = vi.fn();
      render(<Harness cb={cb} />);
      const scroller = screen.getByTestId('scroller');
      makeScrollable(scroller);
      mouseAt(scroller, 'mousedown', 108, 20);
      expect(cb).not.toHaveBeenCalled();
      mouseAt(scroller, 'mousedown', 50, 20);
      expect(cb).toHaveBeenCalledTimes(1);

      scroller.style.direction = 'rtl';
      mouseAt(scroller, 'mousedown', 5, 20);
      expect(cb).toHaveBeenCalledTimes(1);
      mouseAt(scroller, 'mousedown', 50, 20);
      expect(cb).toHaveBeenCalledTimes(2);
    });

    it('ignores presses on the page scrollbar (target <html>)', () => {
      const cb = vi.fn();
      render(<Harness cb={cb} />);
      const html = document.documentElement;
      makeScrollable(html);
      try {
        // Browsers report viewport coordinates in clientX/Y (offsetX/Y are document-relative).
        const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 110, clientY: 10 });
        Object.defineProperty(event, 'offsetX', { value: 110 });
        Object.defineProperty(event, 'offsetY', { value: 10 });
        html.dispatchEvent(event);
        expect(cb).not.toHaveBeenCalled();
      } finally {
        for (const key of ['clientWidth', 'clientHeight', 'offsetWidth', 'scrollWidth', 'scrollHeight']) {
          delete (html as unknown as Record<string, unknown>)[key];
        }
      }
    });

    it('can be disabled with excludeScrollbar: false', () => {
      const cb = vi.fn();
      render(<Harness cb={cb} exclude={false} />);
      const scroller = screen.getByTestId('scroller');
      makeScrollable(scroller);
      mouseAt(scroller, 'mousedown', 108, 20);
      expect(cb).toHaveBeenCalledTimes(1);
    });

    it('isScrollbarEvent is false for non-scrollable targets and non-mouse events', () => {
      const el = document.createElement('div');
      document.body.appendChild(el);
      const e = new MouseEvent('mousedown');
      Object.defineProperty(e, 'target', { value: el });
      expect(isScrollbarEvent(e)).toBe(false);
      const k = new KeyboardEvent('keydown');
      Object.defineProperty(k, 'target', { value: el });
      expect(isScrollbarEvent(k)).toBe(false);
      el.remove();
    });
  });

  describe('typing and diagnostics', () => {
    it('accepts SVG element refs in ignoreRefs', () => {
      const cb = vi.fn();
      function C() {
        const svgRef = useRef<SVGSVGElement>(null);
        const { ref } = useTouchOutside(cb, { ignoreRefs: [svgRef] });
        return (
          <div>
            <div ref={ref}>in</div>
            <svg ref={svgRef}>
              <rect data-testid="rect" />
            </svg>
          </div>
        );
      }
      render(<C />);
      fireEvent.click(screen.getByTestId('rect'));
      expect(cb).not.toHaveBeenCalled();
    });

    it('warns once in development about an invalid ignoreSelector', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const el = document.createElement('div');
      document.body.appendChild(el);
      expect(isElementIgnored(el, undefined, '[[invalid-v17')).toBe(false);
      expect(isElementIgnored(el, undefined, '[[invalid-v17')).toBe(false);
      const calls = warn.mock.calls.filter((c) => String(c[0]).includes('[[invalid-v17'));
      expect(calls).toHaveLength(1);
      el.remove();
    });
  });
});
