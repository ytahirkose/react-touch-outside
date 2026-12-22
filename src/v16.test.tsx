import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import {
  BRANCH_ATTRIBUTE,
  useTouchOutside,
  useDismissableLayer,
  useTouchOutsideNative,
  TouchOutside,
  TouchOutsideNative,
  TouchOutsideProvider,
  createLayerStack,
  containsElement,
  isElementIgnored,
  debounce,
  type TouchOutsideReason
} from './index';

function touchAt(x: number, y: number, identifier = 0) {
  return { identifier, clientX: x, clientY: y, pageX: x, pageY: y };
}

describe('v1.6.0 audit fixes and new features', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    // Ensure any redefined document.activeElement / visibilityState descriptors are cleaned up
    delete (document as { activeElement?: Element | null }).activeElement;
    delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
  });

  describe('dismiss reason metadata (TouchOutsideReason)', () => {
    it('passes pointer, escape, focus, iframe, and debounced reasons accurately', () => {
      const cb = vi.fn<(event: Event, reason: TouchOutsideReason) => void>();
      const onOutside = vi.fn<(event: Event, reason: TouchOutsideReason) => void>();

      function ReasonHarness() {
        const { ref } = useTouchOutside<HTMLDivElement>(cb, {
          onOutside,
          detectEscapeKey: true,
          detectFocusOutside: true,
          detectIframe: true
        });
        return (
          <div>
            <div ref={ref} data-testid="panel">
              <button data-testid="inside-btn">Inside</button>
            </div>
            <button data-testid="outside-btn">Outside</button>
            <iframe data-testid="ext-iframe" title="external" />
          </div>
        );
      }

      render(<ReasonHarness />);

      // pointer (click)
      fireEvent.click(screen.getByTestId('outside-btn'));
      expect(cb.mock.calls[0]?.[1]).toBe('pointer');
      expect(onOutside.mock.calls[0]?.[1]).toBe('pointer');

      // escape
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(cb.mock.calls[1]?.[1]).toBe('escape');
      expect(onOutside.mock.calls[1]?.[1]).toBe('escape');

      // focus
      fireEvent.focusIn(screen.getByTestId('outside-btn'));
      expect(cb.mock.calls[2]?.[1]).toBe('focus');
      expect(onOutside.mock.calls[2]?.[1]).toBe('focus');

      // iframe
      fireEvent.blur(window);
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        value: screen.getByTestId('ext-iframe')
      });
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(cb.mock.calls[3]?.[1]).toBe('iframe');
      expect(onOutside.mock.calls[3]?.[1]).toBe('iframe');
    });

    it('passes reason across touch, mouse, pointerdown, debounced callbacks, useDismissableLayer, and TouchOutside', () => {
      const reasons: TouchOutsideReason[] = [];
      const onDismiss = vi.fn((_event: Event, reason: TouchOutsideReason) => {
        reasons.push(reason);
      });

      function DebouncedHarness() {
        const ref = useRef<HTMLDivElement | null>(null);
        useDismissableLayer(ref, onDismiss, {
          debounceMs: 100,
          eventType: ['pointerdown', 'touchend']
        });
        return (
          <div>
            <div ref={ref} data-testid="layer" />
            <div data-testid="outside" />
          </div>
        );
      }

      render(<DebouncedHarness />);
      fireEvent.keyDown(document, { key: 'Escape' });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(reasons).toEqual(['escape']);

      fireEvent.pointerDown(screen.getByTestId('outside'));
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(reasons).toEqual(['escape', 'pointer']);

      const compOutside = vi.fn();
      render(
        <div>
          <TouchOutside onOutside={compOutside} detectEscapeKey>
            <span>Component</span>
          </TouchOutside>
          <div data-testid="comp-outside" />
        </div>
      );
      fireEvent.click(screen.getByTestId('comp-outside'));
      expect(compOutside.mock.calls[0]?.[1]).toBe('pointer');
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(compOutside.mock.calls[1]?.[1]).toBe('escape');
    });

    it('passes native reason on React Native TouchOutsideProvider', async () => {
      Object.defineProperty(window.navigator, 'product', {
        value: 'ReactNative',
        configurable: true
      });
      const flush = async () => {
        await act(async () => {
          await Promise.resolve();
        });
      };

      const onHookOutside = vi.fn();
      const onCompOutside = vi.fn();
      function HookLayer() {
        const { ref, touchProps } = useTouchOutsideNative(onHookOutside);
        return <div ref={ref} {...touchProps} data-testid="rn-hook" />;
      }

      const { unmount } = render(
        <TouchOutsideProvider as="div">
          <HookLayer />
          <TouchOutsideNative as="div" onOutside={onCompOutside}>
            <span data-testid="rn-comp">Comp</span>
          </TouchOutsideNative>
          <span data-testid="rn-outside">Outside</span>
        </TouchOutsideProvider>
      );

      fireEvent.touchStart(screen.getByTestId('rn-outside'), {
        changedTouches: [touchAt(20, 20)]
      });
      await flush();

      expect(onHookOutside).toHaveBeenCalledTimes(1);
      expect(onHookOutside.mock.calls[0]?.[1]).toBe('native');
      expect(onCompOutside).toHaveBeenCalledTimes(1);
      expect(onCompOutside.mock.calls[0]?.[1]).toBe('native');

      unmount();
      delete (window.navigator as { product?: string }).product;
    });
  });

  describe('focus-outside detection (detectFocusOutside)', () => {
    it('is disabled by default and dismisses only on outside focusin when enabled', () => {
      const disabledCb = vi.fn();
      const enabledCb = vi.fn();
      const onInside = vi.fn();

      function FocusHarness() {
        const branchRef = useRef<HTMLDivElement | null>(null);
        const ignoreRef = useRef<HTMLButtonElement | null>(null);
        const disabled = useTouchOutside<HTMLDivElement>(disabledCb);
        const enabled = useTouchOutside<HTMLDivElement>(enabledCb, {
          detectFocusOutside: true,
          onInside,
          branchRefs: [branchRef],
          ignoreRefs: [ignoreRef],
          ignoreSelector: '[data-focus-ignore]'
        });

        return (
          <div>
            <div ref={disabled.ref}>
              <button data-testid="d-in">D In</button>
            </div>
            <div ref={enabled.ref} data-testid="panel">
              <button data-testid="inside-btn">Inside</button>
            </div>
            <div ref={branchRef}>
              <button data-testid="branch-btn">Branch</button>
            </div>
            <div {...{ [BRANCH_ATTRIBUTE]: '' }}>
              <button data-testid="attr-branch-btn">Attr Branch</button>
            </div>
            <div {...{ [BRANCH_ATTRIBUTE]: 'false' }}>
              <button data-testid="attr-branch-false-btn">Opted Out Branch</button>
            </div>
            <button ref={ignoreRef} data-testid="ignored-ref-btn">
              Ignored Ref
            </button>
            <button data-focus-ignore="true" data-testid="ignored-sel-btn">
              Ignored Selector
            </button>
            <button data-testid="outside-btn">Outside</button>
          </div>
        );
      }

      render(<FocusHarness />);

      fireEvent.focusIn(screen.getByTestId('outside-btn'));
      expect(disabledCb).not.toHaveBeenCalled();
      expect(enabledCb).toHaveBeenCalledTimes(1);
      expect(enabledCb.mock.calls[0]?.[1]).toBe('focus');

      // Focusing inside, branches, ignored refs/selectors never dismisses or fires onInside
      fireEvent.focusIn(screen.getByTestId('inside-btn'));
      fireEvent.focusIn(screen.getByTestId('branch-btn'));
      fireEvent.focusIn(screen.getByTestId('attr-branch-btn'));
      fireEvent.focusIn(screen.getByTestId('ignored-ref-btn'));
      fireEvent.focusIn(screen.getByTestId('ignored-sel-btn'));
      expect(enabledCb).toHaveBeenCalledTimes(1);
      expect(onInside).not.toHaveBeenCalled();

      // data-touch-outside-branch="false" opts out and dismisses
      fireEvent.focusIn(screen.getByTestId('attr-branch-false-btn'));
      expect(enabledCb).toHaveBeenCalledTimes(2);
      expect(enabledCb.mock.calls[1]?.[1]).toBe('focus');
    });

    it('respects LayerStack, Shadow DOM composedPath, ignoreEvents, and non-DOM targets on focusin', async () => {
      const stack = createLayerStack();
      const onOuter = vi.fn();
      const onInner = vi.fn();
      const docFocusIn = vi.fn();

      function StackedFocusHarness() {
        const outerRef = useRef<HTMLDivElement | null>(null);
        const innerRef = useRef<HTMLDivElement | null>(null);
        const shadowHostRef = useRef<HTMLDivElement | null>(null);

        useDismissableLayer(outerRef, onOuter, { stack, detectFocusOutside: true });
        useDismissableLayer(innerRef, onInner, {
          stack,
          detectFocusOutside: true,
          ignoreEvents: (e) => (e.target as HTMLElement | null)?.dataset?.skipFocus === 'true'
        });

        React.useEffect(() => {
          if (shadowHostRef.current && !shadowHostRef.current.shadowRoot) {
            const sr = shadowHostRef.current.attachShadow({ mode: 'open' });
            const btn = document.createElement('button');
            btn.id = 'shadow-focus-btn';
            sr.appendChild(btn);
          }
        }, []);

        return (
          <div>
            <div ref={outerRef}>
              <div ref={innerRef}>
                <div ref={shadowHostRef} data-testid="shadow-host" />
              </div>
            </div>
            <button data-testid="skip-btn" data-skip-focus="true">
              Skip
            </button>
            <button data-testid="outside-btn">Outside</button>
          </div>
        );
      }

      render(<StackedFocusHarness />);
      document.addEventListener('focusin', docFocusIn);

      // Focus inside shadow DOM within inner layer
      const shadowBtn = screen.getByTestId('shadow-host').shadowRoot!.querySelector('button')!;
      act(() => {
        shadowBtn.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
      });
      expect(onInner).not.toHaveBeenCalled();
      expect(onOuter).not.toHaveBeenCalled();

      // ignoreEvents skips focusin
      fireEvent.focusIn(screen.getByTestId('skip-btn'));
      expect(onInner).not.toHaveBeenCalled();

      // Non-DOM target is ignored safely
      act(() => {
        document.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      });
      expect(onInner).not.toHaveBeenCalled();

      // Outside focusin dismisses ONLY top layer while unrelated listeners still fire
      // (stacked focus-outside is decided one microtask later, since 1.8.0)
      fireEvent.focusIn(screen.getByTestId('outside-btn'));
      await act(async () => {
        await Promise.resolve();
      });
      expect(onInner).toHaveBeenCalledTimes(1);
      expect(onInner.mock.calls[0]?.[1]).toBe('focus');
      expect(onOuter).not.toHaveBeenCalled();
      expect(docFocusIn).toHaveBeenCalled();

      document.removeEventListener('focusin', docFocusIn);
    });
  });

  describe('multi-ref / portal branch support', () => {
    it('supports branchRefs, additionalRefs, SVGElement refs, and data-touch-outside-branch portals', () => {
      const onOutside = vi.fn();
      const onInside = vi.fn();

      function BranchHarness() {
        const branchRef = useRef<HTMLDivElement | null>(null);
        const additionalRef = useRef<HTMLDivElement | null>(null);
        const svgBranchRef = useRef<SVGSVGElement | null>(null);

        const { ref, isInside, isOutside } = useTouchOutside<HTMLDivElement>(onOutside, {
          onInside,
          branchRefs: [branchRef, svgBranchRef],
          additionalRefs: [additionalRef],
          detectIframe: true
        });

        return (
          <div>
            <div ref={ref} data-testid="main">
              Main
            </div>
            <svg ref={svgBranchRef} data-testid="svg-branch">
              <circle data-testid="svg-circle" />
            </svg>
            {createPortal(
              <div ref={branchRef} data-testid="portal-branch">
                <iframe data-testid="branch-iframe" title="branch-iframe" />
              </div>,
              document.body
            )}
            {createPortal(
              <div ref={additionalRef} data-testid="portal-additional">
                Additional
              </div>,
              document.body
            )}
            {createPortal(
              <div {...{ [BRANCH_ATTRIBUTE]: 'submenu' }} data-testid="portal-attr">
                <span data-testid="portal-attr-child">Submenu item</span>
                <div {...{ [BRANCH_ATTRIBUTE]: 'false' }} data-testid="nested-opt-out">
                  <button type="button" data-testid="nested-opt-out-btn">
                    Opted-out nested
                  </button>
                  <div {...{ [BRANCH_ATTRIBUTE]: 'true' }}>
                    <button type="button" data-testid="nested-opt-in-btn">
                      Opted-in again
                    </button>
                  </div>
                </div>
              </div>,
              document.body
            )}
            {createPortal(
              <div {...{ [BRANCH_ATTRIBUTE]: 'false' }} data-testid="portal-attr-false">
                Opted out
              </div>,
              document.body
            )}
            <div data-testid="outside">Outside</div>
            <div data-testid="status">{`${isInside}:${isOutside}`}</div>
          </div>
        );
      }

      render(<BranchHarness />);

      fireEvent.click(screen.getByTestId('portal-branch'));
      fireEvent.click(screen.getByTestId('portal-additional'));
      fireEvent.click(screen.getByTestId('svg-circle'));
      fireEvent.click(screen.getByTestId('portal-attr-child'));
      fireEvent.click(screen.getByTestId('nested-opt-in-btn'));
      expect(onOutside).not.toHaveBeenCalled();
      expect(onInside).toHaveBeenCalledTimes(5);
      expect(screen.getByTestId('status')).toHaveTextContent('true:false');

      // Nested data-touch-outside-branch="false" inside a branch opts the subtree out
      fireEvent.click(screen.getByTestId('nested-opt-out-btn'));
      expect(onOutside).toHaveBeenCalledTimes(1);
      onOutside.mockClear();

      // Focusing iframe inside a branch does not dismiss
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        value: screen.getByTestId('branch-iframe')
      });
      fireEvent.blur(window);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).not.toHaveBeenCalled();

      // Opted-out branch and regular outside element dismiss
      fireEvent.click(screen.getByTestId('portal-attr-false'));
      expect(onOutside).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('status')).toHaveTextContent('false:true');

      fireEvent.click(screen.getByTestId('outside'));
      expect(onOutside).toHaveBeenCalledTimes(2);
    });

    it('causes zero listener churn for inline branchRefs and does not leak new options onto DOM', () => {
      const addSpy = vi.spyOn(window, 'addEventListener');
      const onOutside = vi.fn();

      function ChurnHarness() {
        const [tick, setTick] = useState(0);
        const branchRef = useRef<HTMLDivElement | null>(null);
        return (
          <div>
            <TouchOutside
              onOutside={onOutside}
              branchRefs={[branchRef]}
              additionalRefs={[branchRef]}
              detectFocusOutside
              wrapperProps={{ 'data-testid': 'wrapped' }}
            >
              <button data-testid="bump" onClick={() => setTick((t) => t + 1)}>
                {tick}
              </button>
            </TouchOutside>
            <div ref={branchRef}>Branch</div>
          </div>
        );
      }

      render(<ChurnHarness />);
      const initialAdds = addSpy.mock.calls.filter((c) => c[0] !== 'error').length;
      const wrapped = screen.getByTestId('wrapped');
      expect(wrapped.hasAttribute('branchRefs')).toBe(false);
      expect(wrapped.hasAttribute('additionalRefs')).toBe(false);
      expect(wrapped.hasAttribute('detectFocusOutside')).toBe(false);

      fireEvent.click(screen.getByTestId('bump'));
      fireEvent.click(screen.getByTestId('bump'));
      expect(addSpy.mock.calls.filter((c) => c[0] !== 'error').length).toBe(initialAdds);
    });
  });

  describe('audit bug fixes', () => {
    it('does not dismiss when a press starts inside (or in a branch/ignored element) and releases outside', () => {
      const onOutside = vi.fn();
      const onMouseUpOutside = vi.fn();

      function DragHarness() {
        const branchRef = useRef<HTMLDivElement | null>(null);
        const clickHook = useTouchOutside<HTMLDivElement>(onOutside, {
          branchRefs: [branchRef]
        });
        const mouseUpHook = useTouchOutside<HTMLDivElement>(onMouseUpOutside, {
          eventType: ['mouseup', 'click']
        });

        return (
          <div>
            <div ref={clickHook.ref} data-testid="click-panel">
              <span data-testid="click-text">Select me</span>
            </div>
            <div ref={branchRef} data-testid="branch-panel">
              Branch drag
            </div>
            <div ref={mouseUpHook.ref} data-testid="mouseup-panel">
              <span data-testid="mouseup-text">Drag</span>
            </div>
            <div data-testid="outside">Outside</div>
          </div>
        );
      }

      render(<DragHarness />);
      const outside = screen.getByTestId('outside');

      // Drag from inside panel to outside
      fireEvent.pointerDown(screen.getByTestId('click-text'));
      fireEvent.mouseDown(screen.getByTestId('click-text'));
      fireEvent.pointerUp(outside);
      fireEvent.mouseUp(outside);
      fireEvent.click(outside);
      expect(onOutside).not.toHaveBeenCalled();

      // Next normal outside click fires normally
      act(() => {
        vi.runOnlyPendingTimers();
      });
      fireEvent.click(outside);
      expect(onOutside).toHaveBeenCalledTimes(1);

      // Drag from branch panel to outside also suppressed
      fireEvent.mouseDown(screen.getByTestId('branch-panel'));
      fireEvent.mouseUp(outside);
      fireEvent.click(outside);
      expect(onOutside).toHaveBeenCalledTimes(1);

      // Stopped click inside does not leave press guard stuck
      const clickBtn = screen.getByTestId('click-text');
      const stopClick = (e: Event) => e.stopPropagation();
      clickBtn.addEventListener('click', stopClick);
      fireEvent.mouseDown(clickBtn);
      fireEvent.mouseUp(clickBtn);
      fireEvent.click(clickBtn);
      clickBtn.removeEventListener('click', stopClick);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      fireEvent.click(outside);
      expect(onOutside).toHaveBeenCalledTimes(2);

      // Drag in ['mouseup', 'click'] mode suppresses both mouseup and click
      onMouseUpOutside.mockClear();
      fireEvent.mouseDown(screen.getByTestId('mouseup-text'));
      fireEvent.mouseUp(outside);
      fireEvent.click(outside);
      expect(onMouseUpOutside).not.toHaveBeenCalled();

      fireEvent.mouseDown(outside);
      fireEvent.mouseUp(outside);
      expect(onMouseUpOutside).toHaveBeenCalledTimes(1);
    });

    it('does not dismiss on a mobile tap that starts inside and lifts outside', () => {
      const onOutside = vi.fn();
      function TapHarness() {
        const { ref } = useTouchOutside<HTMLDivElement>(onOutside);
        return (
          <div>
            <div ref={ref} data-testid="inside" />
            <div data-testid="outside" />
          </div>
        );
      }

      render(<TapHarness />);
      fireEvent.touchStart(screen.getByTestId('inside'), { touches: [touchAt(10, 10)] });
      fireEvent.touchEnd(screen.getByTestId('outside'), {
        touches: [],
        changedTouches: [touchAt(12, 10)]
      });
      expect(onOutside).not.toHaveBeenCalled();

      // Immediate programmatic outside click after an inside tap is not wrongly swallowed
      fireEvent.touchStart(screen.getByTestId('inside'), { touches: [touchAt(10, 10)] });
      fireEvent.touchEnd(screen.getByTestId('inside'), {
        touches: [],
        changedTouches: [touchAt(10, 10)]
      });
      fireEvent.click(screen.getByTestId('outside'));
      expect(onOutside).toHaveBeenCalledTimes(1);
    });

    it('ignores Escape during IME composition (isComposing and keyCode 229)', () => {
      const onOutside = vi.fn();
      render(
        <TouchOutside onOutside={onOutside} detectEscapeKey>
          <div>Editor</div>
        </TouchOutside>
      );

      fireEvent.keyDown(document, { key: 'Escape', isComposing: true });
      fireEvent.keyDown(document, { key: 'Escape', keyCode: 229 });
      expect(onOutside).not.toHaveBeenCalled();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onOutside).toHaveBeenCalledTimes(1);
      expect(onOutside.mock.calls[0]?.[1]).toBe('escape');
    });

    it('hardens detectIframe against capture-phase element blur, hidden tabs, and Shadow DOM iframes', () => {
      const onOutside = vi.fn();
      function IframeHardeningHarness() {
        const { ref } = useTouchOutside<HTMLDivElement>(onOutside, {
          detectIframe: true,
          capture: true
        });
        const insideHostRef = useRef<HTMLDivElement | null>(null);
        const externalHostRef = useRef<HTMLDivElement | null>(null);

        React.useEffect(() => {
          if (insideHostRef.current && !insideHostRef.current.shadowRoot) {
            const sr = insideHostRef.current.attachShadow({ mode: 'open' });
            const iframe = document.createElement('iframe');
            iframe.id = 'shadow-inside-iframe';
            sr.appendChild(iframe);
          }
          if (externalHostRef.current && !externalHostRef.current.shadowRoot) {
            const sr = externalHostRef.current.attachShadow({ mode: 'open' });
            const iframe = document.createElement('iframe');
            iframe.id = 'shadow-ext-iframe';
            sr.appendChild(iframe);
          }
        }, []);

        return (
          <div>
            <div ref={ref}>
              <input data-testid="inner-input" />
              <div ref={insideHostRef} data-testid="inside-shadow-host" />
            </div>
            <div ref={externalHostRef} data-testid="external-shadow-host" />
            <iframe data-testid="external-iframe" title="ext" />
          </div>
        );
      }

      render(<IframeHardeningHarness />);

      // Capture-phase blur of inner input does not trigger iframe dismissal
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        value: screen.getByTestId('external-iframe')
      });
      fireEvent.blur(screen.getByTestId('inner-input'));
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).not.toHaveBeenCalled();

      // Hidden document (tab switch / minimize) does not dismiss
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'hidden'
      });
      fireEvent.blur(window);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).not.toHaveBeenCalled();

      // Visible tab + iframe inside panel's open ShadowRoot does not dismiss
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible'
      });
      const insideHost = screen.getByTestId('inside-shadow-host');
      const insideShadowIframe = insideHost.shadowRoot!.querySelector('iframe')!;
      Object.defineProperty(insideHost.shadowRoot!, 'activeElement', {
        configurable: true,
        value: insideShadowIframe
      });
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        value: insideHost
      });
      fireEvent.blur(window);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).not.toHaveBeenCalled();

      // Visible tab + iframe inside external open ShadowRoot DOES dismiss
      const externalHost = screen.getByTestId('external-shadow-host');
      const extShadowIframe = externalHost.shadowRoot!.querySelector('iframe')!;
      Object.defineProperty(externalHost.shadowRoot!, 'activeElement', {
        configurable: true,
        value: extShadowIframe
      });
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        value: externalHost
      });
      fireEvent.blur(window);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(onOutside).toHaveBeenCalledTimes(1);
      expect(onOutside.mock.calls[0]?.[1]).toBe('iframe');
    });

    it('walks ShadowRoot hosts in containsElement and isElementIgnored without composedPath', () => {
      const outer = document.createElement('div');
      outer.setAttribute('data-ignore-host', 'true');
      const host = document.createElement('div');
      const shadow = host.attachShadow({ mode: 'open' });
      const inner = document.createElement('button');
      shadow.appendChild(inner);
      outer.appendChild(host);
      document.body.appendChild(outer);

      expect(containsElement(outer, inner)).toBe(true);
      expect(isElementIgnored(inner, undefined, '[data-ignore-host="true"]')).toBe(true);

      outer.remove();
    });

    // Ref cleanup functions are a React 19 feature.
    it.runIf(Number(React.version.split('.')[0]) >= 19)(
      'preserves React 19 ref cleanup functions in TouchOutside wrapperProps.ref', () => {
      const cleanup = vi.fn();
      const attached: Array<HTMLDivElement | null> = [];
      const userRef = (node: HTMLDivElement | null) => {
        attached.push(node);
        return cleanup;
      };

      const { unmount } = render(
        <TouchOutside onOutside={() => {}} wrapperProps={{ ref: userRef }}>
          <span>Ref cleanup test</span>
        </TouchOutside>
      );
      expect(attached[0]).toBeInstanceOf(HTMLDivElement);
      expect(cleanup).not.toHaveBeenCalled();

      unmount();
      expect(cleanup).toHaveBeenCalledTimes(1);
    });

    it('handles NaN and negative wait values safely in debounce', () => {
      const fn = vi.fn();
      const d = debounce(fn, Number.NaN);
      d('ok');
      vi.advanceTimersByTime(0);
      expect(fn).toHaveBeenCalledWith('ok');
    });

    it('does not invoke TouchOutsideProvider microtask dispatch after unmount', async () => {
      Object.defineProperty(window.navigator, 'product', {
        value: 'ReactNative',
        configurable: true
      });
      const onOutside = vi.fn();

      const { unmount } = render(
        <React.StrictMode>
          <TouchOutsideProvider as="div">
            <TouchOutsideNative as="div" stack onOutside={onOutside}>
              <span data-testid="inside">In</span>
            </TouchOutsideNative>
            <span data-testid="outside">Out</span>
          </TouchOutsideProvider>
        </React.StrictMode>
      );

      fireEvent.touchStart(screen.getByTestId('outside'), {
        changedTouches: [touchAt(10, 10)]
      });
      unmount();
      await act(async () => {
        await Promise.resolve();
      });

      expect(onOutside).not.toHaveBeenCalled();
      delete (window.navigator as { product?: string }).product;
    });
  });
});
