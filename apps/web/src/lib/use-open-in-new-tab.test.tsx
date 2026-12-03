/**
 * `useOpenInNewTab`: a URL resolved after the click opens in a new tab. In a browser the tab opens inside the click and
 * is pointed at the URL when it arrives (closed, with a toast, when it does not); the desktop shell gets no blank tab,
 * only the URL once it is known, which it hands to the system browser.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { useOpenInNewTab } from './use-open-in-new-tab';

const env = vi.hoisted(() => ({ desktop: false, toast: vi.fn() }));

vi.mock('./platform', () => ({ isDesktopShell: () => env.desktop }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: env.toast }) }));

let container: HTMLDivElement;
let root: Root;
let open: MockInstance<typeof window.open>;
const last: { open: ReturnType<typeof useOpenInNewTab> | null } = { open: null };

function Probe() {
  const opener = useOpenInNewTab();
  useEffect(() => {
    last.open = opener;
  });
  return null;
}

function openInNewTab(resolveUrl: () => Promise<string | null | undefined>): Promise<void> {
  if (!last.open) throw new Error('the hook did not render');
  return last.open(resolveUrl);
}

/** A tab as `window.open('')` hands it back: a handle to point and close. */
function blankTab() {
  return { opener: window as Window | null, location: { href: 'about:blank' }, close: vi.fn() };
}

/** A URL that arrives when the test says. */
function deferred() {
  let resolve!: (url: string) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  env.desktop = false;
  env.toast.mockReset();
  open = vi.spyOn(window, 'open').mockReturnValue(null);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Probe />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  open.mockRestore();
});

describe('useOpenInNewTab in a browser', () => {
  it('opens the tab inside the click, cut off from this window, and points it at the URL when it arrives', async () => {
    const tab = blankTab();
    open.mockReturnValue(tab as unknown as Window);
    const url = deferred();

    const opening = openInNewTab(() => url.promise);
    // Before the round trip: a window opened after it is a popup the browser blocks.
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.opener).toBeNull();
    expect(tab.location.href).toBe('about:blank');

    url.resolve('https://storage/inline.pdf');
    await opening;
    expect(tab.location.href).toBe('https://storage/inline.pdf');
    expect(open).toHaveBeenCalledTimes(1);
    expect(tab.close).not.toHaveBeenCalled();
    expect(env.toast).not.toHaveBeenCalled();
  });

  it('closes the tab and says why when the URL cannot be had', async () => {
    const tab = blankTab();
    open.mockReturnValue(tab as unknown as Window);

    await openInNewTab(() => Promise.reject(new Error('Attachment not found')));
    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(env.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Open Failed', description: 'Attachment not found', variant: 'destructive' }),
    );

    await openInNewTab(() => Promise.resolve(null));
    expect(tab.close).toHaveBeenCalledTimes(2);
    expect(env.toast).toHaveBeenLastCalledWith(expect.objectContaining({ description: 'No URL returned' }));
  });

  it('tries the URL itself once it arrives when the browser blocked the tab', async () => {
    await openInNewTab(() => Promise.resolve('https://storage/inline.txt'));
    expect(open).toHaveBeenNthCalledWith(1, '', '_blank');
    expect(open).toHaveBeenLastCalledWith('https://storage/inline.txt', '_blank', 'noopener,noreferrer');
  });
});

describe('useOpenInNewTab in the desktop shell', () => {
  beforeEach(() => {
    env.desktop = true;
  });

  it('opens no blank tab, and opens the URL once it is known, which the shell hands to the system browser', async () => {
    const url = deferred();
    const opening = openInNewTab(() => url.promise);
    expect(open).not.toHaveBeenCalled();

    url.resolve('https://storage/inline.pdf');
    await opening;
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('https://storage/inline.pdf', '_blank', 'noopener,noreferrer');
  });

  it('opens nothing and says why when the URL cannot be had', async () => {
    const url = deferred();
    const opening = openInNewTab(() => url.promise);
    url.reject(new Error('Could not open the file'));
    await opening;

    expect(open).not.toHaveBeenCalled();
    expect(env.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Open Failed', description: 'Could not open the file' }),
    );
  });
});
