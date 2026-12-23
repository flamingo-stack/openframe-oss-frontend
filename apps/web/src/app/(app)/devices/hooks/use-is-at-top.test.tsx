import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useIsAtTop } from './use-is-at-top';

const observed = new Map<Element, () => void>();
const disconnect = vi.fn();
let toolbarBottom = 100;
let container: HTMLDivElement;
let root: Root;

function List() {
  const { ref, atTop } = useIsAtTop<HTMLDivElement>();
  return (
    <main>
      <div data-table-frame>
        <div data-table-frame-toolbar />
        <section>
          <div ref={ref} data-sentinel />
        </section>
        <output>{atTop ? 'top' : 'scrolled'}</output>
      </div>
    </main>
  );
}

const shown = () => container.querySelector('output')?.textContent;

describe('useIsAtTop', () => {
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    toolbarBottom = 100;
    observed.clear();
    disconnect.mockClear();
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
      run(0);
      return 0;
    });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly report: () => void) {}
        observe(element: Element) {
          observed.set(element, this.report);
        }
        disconnect = disconnect;
      },
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.hasAttribute('data-table-frame-toolbar')) return new DOMRect(0, 0, 500, toolbarBottom);
      return new DOMRect(0, this.hasAttribute('data-sentinel') ? 100 : 0, 500, 0);
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<List />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('measures again when the table narrows with no scroll and no window resize', () => {
    expect(shown()).toBe('top');

    const frame = container.querySelector('[data-table-frame]') as Element;
    toolbarBottom = 160;
    act(() => observed.get(frame)?.());
    expect(shown()).toBe('scrolled');

    toolbarBottom = 100;
    act(() => observed.get(frame)?.());
    expect(shown()).toBe('top');
  });

  it('stops watching the table when the list goes', () => {
    act(() => root.render(null));
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
