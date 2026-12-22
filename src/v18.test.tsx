import React, { useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { describe, it, expect, vi, afterEach, expectTypeOf } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { isElementIgnored, isBranchTarget, isScrollbarEvent, BRANCH_ATTRIBUTE } from './utils';
import {
  TAP_MOVE_THRESHOLD_PX,
  type TouchOutsideReturn,
  useTouchOutside,
  useDismissableLayer,
  useTouchOutsideNative,
  TouchOutside,
  TouchOutsideProvider,
  createLayerStack,
  defaultLayerStack
} from './index';

const flushMicrotasks = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

const manualNodes: Node[] = [];
function attach<T extends Node>(node: T): T {
  manualNodes.push(node);
  return document.body.appendChild(node);
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const node of manualNodes.splice(0)) {
    node.parentNode?.removeChild(node);
  }
});

function nest(depth: number): { root: HTMLElement; leaf: HTMLElement } {
  const root = document.createElement('div');
  let current = root;
  for (let i = 0; i < depth; i += 1) {
    const child = document.createElement('div');
    current.appendChild(child);
    current = child;
  }
  return { root, leaf: current };
}

describe('v1.8.0 fixes', () => {
  describe('ignoreSelector matching is a single pass over composedPath()', () => {
    it('matches an ancestor without calling closest() when the composed path is available', () => {
      const { root, leaf } = nest(30);
      root.setAttribute('data-outside-ignore', '');
      attach(root);
      const closest = vi.spyOn(Element.prototype, 'closest');

      let ignored: boolean | null = null;
      leaf.addEventListener('click', (event) => {
        ignored = isElementIgnored(event.target, undefined, '[data-outside-ignore]', event);
      });
      leaf.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));

      expect(ignored).toBe(true);
      expect(closest).not.toHaveBeenCalled();
    });

    it('still matches Text-node targets, non-matching paths and invalid selectors safely', () => {
      const wrapper = document.createElement('div');
      wrapper.className = 'skip';
      const text = document.createTextNode('hi');
      wrapper.appendChild(text);
      attach(wrapper);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      // No event: falls back to parentElement + closest().
      expect(isElementIgnored(text, undefined, '.skip')).toBe(true);
      expect(isElementIgnored(text, undefined, '.nope')).toBe(false);

      let results: boolean[] = [];
      wrapper.addEventListener('click', (event) => {
        results = [
          isElementIgnored(event.target, undefined, '.skip', event),
          isElementIgnored(event.target, undefined, '.nope', event),
          isElementIgnored(event.target, undefined, '[[invalid', event)
        ];
      });
      wrapper.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(results).toEqual([true, false, false]);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('checks the given target (not the event path) when the target is not on the path', () => {
      // detectIframe passes the focused <iframe> together with the window `blur` event.
      const branch = document.createElement('div');
      branch.setAttribute(BRANCH_ATTRIBUTE, '');
      branch.className = 'ignored-zone';
      const iframe = document.createElement('iframe');
      branch.appendChild(iframe);
      attach(branch);

      let branchResult: boolean | null = null;
      let ignoreResult: boolean | null = null;
      const onBlur = (event: Event) => {
        branchResult = isBranchTarget(iframe, undefined, undefined, event);
        ignoreResult = isElementIgnored(iframe, undefined, '.ignored-zone', event);
      };
      window.addEventListener('blur', onBlur);
      window.dispatchEvent(new FocusEvent('blur'));
      window.removeEventListener('blur', onBlur);

      expect(branchResult).toBe(true);
      expect(ignoreResult).toBe(true);
    });
  });

  describe('layers mounted in the same commit are stacked in render order', () => {
    it('notifies stack subscribers once per inserted layer when a nested chain mounts', () => {
      const stack = createLayerStack();
      let notifications = 0;
      const unsubscribe = stack.subscribe!(() => {
        notifications += 1;
      });
      const n = 60;
      function Layer({ i }: { i: number }) {
        const ref = React.useRef<HTMLDivElement>(null);
        useDismissableLayer(ref, () => {}, { stack });
        return <div ref={ref}>{i < n - 1 ? <Layer i={i + 1} /> : 'leaf'}</div>;
      }
      const { unmount } = render(<Layer i={0} />);
      expect(stack.size()).toBe(n);
      // Each parent is inserted below its children; the re-pushes are batched (was ~n²/2).
      expect(notifications).toBeLessThanOrEqual(n);
      unmount();
      unsubscribe();
    });

    it('decides the press origin with O(n) stack work per press, not O(n²)', () => {
      const inner = createLayerStack();
      let getDepthCalls = 0;
      const stack = {
        push: inner.push,
        remove: inner.remove,
        isTop: inner.isTop,
        size: inner.size,
        getDepth: (id: symbol | string) => {
          getDepthCalls += 1;
          return inner.getDepth(id);
        }
      };
      const n = 150;
      function Row({ i }: { i: number }) {
        const { ref } = useTouchOutside(() => {}, { stack });
        return <div ref={ref}>row {i}</div>;
      }
      const { unmount } = render(
        <div>
          {Array.from({ length: n }, (_, i) => (
            <Row key={i} i={i} />
          ))}
        </div>
      );
      const outside = attach(document.createElement('button'));
      getDepthCalls = 0;
      fireEvent.pointerDown(outside);
      expect(getDepthCalls).toBeLessThan(5 * n);
      unmount();
    });

    it('mounts many sibling layers in one commit in linear-ish time and in sibling order', () => {
      const stack = createLayerStack();
      const handlers = Array.from({ length: 400 }, () => vi.fn());
      function Row({ index }: { index: number }) {
        const { ref } = useTouchOutside(handlers[index], { stack });
        return <div ref={ref}>row {index}</div>;
      }
      const start = performance.now();
      const { unmount } = render(
        <div>
          {handlers.map((_, index) => (
            <Row key={index} index={index} />
          ))}
        </div>
      );
      // Was ~9.5 s with a full re-sort on every push; ~0.2 s with the incremental insert.
      expect(performance.now() - start).toBeLessThan(3000);
      fireEvent.click(document.body);
      expect(handlers[399]).toHaveBeenCalledTimes(1);
      expect(handlers.slice(0, 399).every((fn) => fn.mock.calls.length === 0)).toBe(true);
      unmount();
    });

    it('keeps a portaled child hook above its parent (click inside child, Escape)', async () => {
      const parent = vi.fn();
      const child = vi.fn();
      const stack = createLayerStack();
      function Child() {
        const { ref } = useTouchOutside(child, { stack, detectEscapeKey: true });
        return createPortal(<div ref={ref} data-testid="child">child</div>, document.body);
      }
      function Parent() {
        const { ref } = useTouchOutside(parent, { stack, detectEscapeKey: true });
        return (
          <div ref={ref}>
            parent
            <Child />
          </div>
        );
      }
      function App() {
        const [open, setOpen] = useState(false);
        return (
          <div>
            <button data-testid="open" onClick={() => setOpen(true)}>
              open
            </button>
            {open && <Parent />}
          </div>
        );
      }
      render(<App />);
      fireEvent.click(screen.getByTestId('open'));
      await flushMicrotasks();

      fireEvent.click(screen.getByTestId('child'));
      expect(parent).not.toHaveBeenCalled();
      expect(child).not.toHaveBeenCalled();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(child).toHaveBeenCalledTimes(1);
      expect(parent).not.toHaveBeenCalled();
    });

    it('keeps a portaled child <TouchOutside> above its parent component', async () => {
      const parent = vi.fn();
      const child = vi.fn();
      const stack = createLayerStack();
      function App() {
        const [open, setOpen] = useState(false);
        return (
          <div>
            <button data-testid="open2" onClick={() => setOpen(true)}>
              open
            </button>
            {open && (
              <TouchOutside stack={stack} onOutside={parent}>
                parent
                {createPortal(
                  <TouchOutside stack={stack} onOutside={child}>
                    <span data-testid="child2">child</span>
                  </TouchOutside>,
                  document.body
                )}
              </TouchOutside>
            )}
          </div>
        );
      }
      render(<App />);
      fireEvent.click(screen.getByTestId('open2'));
      await flushMicrotasks();
      fireEvent.click(screen.getByTestId('child2'));
      expect(parent).not.toHaveBeenCalled();
    });

    it('keeps nested React Native hook layers child-above-parent', async () => {
      Object.defineProperty(window.navigator, 'product', { value: 'ReactNative', configurable: true });
      try {
        const parent = vi.fn();
        const child = vi.fn();
        const stack = createLayerStack();
        const t = { identifier: 0, pageX: 5, pageY: 5, clientX: 5, clientY: 5 };
        function Child() {
          const { ref, touchProps } = useTouchOutsideNative(child, { stack });
          return (
            <div ref={ref} {...touchProps}>
              child
            </div>
          );
        }
        function Parent() {
          const { ref, touchProps } = useTouchOutsideNative(parent, { stack });
          return (
            <div ref={ref} {...touchProps}>
              parent
              <Child />
            </div>
          );
        }
        function App() {
          const [open, setOpen] = useState(false);
          return (
            <TouchOutsideProvider as="div">
              <button data-testid="open3" onClick={() => setOpen(true)}>
                open
              </button>
              {open && <Parent />}
              <span data-testid="out3">out</span>
            </TouchOutsideProvider>
          );
        }
        render(<App />);
        fireEvent.click(screen.getByTestId('open3'));
        await flushMicrotasks();
        fireEvent.touchStart(screen.getByTestId('out3'), { changedTouches: [t] });
        await flushMicrotasks();
        expect(child).toHaveBeenCalledTimes(1);
        expect(parent).not.toHaveBeenCalled();
      } finally {
        delete (window.navigator as { product?: string }).product;
      }
    });

    it('puts a layer opened by a later flushSync commit on top', () => {
      const stack = createLayerStack();
      const a = vi.fn();
      const b = vi.fn();
      function Layer({ id, cb }: { id: string; cb: () => void }) {
        const { ref } = useTouchOutside(cb, { stack });
        return <div ref={ref}>{id}</div>;
      }
      function App() {
        const [first, setFirst] = useState(false);
        const [second, setSecond] = useState(false);
        return (
          <div>
            <button
              data-testid="go"
              onClick={() => {
                flushSync(() => setFirst(true));
                flushSync(() => setSecond(true));
              }}
            >
              go
            </button>
            <div data-testid="outside4">outside</div>
            {/* `second` renders before `first` in tree order but opens in a later commit */}
            {second && <Layer id="second" cb={b} />}
            {first && <Layer id="first" cb={a} />}
          </div>
        );
      }
      render(<App />);
      fireEvent.click(screen.getByTestId('go'));
      a.mockClear();
      b.mockClear();
      fireEvent.click(screen.getByTestId('outside4'));
      expect(b).toHaveBeenCalledTimes(1);
      expect(a).not.toHaveBeenCalled();

    });

    it('puts the later of two sibling layers mounted together on top', () => {
      const s2 = createLayerStack();
      const x = vi.fn();
      const y = vi.fn();
      function Siblings() {
        const one = useTouchOutside(x, { stack: s2 });
        const two = useTouchOutside(y, { stack: s2 });
        return (
          <div>
            <div ref={one.ref}>one</div>
            <div ref={two.ref}>two</div>
            <div data-testid="outside5">o</div>
          </div>
        );
      }
      render(<Siblings />);
      fireEvent.click(screen.getByTestId('outside5'));
      expect(y).toHaveBeenCalledTimes(1);
      expect(x).not.toHaveBeenCalled();
    });
  });

  describe('page scrollbar detection on <html>', () => {
    const keys = ['clientWidth', 'clientHeight', 'offsetWidth', 'scrollWidth', 'scrollHeight'];
    function htmlEvent(clientX: number, clientY: number, offsetX: number, offsetY: number) {
      const event = new MouseEvent('click', { bubbles: true, clientX, clientY });
      Object.defineProperty(event, 'offsetX', { value: offsetX });
      Object.defineProperty(event, 'offsetY', { value: offsetY });
      Object.defineProperty(event, 'target', { value: document.documentElement });
      return event;
    }

    it('uses viewport coordinates, so clicks on a scrolled, horizontally overflowing page count', () => {
      const html = document.documentElement;
      Object.defineProperties(html, {
        clientWidth: { configurable: true, value: 1000 },
        clientHeight: { configurable: true, value: 800 },
        offsetWidth: { configurable: true, value: 1000 },
        scrollWidth: { configurable: true, value: 1200 },
        scrollHeight: { configurable: true, value: 5000 }
      });
      try {
        // Page scrolled by 2000px: body margin click at clientY 300 has offsetY 2300.
        expect(isScrollbarEvent(htmlEvent(4, 300, 4, 2300))).toBe(false);
        // Real scrollbar presses (viewport edge).
        expect(isScrollbarEvent(htmlEvent(1005, 300, 1005, 2300))).toBe(true);
        expect(isScrollbarEvent(htmlEvent(300, 805, 300, 2805))).toBe(true);
      } finally {
        for (const key of keys) {
          delete (html as unknown as Record<string, unknown>)[key];
        }
      }
    });

    it('detects the left-hand page scrollbar of RTL documents', () => {
      const html = document.documentElement;
      Object.defineProperties(html, {
        clientWidth: { configurable: true, value: 985 },
        clientHeight: { configurable: true, value: 800 },
        offsetWidth: { configurable: true, value: 1000 },
        scrollWidth: { configurable: true, value: 985 },
        scrollHeight: { configurable: true, value: 5000 }
      });
      const innerWidth = window.innerWidth;
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1000 });
      html.style.direction = 'rtl';
      try {
        expect(isScrollbarEvent(htmlEvent(5, 300, 5, 300))).toBe(true);
        expect(isScrollbarEvent(htmlEvent(500, 300, 500, 300))).toBe(false);
      } finally {
        html.style.direction = '';
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: innerWidth });
        for (const key of keys) {
          delete (html as unknown as Record<string, unknown>)[key];
        }
      }
    });
  });

  describe('targets removed while the click is dispatched', () => {
    function Harness({ cb }: { cb: (e: Event, r: string) => void }) {
      const { ref } = useTouchOutside(cb);
      return (
        <div data-testid="common">
          <div ref={ref} data-testid="inside">
            <span data-testid="inside-text">inside</span>
          </div>
          <button data-testid="delete">delete row</button>
          <span data-testid="outside">outside</span>
        </div>
      );
    }
    // In browsers React commits the click handler's update in a microtask that runs before the
    // window listener, so the button is already detached; emulate that synchronously.
    const removeOnClick = (el: HTMLElement) =>
      el.addEventListener('click', () => el.parentNode?.removeChild(el));

    it('dismisses when a press that started outside clicks a button that removes itself', () => {
      const cb = vi.fn();
      render(<Harness cb={cb} />);
      const del = screen.getByTestId('delete');
      removeOnClick(del);
      fireEvent.pointerDown(del);
      fireEvent.mouseDown(del);
      fireEvent.pointerUp(del);
      fireEvent.mouseUp(del, { detail: 1 });
      fireEvent.click(del, { detail: 1 });
      expect(cb).toHaveBeenCalledTimes(1);
      expect(cb.mock.calls[0]?.[1]).toBe('pointer');
    });

    it('still skips a detached target when no press was tracked (keyboard click) or it began inside', () => {
      const cb = vi.fn();
      render(<Harness cb={cb} />);
      const del = screen.getByTestId('delete');
      removeOnClick(del);
      fireEvent.click(del); // keyboard activation: no pointerdown/mousedown
      expect(cb).not.toHaveBeenCalled();

      const inside = screen.getByTestId('inside-text');
      const outside = screen.getByTestId('outside');
      removeOnClick(outside);
      fireEvent.mouseDown(inside);
      fireEvent.mouseUp(outside);
      fireEvent.click(outside);
      expect(cb).not.toHaveBeenCalled();
    });

    it('never uses a stale press origin (keyboard click after an unreleased press, old press)', () => {
      const cb = vi.fn();
      render(<Harness cb={cb} />);
      const del = screen.getByTestId('delete');
      removeOnClick(del);
      // A press outside whose release never reaches the window, then a keyboard click (detail 0).
      fireEvent.pointerDown(document.body);
      fireEvent.click(del);
      expect(cb).not.toHaveBeenCalled();

      // A real mouse click (detail 1) whose press is older than the origin window.
      const outside = screen.getByTestId('outside');
      removeOnClick(outside);
      const press = new MouseEvent('mousedown', { bubbles: true, detail: 1 });
      Object.defineProperty(press, 'timeStamp', { value: 1000 });
      outside.dispatchEvent(press);
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
      Object.defineProperty(click, 'timeStamp', { value: 1000 + 60_000 });
      outside.dispatchEvent(click);
      expect(cb).not.toHaveBeenCalled();
    });

    it('does not dismiss the parent when an item of a stacked child closes the child on click', () => {
      const parent = vi.fn();
      const stack = createLayerStack();
      function Child({ onPick }: { onPick: () => void }) {
        const { ref } = useTouchOutside(() => {}, { stack });
        return createPortal(
          <div ref={ref}>
            <button
              data-testid="pick"
              ref={(node) => {
                // A native listener + flushSync emulates the browser: React commits the close
                // before the window listener sees the click.
                if (node && !node.dataset.bound) {
                  node.dataset.bound = '1';
                  node.addEventListener('click', () => flushSync(onPick));
                }
              }}
            >
              pick
            </button>
          </div>,
          document.body
        );
      }
      function Parent() {
        const [childOpen, setChildOpen] = useState(true);
        const { ref } = useTouchOutside(parent, { stack });
        return (
          <div ref={ref}>
            parent
            {childOpen && <Child onPick={() => setChildOpen(false)} />}
          </div>
        );
      }
      render(<Parent />);
      const pick = screen.getByTestId('pick');
      fireEvent.pointerDown(pick);
      fireEvent.mouseDown(pick);
      fireEvent.pointerUp(pick);
      fireEvent.mouseUp(pick, { detail: 1 });
      fireEvent.click(pick, { detail: 1 });
      expect(screen.queryByTestId('pick')).toBeNull();
      expect(parent).not.toHaveBeenCalled();
    });

    it('keeps drag behaviour: inside→outside never dismisses, outside→inside dismisses', () => {
      const cb = vi.fn();
      render(<Harness cb={cb} />);
      const inside = screen.getByTestId('inside-text');
      const outside = screen.getByTestId('outside');
      const common = screen.getByTestId('common');
      // Drag-select from inside to outside: the click lands on the common ancestor (outside).
      fireEvent.mouseDown(inside);
      fireEvent.mouseUp(outside);
      fireEvent.click(common);
      expect(cb).not.toHaveBeenCalled();
      // Press outside, release inside: the click on the common ancestor counts as outside.
      fireEvent.mouseDown(outside);
      fireEvent.mouseUp(inside);
      fireEvent.click(common);
      expect(cb).toHaveBeenCalledTimes(1);
    });
  });

  describe('focus-outside with a layer stack', () => {
    it('does not dismiss the parent when a child mounted in this commit autofocuses', async () => {
      const parent = vi.fn();
      const child = vi.fn();
      const stack = createLayerStack();
      function Child() {
        const { ref } = useTouchOutside(child, { stack, detectFocusOutside: true });
        return createPortal(
          <div ref={ref}>
            <input autoFocus data-testid="child-input" />
          </div>,
          document.body
        );
      }
      function Parent() {
        const [open, setOpen] = useState(false);
        const { ref } = useTouchOutside(parent, { stack, detectFocusOutside: true });
        return (
          <div ref={ref}>
            <button data-testid="open-child" onClick={() => setOpen(true)}>
              open
            </button>
            {open && <Child />}
          </div>
        );
      }
      render(<Parent />);
      act(() => {
        screen.getByTestId('open-child').focus();
      });
      fireEvent.click(screen.getByTestId('open-child'));
      await flushMicrotasks();
      expect(document.activeElement).toBe(screen.getByTestId('child-input'));
      expect(parent).not.toHaveBeenCalled();
      expect(child).not.toHaveBeenCalled();
    });

    it('never calls a stale callback when the layer unmounts before the deferred check', async () => {
      const cb = vi.fn();
      const stack = createLayerStack();
      function Layer() {
        const { ref } = useTouchOutside(cb, { stack, detectFocusOutside: true });
        return <div ref={ref}>layer</div>;
      }
      function App({ show }: { show: boolean }) {
        return (
          <div>
            {show && <Layer />}
            <button data-testid="elsewhere">elsewhere</button>
          </div>
        );
      }
      const { rerender } = render(<App show />);
      act(() => {
        fireEvent.focusIn(screen.getByTestId('elsewhere'));
        rerender(<App show={false} />);
      });
      await flushMicrotasks();
      expect(cb).not.toHaveBeenCalled();

      // Still dismisses normally (asynchronously) while mounted.
      rerender(<App show />);
      fireEvent.focusIn(screen.getByTestId('elsewhere'));
      expect(cb).not.toHaveBeenCalled();
      await flushMicrotasks();
      expect(cb).toHaveBeenCalledTimes(1);
      expect(cb.mock.calls[0]?.[1]).toBe('focus');
    });
  });

  describe('unstable `stack` objects', () => {
    it('an inline createLayerStack() does not loop forever and warns once', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      let renders = 0;
      function Inline({ tick }: { tick: number }) {
        renders += 1;
        const ref = React.useRef<HTMLDivElement>(null);
        const { depth } = useDismissableLayer(ref, () => {}, { stack: createLayerStack() });
        return (
          <div ref={ref}>
            {tick}:{depth}
          </div>
        );
      }
      const { rerender } = render(<Inline tick={0} />);
      rerender(<Inline tick={1} />);
      rerender(<Inline tick={2} />);
      rerender(<Inline tick={3} />);
      expect(renders).toBeLessThan(20);
      const unstable = warn.mock.calls.filter((call) => String(call[0]).includes('new LayerStack'));
      expect(unstable).toHaveLength(1);
    });

    it('stable stacks re-render a layer only when its own position changes', () => {
      const stack = createLayerStack();
      let parentRenders = 0;
      function Parent({ children }: { children?: React.ReactNode }) {
        parentRenders += 1;
        const ref = React.useRef<HTMLDivElement>(null);
        useDismissableLayer(ref, () => {}, { stack });
        return <div ref={ref}>{children}</div>;
      }
      const { rerender } = render(<Parent />);
      const before = parentRenders;
      // Unrelated ids pushed above and removed: depth stays 1, top flips → exactly 2 re-renders.
      act(() => {
        stack.push('foreign-a');
      });
      act(() => {
        stack.push('foreign-b');
      });
      act(() => {
        stack.remove('foreign-b');
        stack.remove('foreign-a');
      });
      expect(parentRenders - before).toBe(2);
      rerender(<Parent />);
    });
  });

  describe('independent layer stacks', () => {
    it('handle the same outside event independently (one top layer per stack)', () => {
      const s1 = createLayerStack();
      const s2 = createLayerStack();
      const a = vi.fn();
      const b = vi.fn();
      const c = vi.fn();
      function Layers() {
        const one = useTouchOutside(a, { stack: s1, detectEscapeKey: true });
        const two = useTouchOutside(b, { stack: s2, detectEscapeKey: true });
        const three = useTouchOutside(c, { stack: true, detectEscapeKey: true });
        return (
          <div>
            <div ref={one.ref}>one</div>
            <div ref={two.ref}>two</div>
            <div ref={three.ref}>three</div>
            <div data-testid="outside6">o</div>
          </div>
        );
      }
      render(<Layers />);
      fireEvent.click(screen.getByTestId('outside6'));
      expect([a.mock.calls.length, b.mock.calls.length, c.mock.calls.length]).toEqual([1, 1, 1]);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect([a.mock.calls.length, b.mock.calls.length, c.mock.calls.length]).toEqual([2, 2, 2]);
    });
  });

  describe('shared registry across module copies (ESM/CJS dual package)', () => {
    it('a second copy of the module reuses the same defaultLayerStack', async () => {
      vi.resetModules();
      const copy = await import('./layerStack');
      expect(copy.defaultLayerStack).toBe(defaultLayerStack);
    });

    it('never overwrites an incompatible value stored under the registry key', async () => {
      const key = Symbol.for('react-touch-outside.registry.v1');
      const holder = globalThis as unknown as Record<symbol, unknown>;
      const original = Object.getOwnPropertyDescriptor(holder, key);
      delete holder[key];
      const foreign = { version: 1, defaultLayerStack: 'not a stack' };
      holder[key] = foreign;
      try {
        vi.resetModules();
        const copy = await import('./layerStack');
        expect(holder[key]).toBe(foreign);
        expect(copy.defaultLayerStack).not.toBe(defaultLayerStack);
        expect(typeof copy.defaultLayerStack.push).toBe('function');
      } finally {
        delete holder[key];
        if (original) {
          Object.defineProperty(holder, key, original);
        }
      }
    });
  });

  describe('stack caches', () => {
    it('keeps getDepth correct across push / remove / re-push with many layers', () => {
      const stack = createLayerStack();
      const ids = Array.from({ length: 12 }, (_, i) => `layer-${i}`);
      ids.forEach((id) => stack.push(id));
      expect(stack.getDepth('layer-11')).toBe(12);
      stack.remove('layer-3');
      expect(stack.getDepth('layer-3')).toBe(0);
      expect(stack.getDepth('layer-4')).toBe(4);
      expect(stack.getDepth('layer-11')).toBe(11);
      stack.push('layer-0');
      expect(stack.getDepth('layer-0')).toBe(11);
      expect(stack.getDepth('layer-1')).toBe(1);
      stack.push('layer-3');
      expect(stack.getDepth('layer-3')).toBe(12);
      expect(stack.isTop('layer-3')).toBe(true);
    });

    it('recomputes the top layer for every press (a cached top must not leak into the next press)', () => {
      const parent = vi.fn();
      const stack = createLayerStack();
      let setChildMounted: (value: boolean) => void = () => {};
      function Child() {
        const [mounted, setMounted] = useState(true);
        setChildMounted = setMounted;
        const ref = React.useRef<HTMLDivElement>(null);
        // Always enabled: when its element unmounts it stays on the stack as a dormant layer.
        useDismissableLayer(ref, () => {}, { stack });
        return mounted ? <div ref={ref}>child</div> : null;
      }
      function Parent() {
        const { ref } = useTouchOutside(parent, { stack });
        return <div ref={ref}>parent</div>;
      }
      render(
        <>
          <Parent />
          <Child />
        </>
      );
      const outside = attach(document.createElement('button'));
      // Press 1: the live child is on top, so the parent is covered.
      fireEvent.pointerDown(outside);
      fireEvent.pointerUp(outside);
      act(() => setChildMounted(false));
      // Press 2: the child is dormant now; the parent is the effective top layer.
      const del = attach(document.createElement('button'));
      del.addEventListener('click', () => del.remove());
      fireEvent.pointerDown(del);
      fireEvent.mouseDown(del);
      fireEvent.pointerUp(del);
      fireEvent.mouseUp(del, { detail: 1 });
      fireEvent.click(del, { detail: 1 });
      expect(parent).toHaveBeenCalledTimes(1);
    });
  });

  describe('development warnings', () => {
    it('never adds window listeners for the ref check on React Native', () => {
      const descriptor = Object.getOwnPropertyDescriptor(navigator, 'product');
      Object.defineProperty(navigator, 'product', { value: 'ReactNative', configurable: true });
      const add = vi.spyOn(window, 'addEventListener');
      try {
        function NoRef({ children }: { children?: React.ReactNode }) {
          return <section>{children}</section>;
        }
        render(
          <TouchOutside as={NoRef} onOutside={() => {}}>
            x
          </TouchOutside>
        );
        expect(add.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(0);
      } finally {
        add.mockRestore();
        if (descriptor) {
          Object.defineProperty(navigator, 'product', descriptor);
        } else {
          delete (navigator as unknown as Record<string, unknown>).product;
        }
      }
    });

    it('are silent in production and logged in development', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const env = process.env as Record<string, string | undefined>;
      const original = env.NODE_ENV;
      const el = attach(document.createElement('div'));
      try {
        env.NODE_ENV = 'production';
        isElementIgnored(el, [], '[[prod-only-invalid');
        expect(warn).not.toHaveBeenCalled();
        env.NODE_ENV = 'development';
        isElementIgnored(el, [], '[[dev-only-invalid');
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        env.NODE_ENV = original;
      }
    });
  });

  describe('shared registry robustness', () => {
    it('falls back to a private registry when the key has a throwing getter', async () => {
      const key = Symbol.for('react-touch-outside.registry.v1');
      const holder = globalThis as unknown as Record<symbol, unknown>;
      const original = Object.getOwnPropertyDescriptor(holder, key);
      delete holder[key];
      Object.defineProperty(holder, key, {
        configurable: true,
        get() {
          throw new Error('boom');
        }
      });
      try {
        vi.resetModules();
        const copy = await import('./layerStack');
        expect(copy.defaultLayerStack).not.toBe(defaultLayerStack);
        expect(copy.defaultLayerStack.size()).toBe(0);
      } finally {
        delete holder[key];
        if (original) {
          Object.defineProperty(holder, key, original);
        }
      }
    });
  });

  describe('new opt-in features', () => {
    it('accepts any Element (e.g. SVG) as the monitored element', () => {
      const cb = vi.fn();
      function Chart() {
        const { ref } = useTouchOutside<SVGSVGElement>(cb);
        expectTypeOf(ref.current).toEqualTypeOf<SVGSVGElement | null>();
        return (
          <div>
            <svg ref={ref} data-testid="svg">
              <circle data-testid="circle" r="4" />
            </svg>
            <span data-testid="out-svg">out</span>
          </div>
        );
      }
      expectTypeOf<TouchOutsideReturn<SVGSVGElement>['ref']['current']>().toEqualTypeOf<SVGSVGElement | null>();
      render(<Chart />);
      fireEvent.click(screen.getByTestId('circle'));
      expect(cb).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('out-svg'));
      expect(cb).toHaveBeenCalledTimes(1);
    });

    it('tapMoveThreshold configures how far a tap may travel (default TAP_MOVE_THRESHOLD_PX)', () => {
      expect(TAP_MOVE_THRESHOLD_PX).toBe(10);
      const loose = vi.fn();
      const strict = vi.fn();
      const fallback = vi.fn();
      function Layers() {
        const a = useTouchOutside(loose, { tapMoveThreshold: 20 });
        const b = useTouchOutside(strict);
        const c = useTouchOutside(fallback, { tapMoveThreshold: Number.NaN });
        return (
          <div>
            <div ref={a.ref}>a</div>
            <div ref={b.ref}>b</div>
            <div ref={c.ref}>c</div>
            <div data-testid="out-tap">out</div>
          </div>
        );
      }
      render(<Layers />);
      const out = screen.getByTestId('out-tap');
      const at = (x: number) => ({ identifier: 0, clientX: x, clientY: 0, pageX: x, pageY: 0 });
      fireEvent.touchStart(out, { touches: [at(0)], changedTouches: [at(0)] });
      fireEvent.touchEnd(out, { touches: [], changedTouches: [at(15)] });
      expect(loose).toHaveBeenCalledTimes(1);
      expect(strict).not.toHaveBeenCalled();
      expect(fallback).not.toHaveBeenCalled();
    });

    it('does not warn when the `as` component attaches its DOM element after mount', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const Late = React.forwardRef<HTMLDivElement, { children?: React.ReactNode }>(
        function Late({ children }, ref) {
          const [ready, setReady] = useState(false);
          React.useEffect(() => setReady(true), []);
          return ready ? <div ref={ref}>{children}</div> : null;
        }
      );
      render(
        <TouchOutside as={Late} onOutside={() => {}}>
          late
        </TouchOutside>
      );
      fireEvent.pointerDown(document.body);
      expect(warn.mock.calls.filter((call) => String(call[0]).includes('<TouchOutside>'))).toHaveLength(
        0
      );
    });

    it('warns once in development when <TouchOutside as={...}> cannot attach its ref', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      function NoRef({ children }: { children?: React.ReactNode }) {
        return <section>{children}</section>;
      }
      render(
        <TouchOutside as={NoRef} onOutside={() => {}}>
          x
        </TouchOutside>
      );
      render(<TouchOutside onOutside={() => {}}>fine</TouchOutside>);
      const matching = () =>
        warn.mock.calls.filter((call) => String(call[0]).includes('has no DOM element attached'));
      expect(matching()).toHaveLength(0); // checked at the first interaction, not at mount
      fireEvent.pointerDown(document.body);
      fireEvent.pointerDown(document.body);
      expect(matching()).toHaveLength(1);
    });
  });
});
