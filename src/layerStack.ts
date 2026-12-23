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
  /** Lazily rebuilt id → index map, so `getDepth` is O(1) between changes. */
  let indexCache: Map<LayerId, number> | null = null;
  /** > 0 while a batch of changes is applied: listeners are notified once at the end. */
  let batchDepth = 0;
  let changedInBatch = false;

  const notify = () => {
    indexCache = null;
    if (batchDepth > 0) {
      changedInBatch = true;
      return;
    }
    for (const listener of Array.from(listeners)) {
      listener();
    }
  };

  const stack: LayerStack = {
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
      if (layers.length < 8) {
        const idx = layers.indexOf(id);
        return idx === -1 ? 0 : idx + 1;
      }
      if (!indexCache) {
        indexCache = new Map();
        for (let i = 0; i < layers.length; i += 1) {
          indexCache.set(layers[i], i);
        }
      }
      const idx = indexCache.get(id);
      return idx === undefined ? 0 : idx + 1;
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

  const batch: BatchUpdates = (apply) => {
    batchDepth += 1;
    try {
      apply();
    } finally {
      batchDepth -= 1;
      if (batchDepth === 0 && changedInBatch) {
        changedInBatch = false;
        notify();
      }
    }
  };
  Object.defineProperty(stack, BATCH_KEY, { value: batch, enumerable: false });
  const layerAt: LayerAt = (index) => layers[index];
  Object.defineProperty(stack, LAYER_AT_KEY, { value: layerAt, enumerable: false });
  return stack;
}

type LayerAt = (index: number) => LayerId | undefined;

/**
 * Internal, cross-copy hook on stacks made by `createLayerStack` (added in 1.8.1): the id at a
 * 0-based position (bottom → top), so the topmost live layer can be found by walking down from
 * the top instead of scanning every registered layer. Custom stacks without it use a full scan.
 */
const LAYER_AT_KEY = Symbol.for('react-touch-outside.stack.at.v1');

/** @internal The `layerAt` hook of `stack`, or `null` for stacks without it. */
export function getLayerAt(stack: LayerStack): LayerAt | null {
  const layerAt = (stack as unknown as Record<symbol, unknown>)[LAYER_AT_KEY];
  return typeof layerAt === 'function' ? (layerAt as LayerAt) : null;
}

type BatchUpdates = (apply: () => void) => void;

/**
 * Internal, cross-copy hook on stacks made by `createLayerStack`: apply several push/remove
 * calls and notify subscribers once. Custom stacks without it are updated call by call.
 */
const BATCH_KEY = Symbol.for('react-touch-outside.stack.batch.v1');

/** @internal Apply `apply` to `stack` with a single subscriber notification when supported. */
export function batchStackUpdates(stack: LayerStack, apply: () => void): void {
  const batch = (stack as unknown as Record<symbol, unknown>)[BATCH_KEY];
  if (typeof batch === 'function') {
    (batch as BatchUpdates)(apply);
  } else {
    apply();
  }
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
    typeof stack.size === 'function' &&
    (stack.subscribe === undefined || typeof stack.subscribe === 'function')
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
 * fields may only be added (never renamed or re-typed) while the key stays `v1`. A newer copy
 * must not require an added field in `isSharedRegistry` (an older copy may have created the
 * registry): it adds a missing field lazily to the existing object instead.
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

/** A `WeakMap`-like collection: every method the registry calls must exist. */
function isWeakMapLike(value: unknown): boolean {
  const collection = value as {
    get?: unknown;
    set?: unknown;
    has?: unknown;
    delete?: unknown;
  } | null;
  return (
    typeof collection === 'object' &&
    collection !== null &&
    typeof collection.get === 'function' &&
    typeof collection.set === 'function' &&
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
    isWeakMapLike(registry.handledEvents) &&
    isWeakMapLike(registry.layerLiveness) &&
    isWeakMapLike(registry.stackTouchRecords) &&
    isWeakMapLike(registry.commitBatches) &&
    typeof registry.seq === 'object' &&
    registry.seq !== null &&
    Number.isFinite(registry.seq.value)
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
  let existing: unknown;
  try {
    existing = holder[REGISTRY_KEY];
    if (isSharedRegistry(existing)) {
      return existing;
    }
  } catch {
    // A throwing getter / Proxy under the key: never let it break module evaluation.
    return createSharedRegistry();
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

/** @internal Next render-order sequence number (call from `useMemo` keyed on `enabled` + stack). */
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
  batchStackUpdates(stack, () => insertInRenderOrder(stack, batch as CommitBatchEntry[], entry));
}

function insertInRenderOrder(
  stack: LayerStack,
  batch: CommitBatchEntry[],
  entry: CommitBatchEntry
): void {
  stack.push(entry.id);

  // `batch` is kept in stack order (bottom → top): every entry is pushed through here and
  // re-pushed in batch order. Insert the new entry below the first entry it must sit under —
  // one linear scan; the re-pushes below notify subscribers once.
  let insertAt = -1;
  for (let i = 0; i < batch.length; i += 1) {
    if (belongsBelow(entry, batch[i])) {
      insertAt = i;
      break;
    }
  }
  if (insertAt === -1) {
    batch.push(entry);
    return;
  }
  batch.splice(insertAt, 0, entry);
  for (let i = insertAt + 1; i < batch.length; i += 1) {
    const item = batch[i];
    // Never resurrect a layer that was removed from the stack by other means.
    if (stack.getDepth(item.id) > 0) {
      stack.remove(item.id);
      stack.push(item.id);
    }
  }
}

/**
 * Whether `a` must sit below `b`: ancestors (DOM or native) below their descendants, otherwise
 * render order (parents render before children, portaled ones included).
 */
function belongsBelow(a: CommitBatchEntry, b: CommitBatchEntry): boolean {
  if (isAncestorEntry(a, b)) {
    return true;
  }
  if (isAncestorEntry(b, a)) {
    return false;
  }
  return a.seq < b.seq;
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
