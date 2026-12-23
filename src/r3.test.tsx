import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { flushSync } from 'react-dom';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useTouchOutside, createLayerStack, defaultLayerStack } from './index';

const REGISTRY_KEY = Symbol.for('react-touch-outside.registry.v1');

afterEach(() => {
  vi.restoreAllMocks();
});

function fakeStack(extra: Record<string, unknown> = {}) {
  return {
    push: () => 1,
    remove: () => {},
    isTop: () => false,
    getDepth: () => 0,
    size: () => 0,
    ...extra
  };
}

async function importWithRegistry(value: unknown) {
  const holder = globalThis as unknown as Record<symbol, unknown>;
  const original = Object.getOwnPropertyDescriptor(holder, REGISTRY_KEY);
  delete holder[REGISTRY_KEY];
  holder[REGISTRY_KEY] = value;
  try {
    vi.resetModules();
    return await import('./layerStack');
  } finally {
    delete holder[REGISTRY_KEY];
    if (original) {
      Object.defineProperty(holder, REGISTRY_KEY, original);
    }
  }
}

describe('1.8.1: shared registry shape validation', () => {
  const valid = () => ({
    version: 1,
    defaultLayerStack: fakeStack(),
    handledEvents: new WeakMap(),
    layerLiveness: new WeakMap(),
    stackTouchRecords: new WeakMap(),
    commitBatches: new WeakMap(),
    seq: { value: 0 }
  });

  it('adopts a fully compatible registry', async () => {
    const registry = valid();
    const copy = await importWithRegistry(registry);
    expect(copy.defaultLayerStack).toBe(registry.defaultLayerStack);
  });

  it.each([
    ['collections without get/set (Set / WeakSet)', { handledEvents: new WeakSet(), layerLiveness: new Set() }],
    ['a non-finite render counter', { seq: { value: Number.NaN } }],
    ['a stack whose subscribe is not a function', { defaultLayerStack: fakeStack({ subscribe: true }) }]
  ])('falls back to a private registry for %s', async (_label, patch) => {
    const foreign = { ...valid(), ...patch };
    const copy = await importWithRegistry(foreign);
    expect(copy.defaultLayerStack).not.toBe(foreign.defaultLayerStack);
    expect(copy.defaultLayerStack).not.toBe(defaultLayerStack);
    // The private registry must be fully usable.
    expect(() => copy.markEventHandledByStack(copy.defaultLayerStack, new Event('click'))).not.toThrow();
    expect(() => copy.pushLayerInRenderOrder(copy.defaultLayerStack, { id: 'x', seq: copy.nextLayerSeq() })).not.toThrow();
    expect(copy.defaultLayerStack.getDepth('x')).toBe(1);
  });
});

describe('1.8.1: per-event top-layer computation', () => {
  it('an outside click costs O(n), not O(n²), stack lookups with many mounted stacked layers', () => {
    const counting = createLayerStack();
    let getDepthCalls = 0;
    const getDepth = counting.getDepth.bind(counting);
    counting.getDepth = (id) => {
      getDepthCalls += 1;
      return getDepth(id);
    };
    const N = 200;
    const calls: number[] = [];
    function Row({ index }: { index: number }) {
      const { ref } = useTouchOutside(() => calls.push(index), { stack: counting });
      return <div ref={ref}>row {index}</div>;
    }
    render(
      <div>
        {Array.from({ length: N }, (_, i) => (
          <Row key={i} index={i} />
        ))}
        <button data-testid="outside">outside</button>
      </div>
    );
    getDepthCalls = 0;
    fireEvent.click(screen.getByTestId('outside'));
    // Only the top layer reacts.
    expect(calls).toEqual([N - 1]);
    expect(getDepthCalls).toBeLessThan(N * 10);

    getDepthCalls = 0;
    fireEvent.click(screen.getByTestId('outside'));
    expect(calls).toEqual([N - 1, N - 1]);
    expect(getDepthCalls).toBeLessThan(N * 10);
  });

  it('a dormant layer that becomes live during the outside click is the top layer (1.8.0 semantics)', () => {
    const stack = createLayerStack();
    const calls: string[] = [];
    let openD: (open: boolean) => void = () => {};
    function L({ name }: { name: string }) {
      const { ref } = useTouchOutside(() => calls.push(name), { stack });
      return <div ref={ref}>{name}</div>;
    }
    function M() {
      const { ref } = useTouchOutside(() => {
        calls.push('M-opens-D');
        flushSync(() => openD(true));
      });
      return <div ref={ref}>M</div>;
    }
    function D() {
      const [open, setOpen] = React.useState(false);
      openD = setOpen;
      const { ref } = useTouchOutside(() => calls.push('D'), { stack });
      return open ? <div ref={ref}>D</div> : null;
    }
    render(
      <div>
        <L name="A" />
        <M />
        <L name="B" />
        <D />
        <button data-testid="out-stale">out</button>
      </div>
    );
    expect(stack.size()).toBe(3);
    act(() => {
      fireEvent.click(screen.getByTestId('out-stale'));
    });
    expect(calls).toEqual(['M-opens-D', 'D']);
  });

  it('a layer removed while the event is dispatched is not used as the cached top', () => {
    const stack = createLayerStack();
    const parent = vi.fn();
    const child = vi.fn();
    function Layers({ showChild }: { showChild: boolean }) {
      const p = useTouchOutside(parent, { stack });
      const c = useTouchOutside(child, { stack, enabled: showChild });
      return (
        <div>
          <div ref={p.ref}>parent</div>
          {showChild && <div ref={c.ref}>child</div>}
          <button data-testid="out">out</button>
        </div>
      );
    }
    const { rerender } = render(<Layers showChild />);
    fireEvent.click(screen.getByTestId('out'));
    expect(child).toHaveBeenCalledTimes(1);
    expect(parent).not.toHaveBeenCalled();
    rerender(<Layers showChild={false} />);
    fireEvent.click(screen.getByTestId('out'));
    expect(parent).toHaveBeenCalledTimes(1);
    expect(child).toHaveBeenCalledTimes(1);
  });
});
