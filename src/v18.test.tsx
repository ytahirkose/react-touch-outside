import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { isElementIgnored, isBranchTarget, BRANCH_ATTRIBUTE } from './utils';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function nest(depth: number): { root: HTMLElement; leaf: HTMLElement } {
  const root = document.createElement('div');
  let current = root;
  for (let i = 0; i < depth; i += 1) {
    const child = document.createElement('div');
    current.appendChild(child);
    current = child;
  }
  return { root, leaf: current };
}

describe('v1.8.0 fixes', () => {
  describe('ignoreSelector matching is a single pass over composedPath()', () => {
    it('matches an ancestor without calling closest() when the composed path is available', () => {
      const { root, leaf } = nest(30);
      root.setAttribute('data-outside-ignore', '');
      document.body.appendChild(root);
      const closest = vi.spyOn(Element.prototype, 'closest');

      let ignored: boolean | null = null;
      leaf.addEventListener('click', (event) => {
        ignored = isElementIgnored(event.target, undefined, '[data-outside-ignore]', event);
      });
      leaf.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));

      expect(ignored).toBe(true);
      expect(closest).not.toHaveBeenCalled();
    });

    it('still matches Text-node targets, non-matching paths and invalid selectors safely', () => {
      const wrapper = document.createElement('div');
      wrapper.className = 'skip';
      const text = document.createTextNode('hi');
      wrapper.appendChild(text);
      document.body.appendChild(wrapper);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      // No event: falls back to parentElement + closest().
      expect(isElementIgnored(text, undefined, '.skip')).toBe(true);
      expect(isElementIgnored(text, undefined, '.nope')).toBe(false);

      let results: boolean[] = [];
      wrapper.addEventListener('click', (event) => {
        results = [
          isElementIgnored(event.target, undefined, '.skip', event),
          isElementIgnored(event.target, undefined, '.nope', event),
          isElementIgnored(event.target, undefined, '[[invalid', event)
        ];
      });
      wrapper.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(results).toEqual([true, false, false]);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('checks the given target (not the event path) when the target is not on the path', () => {
      // detectIframe passes the focused <iframe> together with the window `blur` event.
      const branch = document.createElement('div');
      branch.setAttribute(BRANCH_ATTRIBUTE, '');
      branch.className = 'ignored-zone';
      const iframe = document.createElement('iframe');
      branch.appendChild(iframe);
      document.body.appendChild(branch);

      let branchResult: boolean | null = null;
      let ignoreResult: boolean | null = null;
      const onBlur = (event: Event) => {
        branchResult = isBranchTarget(iframe, undefined, undefined, event);
        ignoreResult = isElementIgnored(iframe, undefined, '.ignored-zone', event);
      };
      window.addEventListener('blur', onBlur);
      window.dispatchEvent(new FocusEvent('blur'));
      window.removeEventListener('blur', onBlur);

      expect(branchResult).toBe(true);
      expect(ignoreResult).toBe(true);
    });
  });
});

export { React };
