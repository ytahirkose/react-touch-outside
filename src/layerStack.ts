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

/**
 * Shared global layer stack used when `stack: true` is passed to `useTouchOutside`,
 * `TouchOutside`, or `useDismissableLayer`.
 */
export const defaultLayerStack: LayerStack = createLayerStack();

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
