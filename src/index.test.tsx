import React, { useRef, useState } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { useTouchOutside, TouchOutside, containsElement, debounce } from './index';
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
    const initialAddCount = addSpy.mock.calls.length;

    fireEvent.click(screen.getByTestId('rerender'));
    fireEvent.click(screen.getByTestId('rerender'));
    expect(addSpy.mock.calls.length).toBe(initialAddCount);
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
});
