import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { renderToString } from 'react-dom/server';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import {
  useTouchOutside,
  useDismissableLayer,
  TouchOutside,
  createLayerStack,
  defaultLayerStack,
  containsElement,
  isTargetIgnored,
  isDomNode,
  isDomElement,
  debounce
} from './index';
import type { TouchOutsideRef } from './types';

function HookHarness({
  onOutside,
  options,
  showIgnoreTarget = false
}: {
  onOutside: (e: Event) => void;
  options?: Parameters<typeof useTouchOutside>[1];
  showIgnoreTarget?: boolean;
}) {
  const ignoreRef = useRef<HTMLButtonElement | null>(null);
  const { ref, isInside, isOutside } = useTouchOutside<HTMLDivElement>(onOutside, {
    ...options,
    ignoreRefs: showIgnoreTarget ? [ignoreRef] : options?.ignoreRefs
  });

  return (
    <div>
      <div ref={ref} data-testid="inside">
        Inside
        <span data-testid="nested">Nested</span>
      </div>
      {showIgnoreTarget && (
        <button ref={ignoreRef} data-testid="ignored-ref">
          Toggle
        </button>
      )}
      <button data-testid="ignored-selector" data-touch-outside-ignore="true">
        Ignored Selector
      </button>
      <div data-testid="outside">Outside</div>
      <div data-testid="state">
        {isInside ? 'inside' : isOutside ? 'outside' : 'idle'}
      </div>
    </div>
  );
}

describe('react-touch-outside', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('detects outside clicks and ignores inside/nested clicks', () => {
    const onOutside = vi.fn();
    const onInside = vi.fn();
    render(<HookHarness onOutside={onOutside} options={{ onInside }} />);

    expect(screen.getByTestId('state')).toHaveTextContent('idle');

    fireEvent.click(screen.getByTestId('inside'));
    expect(onOutside).not.toHaveBeenCalled();
    expect(onInside).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('state')).toHaveTextContent('inside');

    fireEvent.click(screen.getByTestId('nested'));
    expect(onOutside).not.toHaveBeenCalled();
    expect(onInside).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByTestId('outside'));
    expect(onOutside).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('state')).toHaveTextContent('outside');
  });

  it('does not trigger when enabled is false', () => {
    const onOutside = vi.fn();
    render(<HookHarness onOutside={onOutside} options={{ enabled: false }} />);

    fireEvent.click(screen.getByTestId('outside'));
    expect(onOutside).not.toHaveBeenCalled();
  });

  it('respects ignoreRefs and ignoreSelector', () => {
    const onOutside = vi.fn();
    render(
      <HookHarness
        onOutside={onOutside}
        showIgnoreTarget
        options={{ ignoreSelector: '[data-touch-outside-ignore]' }}
      />
    );

    fireEvent.click(screen.getByTestId('ignored-ref'));
    fireEvent.click(screen.getByTestId('ignored-selector'));
    expect(onOutside).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('outside'));
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it('supports detectEscapeKey option', () => {
    const onOutside = vi.fn();
    render(<HookHarness onOutside={onOutside} options={{ detectEscapeKey: true }} />);

    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onOutside).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it('deduplicates mobile touchstart followed immediately by click', () => {
    const onOutside = vi.fn();
    render(<HookHarness onOutside={onOutside} />);

    const outside = screen.getByTestId('outside');
    fireEvent.touchStart(outside);
    fireEvent.click(outside);

    expect(onOutside).toHaveBeenCalledTimes(1);

    // Subsequent click after dedupe window fires normally
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.click(outside);
    expect(onOutside).toHaveBeenCalledTimes(2);
  });

  it('debounces outside events and cancels timer on unmount', () => {
    const onOutside = vi.fn();
    const { unmount } = render(
      <HookHarness onOutside={onOutside} options={{ debounceMs: 200 }} />
    );

    fireEvent.click(screen.getByTestId('outside'));
    fireEvent.click(screen.getByTestId('outside'));
    expect(onOutside).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onOutside).toHaveBeenCalledTimes(1);

    // Trigger again and unmount before timer fires
    fireEvent.click(screen.getByTestId('outside'));
    unmount();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it('supports array of eventType values', () => {
    const onOutside = vi.fn();
    render(
      <HookHarness onOutside={onOutside} options={{ eventType: ['mousedown', 'pointerdown'] }} />
    );

    fireEvent.mouseDown(screen.getByTestId('outside'));
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it('does not re-attach window listeners when inline callbacks change across re-renders', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    function InlineCallbackComponent() {
      const [count, setCount] = useState(0);
      const { ref } = useTouchOutside(() => {
        setCount((c) => c + 1);
      });
      return (
        <div>
          <div ref={ref} data-testid="box">
            {count}
          </div>
          <button data-testid="rerender" onClick={() => setCount((c) => c + 1)}>
            Rerender
          </button>
        </div>
      );
    }

    render(<InlineCallbackComponent />);
    const initialAddCount = addSpy.mock.calls.filter((c) => c[0] !== 'error').length;

    fireEvent.click(screen.getByTestId('rerender'));
    fireEvent.click(screen.getByTestId('rerender'));
    expect(addSpy.mock.calls.filter((c) => c[0] !== 'error').length).toBe(initialAddCount);
  });

  it('TouchOutside component invokes onOutside once and exposes imperative ref', () => {
    const onOutside = vi.fn();
    const ref = React.createRef<TouchOutsideRef>();

    render(
      <div>
        <TouchOutside ref={ref} onOutside={onOutside} wrapperProps={{ 'data-testid': 'wrapper' }}>
          <span>Content</span>
        </TouchOutside>
        <div data-testid="outside">Outside</div>
      </div>
    );

    expect(ref.current?.element).toBe(screen.getByTestId('wrapper'));

    fireEvent.click(screen.getByTestId('outside'));
    expect(onOutside).toHaveBeenCalledTimes(1);
    expect(ref.current?.isOutside).toBe(true);
  });

  it('supports Shadow DOM via composedPath in containsElement', () => {
    const host = document.createElement('div');
    const child = document.createElement('span');
    const fakeEvent = {
      composedPath: () => [child, host, document.body]
    } as unknown as Event;

    expect(containsElement(host, null, fakeEvent)).toBe(true);
  });

  it('debounce utility supports cancel()', () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 100);

    debounced('a');
    debounced.cancel();
    vi.advanceTimersByTime(200);
    expect(fn).not.toHaveBeenCalled();
  });

  it('handles real open Shadow DOM clicks inside and outside without false outside triggers', () => {
    const onOutside = vi.fn();
    const onInside = vi.fn();

    function ShadowHarness() {
      const { ref } = useTouchOutside<HTMLDivElement>(onOutside, { onInside });
      const hostRef = useRef<HTMLDivElement | null>(null);

      React.useEffect(() => {
        if (hostRef.current && !hostRef.current.shadowRoot) {
          const shadow = hostRef.current.attachShadow({ mode: 'open' });
          const btn = document.createElement('button');
          btn.textContent = 'Shadow Inner Button';
          btn.setAttribute('data-shadow-btn', 'true');
          shadow.appendChild(btn);
        }
      }, []);

      return (
        <div>
          <div ref={ref}>
            <div ref={hostRef} data-testid="shadow-host" />
          </div>
          <div data-testid="outside">Outside</div>
        </div>
      );
    }

    render(<ShadowHarness />);
    const shadowBtn = screen.getByTestId('shadow-host').shadowRoot!.querySelector('button')!;

    act(() => {
      shadowBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    });

    expect(onInside).toHaveBeenCalledTimes(1);
    expect(onOutside).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('outside'));
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it('safely handles invalid or empty ignoreSelector and toggles enabled dynamically', () => {
    const onOutside = vi.fn();
    const { rerender } = render(
      <HookHarness onOutside={onOutside} options={{ enabled: false, ignoreSelector: '[[invalid' }} />
    );

    fireEvent.click(screen.getByTestId('outside'));
    expect(onOutside).not.toHaveBeenCalled();

    rerender(
      <HookHarness onOutside={onOutside} options={{ enabled: true, ignoreSelector: '[[invalid' }} />
    );
    fireEvent.click(screen.getByTestId('outside'));
    expect(onOutside).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('inside'));
    expect(screen.getByTestId('state')).toHaveTextContent('inside');
  });

  it('is SSR-safe via renderToString', () => {
    const html = renderToString(
      <TouchOutside onOutside={() => {}}>
        <span>SSR Safe Content</span>
      </TouchOutside>
    );
    expect(html).toContain('SSR Safe Content');
  });

  describe('layerStack & useDismissableLayer', () => {
    it('createLayerStack manages push, remove, isTop, getDepth, size, and subscribe', () => {
      const stack = createLayerStack();
      const listener = vi.fn();
      const unsub = stack.subscribe!(listener);

      const a = Symbol('a');
      const b = Symbol('b');
      const c = Symbol('c');

      expect(stack.size()).toBe(0);
      expect(stack.getDepth(a)).toBe(0);
      expect(stack.isTop(a)).toBe(false);

      expect(stack.push(a)).toBe(1);
      expect(stack.push(b)).toBe(2);
      expect(stack.push(c)).toBe(3);
      expect(stack.size()).toBe(3);
      expect(stack.isTop(c)).toBe(true);
      expect(stack.isTop(b)).toBe(false);
      expect(stack.getDepth(a)).toBe(1);
      expect(stack.getDepth(b)).toBe(2);
      expect(stack.getDepth(c)).toBe(3);
      expect(listener).toHaveBeenCalledTimes(3);

      // Re-pushing middle layer promotes it to top without duplicating
      expect(stack.push(a)).toBe(3);
      expect(stack.size()).toBe(3);
      expect(stack.isTop(a)).toBe(true);
      expect(stack.getDepth(b)).toBe(1);
      expect(stack.getDepth(c)).toBe(2);
      expect(stack.getDepth(a)).toBe(3);

      // Removing middle layer shifts depths cleanly
      stack.remove(c);
      expect(stack.size()).toBe(2);
      expect(stack.getDepth(c)).toBe(0);
      expect(stack.getDepth(b)).toBe(1);
      expect(stack.getDepth(a)).toBe(2);
      expect(stack.isTop(a)).toBe(true);

      unsub();
      stack.remove(a);
      expect(stack.size()).toBe(1);
      expect(listener).toHaveBeenCalledTimes(5);
    });

    function NestedStackHarness({
      initialModal = true,
      initialDropdown = true,
      initialTooltip = true,
      portalTooltip = false,
      customStack
    }: {
      initialModal?: boolean;
      initialDropdown?: boolean;
      initialTooltip?: boolean;
      portalTooltip?: boolean;
      customStack?: ReturnType<typeof createLayerStack>;
    }) {
      const [modalOpen, setModalOpen] = useState(initialModal);
      const [dropdownOpen, setDropdownOpen] = useState(initialDropdown);
      const [tooltipOpen, setTooltipOpen] = useState(initialTooltip);

      const modalRef = useRef<HTMLDivElement | null>(null);
      const dropdownRef = useRef<HTMLDivElement | null>(null);
      const tooltipRef = useRef<HTMLDivElement | null>(null);

      const modalLayer = useDismissableLayer(modalRef, () => setModalOpen(false), {
        enabled: modalOpen,
        stack: customStack ?? true
      });
      const dropdownLayer = useDismissableLayer(dropdownRef, () => setDropdownOpen(false), {
        enabled: dropdownOpen && modalOpen,
        stack: customStack ?? true
      });
      const tooltipLayer = useDismissableLayer(tooltipRef, () => setTooltipOpen(false), {
        enabled: tooltipOpen && dropdownOpen && modalOpen,
        stack: customStack ?? true
      });

      const tooltipNode =
        modalOpen && dropdownOpen && tooltipOpen ? (
          <div ref={tooltipRef} data-testid="tooltip">
            Tooltip
            <span data-testid="tooltip-meta">
              {`d=${tooltipLayer.depth},top=${String(tooltipLayer.isTopLayer)}`}
            </span>
          </div>
        ) : null;

      return (
        <div>
          <div data-testid="outside-area">Outside Area</div>
          <button data-testid="close-dropdown-btn" onClick={() => setDropdownOpen(false)}>
            Unmount Dropdown
          </button>
          {modalOpen && (
            <div ref={modalRef} data-testid="modal">
              Modal
              <span data-testid="modal-meta">
                {`d=${modalLayer.depth},top=${String(modalLayer.isTopLayer)}`}
              </span>
              {dropdownOpen && (
                <div ref={dropdownRef} data-testid="dropdown">
                  Dropdown
                  <span data-testid="dropdown-meta">
                    {`d=${dropdownLayer.depth},top=${String(dropdownLayer.isTopLayer)}`}
                  </span>
                  {portalTooltip ? createPortal(tooltipNode, document.body) : tooltipNode}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    it('peels off 3-level nested Modal -> Dropdown -> Tooltip one layer per Escape press', () => {
      render(<NestedStackHarness />);

      expect(defaultLayerStack.size()).toBe(3);
      expect(screen.getByTestId('modal-meta')).toHaveTextContent('d=1,top=false');
      expect(screen.getByTestId('dropdown-meta')).toHaveTextContent('d=2,top=false');
      expect(screen.getByTestId('tooltip-meta')).toHaveTextContent('d=3,top=true');

      // 1st Escape closes Tooltip only
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('tooltip')).not.toBeInTheDocument();
      expect(screen.getByTestId('dropdown')).toBeInTheDocument();
      expect(screen.getByTestId('modal')).toBeInTheDocument();
      expect(screen.getByTestId('dropdown-meta')).toHaveTextContent('d=2,top=true');
      expect(defaultLayerStack.size()).toBe(2);

      // 2nd Escape closes Dropdown only
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('dropdown')).not.toBeInTheDocument();
      expect(screen.getByTestId('modal')).toBeInTheDocument();
      expect(screen.getByTestId('modal-meta')).toHaveTextContent('d=1,top=true');
      expect(defaultLayerStack.size()).toBe(1);

      // 3rd Escape closes Modal
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('modal')).not.toBeInTheDocument();
      expect(defaultLayerStack.size()).toBe(0);
    });

    it('dismisses only the topmost layer per outside click and handles portal child clicks cleanly', () => {
      const isolatedStack = createLayerStack();
      render(<NestedStackHarness portalTooltip customStack={isolatedStack} />);

      expect(isolatedStack.size()).toBe(3);

      // Clicking inside portal Tooltip must NOT dismiss Modal or Dropdown even though Tooltip is a portal!
      fireEvent.click(screen.getByTestId('tooltip'));
      expect(screen.getByTestId('modal')).toBeInTheDocument();
      expect(screen.getByTestId('dropdown')).toBeInTheDocument();
      expect(screen.getByTestId('tooltip')).toBeInTheDocument();

      // Clicking inside Dropdown (outside Tooltip) closes ONLY Tooltip
      fireEvent.click(screen.getByTestId('dropdown'));
      expect(screen.queryByTestId('tooltip')).not.toBeInTheDocument();
      expect(screen.getByTestId('dropdown')).toBeInTheDocument();
      expect(screen.getByTestId('modal')).toBeInTheDocument();

      // Clicking outside closes Dropdown next
      fireEvent.click(screen.getByTestId('outside-area'));
      expect(screen.queryByTestId('dropdown')).not.toBeInTheDocument();
      expect(screen.getByTestId('modal')).toBeInTheDocument();

      // Clicking outside again closes Modal
      fireEvent.click(screen.getByTestId('outside-area'));
      expect(screen.queryByTestId('modal')).not.toBeInTheDocument();
      expect(isolatedStack.size()).toBe(0);
    });

    it('preserves stack order cleanly when a middle layer unmounts independently', () => {
      function MiddleUnmountHarness({ showMiddle }: { showMiddle: boolean }) {
        const [modalOpen, setModalOpen] = useState(true);
        const [tooltipOpen, setTooltipOpen] = useState(true);

        const modalRef = useRef<HTMLDivElement | null>(null);
        const middleRef = useRef<HTMLDivElement | null>(null);
        const tooltipRef = useRef<HTMLDivElement | null>(null);

        const m = useDismissableLayer(modalRef, () => setModalOpen(false), { enabled: modalOpen });
        const d = useDismissableLayer(middleRef, () => {}, { enabled: showMiddle });
        const t = useDismissableLayer(tooltipRef, () => setTooltipOpen(false), { enabled: tooltipOpen });

        return (
          <div>
            {modalOpen && (
              <div ref={modalRef} data-testid="modal">
                <span data-testid="m-depth">{`${m.depth}:${m.isTopLayer}`}</span>
              </div>
            )}
            {showMiddle && (
              <div ref={middleRef} data-testid="middle">
                <span data-testid="d-depth">{`${d.depth}:${d.isTopLayer}`}</span>
              </div>
            )}
            {tooltipOpen && (
              <div ref={tooltipRef} data-testid="tooltip">
                <span data-testid="t-depth">{`${t.depth}:${t.isTopLayer}`}</span>
              </div>
            )}
          </div>
        );
      }

      const { rerender } = render(<MiddleUnmountHarness showMiddle={true} />);
      expect(screen.getByTestId('m-depth')).toHaveTextContent('1:false');
      expect(screen.getByTestId('d-depth')).toHaveTextContent('2:false');
      expect(screen.getByTestId('t-depth')).toHaveTextContent('3:true');

      // Unmount middle layer while tooltip remains open
      rerender(<MiddleUnmountHarness showMiddle={false} />);
      expect(screen.queryByTestId('middle')).not.toBeInTheDocument();
      expect(screen.getByTestId('m-depth')).toHaveTextContent('1:false');
      expect(screen.getByTestId('t-depth')).toHaveTextContent('2:true');

      // Next Escape still dismisses Tooltip first, then Modal
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('tooltip')).not.toBeInTheDocument();
      expect(screen.getByTestId('m-depth')).toHaveTextContent('1:true');

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('modal')).not.toBeInTheDocument();
    });

    it('deduplicates mobile touchstart + click across stacked layers and supports TouchOutside stack prop', () => {
      const onModalOutside = vi.fn();
      const onPopoverOutside = vi.fn();

      render(
        <div>
          <div data-testid="outside">Outside</div>
          <TouchOutside stack enableEscape onOutside={onModalOutside}>
            <div data-testid="layer-1">
              <TouchOutside stack enableEscape onOutside={onPopoverOutside}>
                <div data-testid="layer-2">Top</div>
              </TouchOutside>
            </div>
          </TouchOutside>
        </div>
      );

      const outside = screen.getByTestId('outside');
      fireEvent.touchStart(outside);
      fireEvent.click(outside);

      // Only the top layer fires once for the single touch tap
      expect(onPopoverOutside).toHaveBeenCalledTimes(1);
      expect(onModalOutside).not.toHaveBeenCalled();

      // Next Escape still respects top layer while layer-2 remains mounted
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onPopoverOutside).toHaveBeenCalledTimes(2);
      expect(onModalOutside).not.toHaveBeenCalled();
    });

    it('keeps custom createLayerStack instances completely isolated from defaultLayerStack', () => {
      const stackA = createLayerStack();
      const stackB = createLayerStack();
      const stackAListener = vi.fn();
      const defaultListener = vi.fn();
      const unsubA = stackA.subscribe!(stackAListener);
      const unsubDefault = defaultLayerStack.subscribe!(defaultListener);

      function IsolatedStacksHarness({
        showA2 = true,
        showB1 = true
      }: {
        showA2?: boolean;
        showB1?: boolean;
      }) {
        const [defaultOpen1, setDefaultOpen1] = useState(true);
        const [defaultOpen2, setDefaultOpen2] = useState(true);

        const d1Ref = useRef<HTMLDivElement | null>(null);
        const d2Ref = useRef<HTMLDivElement | null>(null);
        const a1Ref = useRef<HTMLDivElement | null>(null);
        const a2Ref = useRef<HTMLDivElement | null>(null);
        const b1Ref = useRef<HTMLDivElement | null>(null);

        const d1 = useDismissableLayer(d1Ref, () => setDefaultOpen1(false), {
          enabled: defaultOpen1,
          stack: true
        });
        const d2 = useDismissableLayer(d2Ref, () => setDefaultOpen2(false), {
          enabled: defaultOpen2 && defaultOpen1,
          stack: true
        });
        const a1 = useDismissableLayer(a1Ref, () => {}, { stack: stackA });
        const a2 = useDismissableLayer(a2Ref, () => {}, { enabled: showA2, stack: stackA });
        const b1 = useDismissableLayer(b1Ref, () => {}, { enabled: showB1, stack: stackB });

        return (
          <div>
            <div data-testid="isolated-outside">Outside</div>
            {defaultOpen1 && (
              <div ref={d1Ref} data-testid="default-1">
                <span data-testid="d1-meta">{`${d1.depth}:${d1.isTopLayer}`}</span>
                {defaultOpen2 && (
                  <div ref={d2Ref} data-testid="default-2">
                    <span data-testid="d2-meta">{`${d2.depth}:${d2.isTopLayer}`}</span>
                  </div>
                )}
              </div>
            )}
            <div ref={a1Ref} data-testid="a1">
              <span data-testid="a1-meta">{`${a1.depth}:${a1.isTopLayer}`}</span>
            </div>
            {showA2 && (
              <div ref={a2Ref} data-testid="a2">
                <span data-testid="a2-meta">{`${a2.depth}:${a2.isTopLayer}`}</span>
              </div>
            )}
            {showB1 && (
              <div ref={b1Ref} data-testid="b1">
                <span data-testid="b1-meta">{`${b1.depth}:${b1.isTopLayer}`}</span>
              </div>
            )}
          </div>
        );
      }

      const { rerender, unmount } = render(<IsolatedStacksHarness />);

      expect(defaultLayerStack.size()).toBe(2);
      expect(stackA.size()).toBe(2);
      expect(stackB.size()).toBe(1);
      expect(screen.getByTestId('d1-meta')).toHaveTextContent('1:false');
      expect(screen.getByTestId('d2-meta')).toHaveTextContent('2:true');
      expect(screen.getByTestId('a1-meta')).toHaveTextContent('1:false');
      expect(screen.getByTestId('a2-meta')).toHaveTextContent('2:true');
      expect(screen.getByTestId('b1-meta')).toHaveTextContent('1:true');

      // Mutating stackA & stackB does not notify or mutate defaultLayerStack
      defaultListener.mockClear();
      stackAListener.mockClear();
      rerender(<IsolatedStacksHarness showA2={false} showB1={false} />);

      expect(stackA.size()).toBe(1);
      expect(stackB.size()).toBe(0);
      expect(stackAListener).toHaveBeenCalled();
      expect(defaultListener).not.toHaveBeenCalled();
      expect(defaultLayerStack.size()).toBe(2);
      expect(screen.getByTestId('d1-meta')).toHaveTextContent('1:false');
      expect(screen.getByTestId('d2-meta')).toHaveTextContent('2:true');
      expect(screen.getByTestId('a1-meta')).toHaveTextContent('1:true');

      // Verify touchstart dedupe map is scoped per LayerStack (dismissing stackA on touchstart
      // does not suppress click dismissal on defaultLayerStack after stackA clears)
      unmount();
      expect(defaultLayerStack.size()).toBe(0);
      expect(stackA.size()).toBe(0);
      expect(stackB.size()).toBe(0);

      function TouchIsolationHarness() {
        const [aOpen, setAOpen] = useState(true);
        const [dOpen, setDOpen] = useState(true);
        const aRef = useRef<HTMLDivElement | null>(null);
        const dRef = useRef<HTMLDivElement | null>(null);

        useDismissableLayer(aRef, () => setAOpen(false), { enabled: aOpen, stack: stackA });
        useDismissableLayer(dRef, () => setDOpen(false), { enabled: dOpen && !aOpen, stack: true });

        return (
          <div>
            <div data-testid="touch-outside">Outside</div>
            {aOpen && <div ref={aRef} data-testid="stack-a-layer">A</div>}
            {dOpen && <div ref={dRef} data-testid="default-layer">D</div>}
          </div>
        );
      }

      render(<TouchIsolationHarness />);
      const touchOutside = screen.getByTestId('touch-outside');
      fireEvent.touchStart(touchOutside);
      fireEvent.touchEnd(touchOutside);
      expect(screen.queryByTestId('stack-a-layer')).not.toBeInTheDocument();
      expect(screen.getByTestId('default-layer')).toBeInTheDocument();

      // Immediate click still dismisses defaultLayerStack layer because stackA's touch record is isolated
      fireEvent.click(touchOutside);
      expect(screen.queryByTestId('default-layer')).not.toBeInTheDocument();

      unsubA();
      unsubDefault();
    });

    it('removes layer when enabled becomes false and re-pushes it to the top when enabled becomes true', () => {
      const onDismissA = vi.fn();
      const onDismissB = vi.fn();

      function ToggleStackHarness({
        enableA,
        enableB
      }: {
        enableA: boolean;
        enableB: boolean;
      }) {
        const refA = useRef<HTMLDivElement | null>(null);
        const refB = useRef<HTMLDivElement | null>(null);

        const layerA = useDismissableLayer(refA, onDismissA, { enabled: enableA, stack: true });
        const layerB = useDismissableLayer(refB, onDismissB, { enabled: enableB, stack: true });

        return (
          <div>
            <div data-testid="outside">Outside</div>
            <div ref={refA} data-testid="layer-a">
              <span data-testid="a-state">{`${layerA.depth}:${layerA.isTopLayer}`}</span>
            </div>
            <div ref={refB} data-testid="layer-b">
              <span data-testid="b-state">{`${layerB.depth}:${layerB.isTopLayer}`}</span>
            </div>
          </div>
        );
      }

      const { rerender } = render(<ToggleStackHarness enableA={true} enableB={true} />);

      expect(defaultLayerStack.size()).toBe(2);
      expect(screen.getByTestId('a-state')).toHaveTextContent('1:false');
      expect(screen.getByTestId('b-state')).toHaveTextContent('2:true');

      // Disable layerA -> removed from stack, layerB becomes sole top layer
      rerender(<ToggleStackHarness enableA={false} enableB={true} />);
      expect(defaultLayerStack.size()).toBe(1);
      expect(screen.getByTestId('a-state')).toHaveTextContent('0:false');
      expect(screen.getByTestId('b-state')).toHaveTextContent('1:true');

      fireEvent.click(screen.getByTestId('outside'));
      expect(onDismissB).toHaveBeenCalledTimes(1);
      expect(onDismissA).not.toHaveBeenCalled();

      // Re-enable layerA while layerB is active -> layerA is re-pushed to top (depth 2)
      onDismissA.mockClear();
      onDismissB.mockClear();
      rerender(<ToggleStackHarness enableA={true} enableB={true} />);
      expect(defaultLayerStack.size()).toBe(2);
      expect(screen.getByTestId('b-state')).toHaveTextContent('1:false');
      expect(screen.getByTestId('a-state')).toHaveTextContent('2:true');

      fireEvent.click(screen.getByTestId('outside'));
      expect(onDismissA).toHaveBeenCalledTimes(1);
      expect(onDismissB).not.toHaveBeenCalled();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onDismissA).toHaveBeenCalledTimes(2);
      expect(onDismissB).not.toHaveBeenCalled();

      // Disable layerA again -> layerB returns to top
      rerender(<ToggleStackHarness enableA={false} enableB={true} />);
      expect(defaultLayerStack.size()).toBe(1);
      expect(screen.getByTestId('b-state')).toHaveTextContent('1:true');

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onDismissB).toHaveBeenCalledTimes(1);
    });

    it('never dismisses stacked top or lower layers when clicking ignoreRefs or ignoreSelector targets', () => {
      const onModalDismiss = vi.fn();
      const onPopoverDismiss = vi.fn();
      const onPopoverInside = vi.fn();

      function IgnoredStackHarness({ showPopover = true }: { showPopover?: boolean }) {
        const modalRef = useRef<HTMLDivElement | null>(null);
        const popoverRef = useRef<HTMLDivElement | null>(null);
        const ignoredTriggerRef = useRef<HTMLButtonElement | null>(null);

        const modalLayer = useDismissableLayer(modalRef, onModalDismiss, { stack: true });
        const popoverLayer = useDismissableLayer(popoverRef, onPopoverDismiss, {
          enabled: showPopover,
          stack: true,
          ignoreRefs: [ignoredTriggerRef],
          ignoreSelector: '[data-ignore-layer="true"]',
          onInside: onPopoverInside
        });

        return (
          <div>
            <button ref={ignoredTriggerRef} data-testid="ignored-trigger">
              <span data-testid="ignored-trigger-child">Anchor Icon</span>
            </button>
            <div data-testid="ignored-selector-box" data-ignore-layer="true">
              <span data-testid="ignored-selector-child">Floating Toolbar</span>
            </div>
            <div data-testid="real-outside">Real Outside</div>

            <div ref={modalRef} data-testid="modal">
              <span data-testid="modal-meta">{`${modalLayer.depth}:${modalLayer.isTopLayer}`}</span>
              {showPopover && (
                <div ref={popoverRef} data-testid="popover">
                  <span data-testid="popover-meta">{`${popoverLayer.depth}:${popoverLayer.isTopLayer}`}</span>
                </div>
              )}
            </div>
          </div>
        );
      }

      const { rerender } = render(<IgnoredStackHarness showPopover={true} />);

      expect(defaultLayerStack.size()).toBe(2);
      expect(screen.getByTestId('popover-meta')).toHaveTextContent('2:true');

      // Clicking ignoredRef target and nested child never dismisses top or lower layer
      fireEvent.click(screen.getByTestId('ignored-trigger'));
      fireEvent.click(screen.getByTestId('ignored-trigger-child'));
      // Clicking ignoreSelector target and nested child never dismisses top or lower layer
      fireEvent.click(screen.getByTestId('ignored-selector-box'));
      fireEvent.click(screen.getByTestId('ignored-selector-child'));
      // Mobile touchstart + click on ignored targets also never dismisses
      fireEvent.touchStart(screen.getByTestId('ignored-trigger'));
      fireEvent.click(screen.getByTestId('ignored-trigger'));

      expect(onPopoverDismiss).not.toHaveBeenCalled();
      expect(onModalDismiss).not.toHaveBeenCalled();
      expect(onPopoverInside).toHaveBeenCalled();
      expect(defaultLayerStack.size()).toBe(2);
      expect(screen.getByTestId('popover-meta')).toHaveTextContent('2:true');

      // Non-ignored outside click still dismisses only the topmost layer
      fireEvent.click(screen.getByTestId('real-outside'));
      expect(onPopoverDismiss).toHaveBeenCalledTimes(1);
      expect(onModalDismiss).not.toHaveBeenCalled();

      // After top popover closes, outside click dismisses base modal
      rerender(<IgnoredStackHarness showPopover={false} />);
      expect(defaultLayerStack.size()).toBe(1);
      expect(screen.getByTestId('modal-meta')).toHaveTextContent('1:true');

      fireEvent.click(screen.getByTestId('real-outside'));
      expect(onModalDismiss).toHaveBeenCalledTimes(1);
    });
  });

  describe('v1.4 pure StrictMode render, cross-realm, ignoreEvents, and detectIframe', () => {
    it('maintains accurate nested layer stack order and size under React.StrictMode', () => {
      const stack = createLayerStack();
      const onDismissModal = vi.fn();
      const onDismissDropdown = vi.fn();
      const onDismissTooltip = vi.fn();

      function StrictTooltip({ open }: { open: boolean }) {
        const ref = useRef<HTMLDivElement | null>(null);
        const { depth, isTopLayer } = useDismissableLayer(ref, onDismissTooltip, {
          enabled: open,
          stack
        });
        if (!open) return null;
        return (
          <div ref={ref} data-testid="strict-tooltip">
            <span data-testid="strict-tooltip-meta">{`${depth}:${isTopLayer}`}</span>
          </div>
        );
      }

      function StrictDropdown({
        open,
        tooltipOpen
      }: {
        open: boolean;
        tooltipOpen: boolean;
      }) {
        const ref = useRef<HTMLDivElement | null>(null);
        const { depth, isTopLayer } = useDismissableLayer(ref, onDismissDropdown, {
          enabled: open,
          stack
        });
        if (!open) return null;
        return (
          <div ref={ref} data-testid="strict-dropdown">
            <span data-testid="strict-dropdown-meta">{`${depth}:${isTopLayer}`}</span>
            <StrictTooltip open={tooltipOpen} />
          </div>
        );
      }

      function StrictModal() {
        const [modalOpen, setModalOpen] = useState(true);
        const [dropdownOpen, setDropdownOpen] = useState(true);
        const [tooltipOpen, setTooltipOpen] = useState(true);
        const ref = useRef<HTMLDivElement | null>(null);

        const { depth, isTopLayer } = useDismissableLayer(
          ref,
          () => {
            onDismissModal();
            setModalOpen(false);
          },
          { enabled: modalOpen, stack }
        );

        return (
          <div>
            <div data-testid="strict-outside">Outside</div>
            {modalOpen && (
              <div ref={ref} data-testid="strict-modal">
                <span data-testid="strict-modal-meta">{`${depth}:${isTopLayer}`}</span>
                <StrictDropdown
                  open={dropdownOpen}
                  tooltipOpen={tooltipOpen}
                />
                <button onClick={() => setTooltipOpen(false)}>Close Tooltip</button>
                <button onClick={() => setDropdownOpen(false)}>Close Dropdown</button>
              </div>
            )}
          </div>
        );
      }

      const { unmount } = render(
        <React.StrictMode>
          <StrictModal />
        </React.StrictMode>
      );

      expect(stack.size()).toBe(3);
      expect(screen.getByTestId('strict-modal-meta')).toHaveTextContent('1:false');
      expect(screen.getByTestId('strict-dropdown-meta')).toHaveTextContent('2:false');
      expect(screen.getByTestId('strict-tooltip-meta')).toHaveTextContent('3:true');

      // Outside click hits only the topmost nested child component (Tooltip), not Modal
      fireEvent.click(screen.getByTestId('strict-outside'));
      expect(onDismissTooltip).toHaveBeenCalledTimes(1);
      expect(onDismissDropdown).not.toHaveBeenCalled();
      expect(onDismissModal).not.toHaveBeenCalled();

      unmount();
      expect(stack.size()).toBe(0);
    });

    it('supports ignoreEvents predicate across click, Escape, and TouchOutside without listener churn', () => {
      const onOutside = vi.fn();
      const addSpy = vi.spyOn(window, 'addEventListener');

      function IgnoreEventsHarness() {
        const [blockAll, setBlockAll] = useState(true);
        const { ref } = useTouchOutside<HTMLDivElement>(onOutside, {
          detectEscapeKey: true,
          ignoreEvents: (event) =>
            blockAll || (event.target as HTMLElement | null)?.dataset?.skip === 'yes'
        });

        return (
          <div>
            <div ref={ref} data-testid="panel">
              Panel
            </div>
            <button data-testid="skip-btn" data-skip="yes">
              Skip
            </button>
            <button data-testid="normal-outside">Outside</button>
            <button data-testid="toggle-block" onClick={() => setBlockAll((v) => !v)}>
              Toggle
            </button>
          </div>
        );
      }

      render(<IgnoreEventsHarness />);
      const initialAdds = addSpy.mock.calls.filter((c) => c[0] !== 'error').length;

      // While blockAll is true, outside clicks and Escape are ignored
      fireEvent.click(screen.getByTestId('normal-outside'));
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onOutside).not.toHaveBeenCalled();

      // Flip blockAll to false -> inline ignoreEvents ref updates without re-binding window listeners
      fireEvent.click(screen.getByTestId('toggle-block'));
      expect(addSpy.mock.calls.filter((c) => c[0] !== 'error').length).toBe(initialAdds);

      // data-skip="yes" still ignored by latest predicate, normal outside fires
      fireEvent.click(screen.getByTestId('skip-btn'));
      expect(onOutside).not.toHaveBeenCalled();

      fireEvent.click(screen.getByTestId('normal-outside'));
      expect(onOutside).toHaveBeenCalledTimes(1);

      // TouchOutside forwards ignoreEvents cleanly
      const onComponentOutside = vi.fn();
      render(
        <div>
          <TouchOutside
            onOutside={onComponentOutside}
            ignoreEvents={(e) => (e.target as HTMLElement | null)?.id === 'ignored-id'}
          >
            <div>Comp</div>
          </TouchOutside>
          <div id="ignored-id" data-testid="comp-ignored">
            Ignored
          </div>
          <div data-testid="comp-outside">Outside</div>
        </div>
      );
      fireEvent.click(screen.getByTestId('comp-ignored'));
      expect(onComponentOutside).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('comp-outside'));
      expect(onComponentOutside).toHaveBeenCalledTimes(1);
    });

    it('detects clicks into external iframes via detectIframe while respecting inside/ignored iframes and layer stack', () => {
      const onOutside = vi.fn();
      const stack = createLayerStack();

      function IframeHarness() {
        const panelRef = useRef<HTMLDivElement | null>(null);
        const ignoredIframeRef = useRef<HTMLIFrameElement | null>(null);

        useDismissableLayer(panelRef, onOutside, {
          stack,
          detectIframe: true,
          ignoreRefs: [ignoredIframeRef],
          ignoreSelector: '[data-ignore-iframe="true"]'
        });

        return (
          <div>
            <div ref={panelRef} data-testid="panel">
              <iframe data-testid="inside-iframe" title="Inside" />
            </div>
            <iframe data-testid="external-iframe" title="External" />
            <iframe ref={ignoredIframeRef} data-testid="ignored-ref-iframe" title="IgnoredRef" />
            <iframe
              data-testid="ignored-selector-iframe"
              data-ignore-iframe="true"
              title="IgnoredSel"
            />
            <button data-testid="regular-btn">Button</button>
          </div>
        );
      }

      render(<IframeHarness />);

      const insideIframe = screen.getByTestId('inside-iframe');
      const externalIframe = screen.getByTestId('external-iframe');
      const ignoredRefIframe = screen.getByTestId('ignored-ref-iframe');
      const ignoredSelectorIframe = screen.getByTestId('ignored-selector-iframe');
      const regularBtn = screen.getByTestId('regular-btn');

      // Focus on regular button -> blur does not fire
      Object.defineProperty(document, 'activeElement', { configurable: true, value: regularBtn });
      fireEvent.blur(window);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).not.toHaveBeenCalled();

      // Focus on inside iframe -> blur does not fire
      Object.defineProperty(document, 'activeElement', { configurable: true, value: insideIframe });
      fireEvent.blur(window);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).not.toHaveBeenCalled();

      // Focus on ignored-ref iframe -> blur does not fire
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        value: ignoredRefIframe
      });
      fireEvent.blur(window);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).not.toHaveBeenCalled();

      // Focus on ignored-selector iframe -> blur does not fire
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        value: ignoredSelectorIframe
      });
      fireEvent.blur(window);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).not.toHaveBeenCalled();

      // Focus on external iframe -> blur fires onOutside!
      Object.defineProperty(document, 'activeElement', { configurable: true, value: externalIframe });
      fireEvent.blur(window);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).toHaveBeenCalledTimes(1);

      delete (document as { activeElement?: Element | null }).activeElement;
    });

    it('supports cross-realm DOM nodes and binds listeners to ownerDocument / ownerDocument.defaultView', () => {
      const iframe = document.createElement('iframe');
      document.body.appendChild(iframe);
      const iframeDoc = iframe.contentDocument!;
      const iframeWin = iframe.contentWindow!;

      const iframeHost = iframeDoc.createElement('div');
      const iframeChild = iframeDoc.createElement('span');
      iframeChild.setAttribute('data-cross-ignore', 'true');
      iframeHost.appendChild(iframeChild);
      iframeDoc.body.appendChild(iframeHost);

      // Cross-realm nodes are NOT instanceof parent window.Node / Element, yet duck-typed guards succeed
      expect(iframeHost instanceof Node).toBe(false);
      expect(isDomNode(iframeHost)).toBe(true);
      expect(isDomElement(iframeHost)).toBe(true);
      expect(containsElement(iframeHost, iframeChild)).toBe(true);
      expect(
        isTargetIgnored(
          { target: iframeChild } as unknown as Event,
          undefined,
          '[data-cross-ignore="true"]'
        )
      ).toBe(true);

      // Listeners bind to iframeWin & iframeDoc when component is mounted in iframeDocument
      const iframeContainer = iframeDoc.createElement('div');
      const iframeOutside = iframeDoc.createElement('div');
      iframeDoc.body.appendChild(iframeContainer);
      iframeDoc.body.appendChild(iframeOutside);

      const onOutside = vi.fn();
      const parentOutside = document.createElement('div');
      document.body.appendChild(parentOutside);

      const { unmount } = render(
        <TouchOutside onOutside={onOutside} detectEscapeKey>
          <div>Cross-Document Box</div>
        </TouchOutside>,
        { container: iframeContainer }
      );

      // Clicking in parent document does NOT trigger iframe-scoped listener
      fireEvent.click(parentOutside);
      expect(onOutside).not.toHaveBeenCalled();

      // Clicking outside inside iframe document triggers via iframeWin
      act(() => {
        iframeOutside.dispatchEvent(new iframeWin.MouseEvent('click', { bubbles: true }));
      });
      expect(onOutside).toHaveBeenCalledTimes(1);

      // Pressing Escape on iframeDoc triggers via ownerDocument
      act(() => {
        iframeDoc.dispatchEvent(new iframeWin.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(onOutside).toHaveBeenCalledTimes(2);

      unmount();
      parentOutside.remove();
      iframe.remove();
    });
  });
});
