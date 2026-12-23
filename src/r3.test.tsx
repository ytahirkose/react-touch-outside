import { describe, it, expect, vi, afterEach } from 'vitest';
import { defaultLayerStack } from './index';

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
