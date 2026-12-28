/**
 * The markdown renderer's code arrives after the page, and the server never has it: until then a fallback stands for
 * the body. It must be the skeleton the renderer itself draws while the page loads, or the page moves on that swap.
 */
import { LoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { lazyMarkdownRenderer } from './lazy-markdown';

const SHAPE = { lines: { phone: 10, md: 10, lg: 10 }, textSize: 'compact' } as const;

const Bound = lazyMarkdownRenderer(SHAPE);

function Page() {
  return (
    <LoadingScope>
      <Bound content="" textSize={SHAPE.textSize} skeletonLines={SHAPE.lines} />
    </LoadingScope>
  );
}

/** The drawn bars and their sizes: no streaming markers around a server's fallback, styles written one way. */
function drawn(html: string): string {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  for (const marker of holder.querySelectorAll('template')) marker.remove();
  for (const el of holder.querySelectorAll<HTMLElement>('[style]')) el.setAttribute('style', el.style.cssText);
  return holder.innerHTML.replace(/<!--.*?-->/g, '');
}

describe('lazyMarkdownRenderer', () => {
  it('draws the same skeleton in the server HTML, while the code loads and once it is there', async () => {
    const served = drawn(renderToString(<Page />));

    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<Page />));
    const waiting = drawn(container.innerHTML);
    await act(async () => {
      await import('./markdown-renderer');
      await vi.dynamicImportSettled();
    });
    const arrived = drawn(container.innerHTML);
    act(() => root.unmount());

    expect(served).not.toBe('');
    expect(waiting).toBe(served);
    expect(arrived).toBe(served);
  });
});
