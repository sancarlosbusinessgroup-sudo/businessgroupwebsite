import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollArea } from './ScrollArea';

// jsdom has no layout: give the scrolling box a width, a content width and a scroll position by hand.
function layout(el: HTMLElement, { client, scroll, left }: { client: number; scroll: number; left: number }) {
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: client });
  Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scroll });
  Object.defineProperty(el, 'scrollLeft', { configurable: true, writable: true, value: left });
}

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 30)));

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
  // The box fills the screen, so the buttons are placed in view.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 600, left: 0, right: 800, height: 600, width: 800 } as DOMRect);
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ScrollArea (wide tables, owner 2026-12-08)', () => {
  it('is a labelled region keyboard users can focus', () => {
    render(
      <ScrollArea label="Guest invite requests table">
        <table />
      </ScrollArea>,
    );
    const region = screen.getByRole('region', { name: 'Guest invite requests table' });
    expect(region).toHaveAttribute('tabindex', '0');
  });

  it('shows no buttons when everything fits', async () => {
    render(
      <ScrollArea label="Narrow table">
        <table />
      </ScrollArea>,
    );
    layout(screen.getByRole('region'), { client: 800, scroll: 800, left: 0 });
    fireEvent.scroll(window);
    await flush();
    expect(screen.queryByRole('button', { name: /scroll/i })).toBeNull();
  });

  it('offers Scroll right at the start, both in the middle, Scroll left at the end, and scrolls most of a screen', async () => {
    render(
      <ScrollArea label="Wide table">
        <table />
      </ScrollArea>,
    );
    const region = screen.getByRole('region');
    const scrollBy = vi.fn();
    region.scrollBy = scrollBy as unknown as typeof region.scrollBy;

    layout(region, { client: 500, scroll: 1500, left: 0 });
    fireEvent.scroll(region);
    await flush();
    expect(screen.queryByRole('button', { name: 'Scroll left' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Scroll right' }));
    expect(scrollBy).toHaveBeenCalledWith({ left: 400, behavior: 'smooth' });

    layout(region, { client: 500, scroll: 1500, left: 500 });
    fireEvent.scroll(region);
    await flush();
    expect(screen.getByRole('button', { name: 'Scroll left' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scroll right' })).toBeInTheDocument();

    layout(region, { client: 500, scroll: 1500, left: 1000 });
    fireEvent.scroll(region);
    await flush();
    expect(screen.queryByRole('button', { name: 'Scroll right' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Scroll left' }));
    expect(scrollBy).toHaveBeenLastCalledWith({ left: -400, behavior: 'smooth' });
  });

  it('shows the swipe hint until the first swipe', async () => {
    render(
      <ScrollArea label="Wide table">
        <table />
      </ScrollArea>,
    );
    const region = screen.getByRole('region');
    layout(region, { client: 300, scroll: 900, left: 0 });
    fireEvent.scroll(region);
    await flush();
    expect(screen.getByText('Swipe to see more')).toBeInTheDocument();
    layout(region, { client: 300, scroll: 900, left: 60 });
    fireEvent.scroll(region);
    await flush();
    expect(screen.queryByText('Swipe to see more')).toBeNull();
  });
});
