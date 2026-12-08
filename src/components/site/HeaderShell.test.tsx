import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderShell } from './HeaderShell';

function scrollTo(y: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: y });
  window.dispatchEvent(new Event('scroll'));
}
const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 10)));

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number);
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
});
afterEach(() => vi.unstubAllGlobals());

describe('HeaderShell (fixed header, owner 2026-12-08)', () => {
  it('stays at the top of the screen', () => {
    const { container } = render(<HeaderShell>menu</HeaderShell>);
    const header = container.querySelector('header')!;
    expect(header.className).toMatch(/\bsticky\b/);
    expect(header.className).toMatch(/\btop-0\b/);
  });

  it('gets smaller once scrolled down and full size again near the top, without flipping in between', async () => {
    const { container } = render(<HeaderShell>menu</HeaderShell>);
    const header = container.querySelector('header')!;
    expect(header).not.toHaveAttribute('data-compact');
    scrollTo(60);
    await flush();
    expect(header).not.toHaveAttribute('data-compact');
    scrollTo(300);
    await flush();
    expect(header).toHaveAttribute('data-compact');
    // The page settling up by the height the header lost must not bring it back to full size.
    scrollTo(60);
    await flush();
    expect(header).toHaveAttribute('data-compact');
    scrollTo(0);
    await flush();
    expect(header).not.toHaveAttribute('data-compact');
  });
});
