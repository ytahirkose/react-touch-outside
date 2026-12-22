import { containsElement } from './utils';

/** Identifier of a layer inside a {@link LayerStack}. Hooks use unique symbols internally. */
export type LayerId = symbol | string;

/**
 * LIFO stack used to decide which nested overlay handles an outside click / `Escape`.
 * Create isolated stacks with {@link createLayerStack}; you can also push your own ids to make
 * non-library overlays block the layers below them.
 */
export interface LayerStack {
  /** Push `id` on top (moving it if already present). Returns the new size. */
  push(id: LayerId): number;
  /** Remove `id` wherever it is. No-op when absent. */
  remove(id: LayerId): void;
  /** Whether `id` is the topmost entry. */
  isTop(id: LayerId): boolean;
  /** 1-based position of `id` (0 when absent). */
  getDepth(id: LayerId): number;
  /** Number of registered layers. */
  size(): number;
  /** Subscribe to push/remove changes. Returns an unsubscribe function. */
  subscribe?(listener: () => void): () => void;
}

/**
 * Creates an isolated LIFO layer stack for coordinating nested modals, dropdowns, popovers, and tooltips.
 *
 * @example
 * ```tsx
 * const editorStack = createLayerStack();
 * useTouchOutside(close, { stack: editorStack }); // independent of defaultLayerStack
 * ```
 */
export function createLayerStack(): LayerStack {
  const layers: LayerId[] = [];
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of Array.from(listeners)) {
      listener();
    }
  };

  return {
    push(id: LayerId): number {
      const existingIdx = layers.indexOf(id);
      if (existingIdx !== -1) {
        if (existingIdx === layers.length - 1) {
          return layers.length;
        }
        layers.splice(existingIdx, 1);
      }
      layers.push(id);
      notify();
      return layers.length;
    },

    remove(id: LayerId): void {
      const idx = layers.indexOf(id);
      if (idx === -1) {
        return;
      }
      layers.splice(idx, 1);
      notify();
    },

    isTop(id: LayerId): boolean {
      return layers.length > 0 && layers[layers.length - 1] === id;
    },

    getDepth(id: LayerId): number {
      const idx = layers.indexOf(id);
      return idx === -1 ? 0 : idx + 1;
    },

    size(): number {
      return layers.length;
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

function isLayerStack(value: unknown): value is LayerStack {
  const stack = value as Partial<LayerStack> | null;
  return (
    typeof stack === 'object' &&
    stack !== null &&
    typeof stack.push === 'function' &&
    typeof stack.remove === 'function' &&
    typeof stack.isTop === 'function' &&
    typeof stack.getDepth === 'function' &&
    typeof stack.size === 'function'
  );
}

/** @internal Entry recorded for layers pushed during the same synchronous commit. */
export interface CommitBatchEntry {
  id: LayerId;
  /** Render-order sequence (parents render before children, earlier siblings first). */
  seq: number;
  /** DOM element of a web layer (used to keep DOM descendants above their ancestors). */
  element?: Element | null;
  /** Enclosing native layer ids (React Native `TouchOutsideNative` nesting). */
  ancestors?: readonly LayerId[];
}

/** @internal Per-stack record of the last touch that dismissed a layer (compat mouse dedupe). */
export interface StackTouchRecord {
  time: number;
  /** Compatibility mouse event types already swallowed for this touch. */
  dedupedTypes: Set<string>;
  /** The swallowed events themselves, so every layer listener skips the same event. */
  dedupedEvents: Set<Event>;
}

/**
 * @internal State shared by every copy of this package loaded in one JavaScript realm (ESM and
 * CJS builds, or two installed versions), so they coordinate on the same `defaultLayerStack`
 * and see the same handled events. The key is versioned: `v1` is a cross-version contract, so
 * fields may only be added (never renamed or re-typed) while the key stays `v1`.
 */
export interface SharedRegistry {
  version: 1;
  defaultLayerStack: LayerStack;
  /** Per stack: events already handled by its top layer (lower layers of that stack skip them). */
  handledEvents: WeakMap<LayerStack, WeakSet<Event>>;
  /** Per-stack liveness probes: a registered layer is "dormant" while its element is unmounted. */
  layerLiveness: WeakMap<LayerStack, Map<LayerId, () => boolean>>;
  stackTouchRecords: WeakMap<LayerStack, StackTouchRecord>;
  commitBatches: WeakMap<LayerStack, CommitBatchEntry[]>;
  /** Monotonic render-order counter shared by all copies. */
  seq: { value: number };
}

const REGISTRY_KEY = Symbol.for('react-touch-outside.registry.v1');

function isWeakCollection(value: unknown): boolean {
  const collection = value as { has?: unknown; delete?: unknown } | null;
  return (
    typeof collection === 'object' &&
    collection !== null &&
    typeof collection.has === 'function' &&
    typeof collection.delete === 'function'
  );
}

function isSharedRegistry(value: unknown): value is SharedRegistry {
  const registry = value as Partial<SharedRegistry> | null;
  return (
    typeof registry === 'object' &&
    registry !== null &&
    registry.version === 1 &&
    isLayerStack(registry.defaultLayerStack) &&
    isWeakCollection(registry.handledEvents) &&
    isWeakCollection(registry.layerLiveness) &&
    isWeakCollection(registry.stackTouchRecords) &&
    isWeakCollection(registry.commitBatches) &&
    typeof registry.seq === 'object' &&
    registry.seq !== null &&
    typeof registry.seq.value === 'number'
  );
}

function createSharedRegistry(): SharedRegistry {
  return {
    version: 1,
    defaultLayerStack: createLayerStack(),
    handledEvents: new WeakMap(),
    layerLiveness: new WeakMap(),
    stackTouchRecords: new WeakMap(),
    commitBatches: new WeakMap(),
    seq: { value: 0 }
  };
}

function resolveSharedRegistry(): SharedRegistry {
  const holder = (typeof globalThis === 'object' ? globalThis : {}) as Record<symbol, unknown>;
  const existing = holder[REGISTRY_KEY];
  if (isSharedRegistry(existing)) {
    return existing;
  }
  const registry = createSharedRegistry();
  if (existing === undefined) {
    try {
      Object.defineProperty(holder, REGISTRY_KEY, {
        value: registry,
        configurable: true,
        enumerable: false,
        writable: false
      });
    } catch {
      // Frozen global: fall back to a module-local registry.
    }
  }
  // Something else (or an incompatible shape) owns the key: never overwrite it, stay private.
  return registry;
}

/** @internal */
export const sharedRegistry: SharedRegistry = resolveSharedRegistry();

/**
 * Shared global layer stack used when `stack: true` is passed to `useTouchOutside`,
 * `TouchOutside`, or `useDismissableLayer`. Shared by the ESM and CJS builds (and by other
 * installed 1.8+ copies) through a versioned `globalThis` registry.
 */
export const defaultLayerStack: LayerStack = sharedRegistry.defaultLayerStack;

/** @internal Whether `event` was already handled by a layer of `stack`. */
export function isEventHandledByStack(stack: LayerStack, event: Event): boolean {
  return sharedRegistry.handledEvents.get(stack)?.has(event) ?? false;
}

/** @internal Mark `event` as handled by the top layer of `stack` (other stacks are unaffected). */
export function markEventHandledByStack(stack: LayerStack, event: Event): void {
  let handled = sharedRegistry.handledEvents.get(stack);
  if (!handled) {
    handled = new WeakSet();
    sharedRegistry.handledEvents.set(stack, handled);
  }
  handled.add(event);
}

/** @internal Next render-order sequence number (call from a `useState` initializer). */
export function nextLayerSeq(): number {
  sharedRegistry.seq.value += 1;
  return sharedRegistry.seq.value;
}

function isAncestorEntry(a: CommitBatchEntry, b: CommitBatchEntry): boolean {
  if (b.ancestors && b.ancestors.includes(a.id)) {
    return true;
  }
  const outer = a.element;
  const inner = b.element;
  return Boolean(outer && inner && outer !== inner && containsElement(outer, inner));
}

/**
 * @internal Remove `id` from the current commit batch of `stack` (on cleanup).
 */
export function removeCommitBatchEntry(stack: LayerStack, id: LayerId): void {
  const batch = sharedRegistry.commitBatches.get(stack);
  if (!batch) {
    return;
  }
  const idx = batch.findIndex((entry) => entry.id === id);
  if (idx !== -1) {
    batch.splice(idx, 1);
  }
}

/**
 * @internal Push a layer and keep the layers registered in the same synchronous commit in
 * render order. React runs child layout effects before their parents', so a plain push would put
 * a parent above a child that mounted in the same commit (portaled children included). Layers
 * of one batch are ordered by render sequence, then DOM / native ancestors are kept below their
 * descendants.
 */
export function pushLayerInRenderOrder(stack: LayerStack, entry: CommitBatchEntry): void {
  let batch = sharedRegistry.commitBatches.get(stack);
  if (!batch) {
    const created: CommitBatchEntry[] = [];
    batch = created;
    sharedRegistry.commitBatches.set(stack, created);
    Promise.resolve().then(() => {
      if (sharedRegistry.commitBatches.get(stack) === created) {
        sharedRegistry.commitBatches.delete(stack);
      }
    });
  }

  removeCommitBatchEntry(stack, entry.id);
  stack.push(entry.id);
  batch.push(entry);

  const live = batch.filter((item) => stack.getDepth(item.id) > 0);
  if (live.length < 2) {
    return;
  }

  const desired = [...live].sort((a, b) => a.seq - b.seq);
  // Ancestors must sit below descendants even if render order says otherwise
  // (e.g. two hooks in one component declared child-first).
  for (let guard = 0; guard < desired.length * desired.length; guard += 1) {
    let moved = false;
    for (let i = 0; i < desired.length && !moved; i += 1) {
      for (let j = i + 1; j < desired.length; j += 1) {
        if (isAncestorEntry(desired[j], desired[i])) {
          const [ancestor] = desired.splice(j, 1);
          desired.splice(i, 0, ancestor);
          moved = true;
          break;
        }
      }
    }
    if (!moved) {
      break;
    }
  }

  const current = [...live].sort((a, b) => stack.getDepth(a.id) - stack.getDepth(b.id));
  const firstMismatch = desired.findIndex((item, index) => item !== current[index]);
  if (firstMismatch === -1) {
    return;
  }
  for (const item of desired.slice(firstMismatch)) {
    stack.remove(item.id);
    stack.push(item.id);
  }
}

/** @internal Resolves the `stack` option to a concrete `LayerStack` or `null`. */
export function resolveLayerStack(stack?: boolean | LayerStack): LayerStack | null {
  if (stack === true) {
    return defaultLayerStack;
  }
  if (stack && typeof stack === 'object') {
    return stack;
  }
  return null;
}
