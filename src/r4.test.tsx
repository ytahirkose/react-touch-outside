import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { describe, it, expect, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { useDismissableLayer } from './index';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

function mountFrame() {
  const iframe = document.createElement('iframe');
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  const win = doc.defaultView as unknown as typeof window;
  return { iframe, doc, win };
}

describe('layer element committed into another document after the listeners were attached', () => {
  for (const mode of ['always-enabled', 'enabled-open'] as const) {
    it(`${mode}: outside click and Escape inside an iframe document dismiss the layer`, () => {
      const { doc, win } = mountFrame();
      const log: string[] = [];
      let setOpen!: (open: boolean) => void;
      let renders = 0;

      function Popover() {
        renders += 1;
        const [open, set] = useState(false);
        setOpen = set;
        const ref = useRef<HTMLDivElement>(null);
        useDismissableLayer(
          ref,
          (_event, reason) => {
            log.push(reason);
          },
          mode === 'enabled-open' ? { enabled: open } : {}
        );
        return open ? createPortal(<div ref={ref}>popover</div>, doc.body) : null;
      }

      render(<Popover />);
      act(() => setOpen(true));
      const rendersAfterOpen = renders;

      const outside = doc.createElement('span');
      doc.body.appendChild(outside);
      act(() => {
        outside.dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail: 1 }));
      });
      act(() => {
        doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });

      expect(log).toEqual(['pointer', 'escape']);
      // Same render count as 1.8.1 for `enabled: open`; one extra render moves the listeners of
      // the always-enabled layer (1.8.1: 3).
      expect(rendersAfterOpen).toBe(mode === 'always-enabled' ? 4 : 3);
    });
  }

  it('does not re-render a layer whose element stays in the main document', () => {
    let renders = 0;
    let setOpen!: (open: boolean) => void;
    function Popover() {
      renders += 1;
      const [open, set] = useState(false);
      setOpen = set;
      const ref = useRef<HTMLDivElement>(null);
      useDismissableLayer(ref, () => {});
      return open ? <div ref={ref}>popover</div> : null;
    }
    render(<Popover />);
    act(() => setOpen(true));
    // Same as 1.8.1: no extra render when the document does not change.
    expect(renders).toBe(3);
  });
});
