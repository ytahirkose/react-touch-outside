import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { describe, it, expect, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { useDismissableLayer } from './index';

// Documented limit (GUIDE "Other documents"): listeners are attached to the element's document
// when the layer is enabled. These tests pin the 1.8.1 behaviour and the documented workaround.

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

function mountFrame() {
  const iframe = document.createElement('iframe');
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  const win = doc.defaultView as unknown as typeof window;
  return { doc, win };
}

function clickAndEscape(doc: Document, win: typeof window) {
  const outside = doc.createElement('span');
  doc.body.appendChild(outside);
  act(() => {
    outside.dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail: 1 }));
  });
  act(() => {
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
}

describe('layers whose element renders into another document', () => {
  it('always-enabled hook in the parent keeps dismissing on main-document click / Escape (1.8.1)', () => {
    const { doc } = mountFrame();
    const log: string[] = [];
    let setOpen!: (open: boolean) => void;
    function Popover() {
      const [open, set] = useState(false);
      setOpen = set;
      const ref = useRef<HTMLDivElement>(null);
      useDismissableLayer(ref, (_e, reason) => log.push(reason));
      return open ? createPortal(<div ref={ref}>popover</div>, doc.body) : null;
    }
    render(<Popover />);
    act(() => setOpen(true));
    clickAndEscape(document, window);
    expect(log).toEqual(['pointer', 'escape']);
  });

  it('with a stacked main-document layer open, the frame layer (top) is dismissed first (1.8.1)', () => {
    const { doc } = mountFrame();
    const log: string[] = [];
    let setOpen!: (open: boolean) => void;
    function Main() {
      const ref = useRef<HTMLDivElement>(null);
      useDismissableLayer(ref, () => log.push('main'));
      return <div ref={ref}>main layer</div>;
    }
    function Popover() {
      const [open, set] = useState(false);
      setOpen = set;
      const ref = useRef<HTMLDivElement>(null);
      useDismissableLayer(ref, () => log.push('frame'));
      return open ? createPortal(<div ref={ref}>popover</div>, doc.body) : null;
    }
    render(<Main />);
    render(<Popover />);
    act(() => setOpen(true));
    clickAndEscape(document, window);
    expect(log).toEqual(['frame', 'frame']);
  });

  it('workaround: calling the hook in a component rendered inside the frame dismisses on frame events', () => {
    const { doc, win } = mountFrame();
    const log: string[] = [];
    function InFrame() {
      const ref = useRef<HTMLDivElement>(null);
      useDismissableLayer(ref, (_e, reason) => log.push(reason));
      return <div ref={ref}>popover</div>;
    }
    function Host() {
      const [open, set] = useState(false);
      setOpenHost = set;
      return open ? createPortal(<InFrame />, doc.body) : null;
    }
    let setOpenHost!: (open: boolean) => void;
    render(<Host />);
    act(() => setOpenHost(true));
    clickAndEscape(doc, win);
    expect(log).toEqual(['pointer', 'escape']);
  });
});
