import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const shell = vi.hoisted(() => ({ kind: 'desktop' as 'desktop' | 'mobile' | 'web' }));
vi.mock('./platform', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isAppShell: () => shell.kind !== 'web',
  isDesktopShell: () => shell.kind === 'desktop',
  isMobileShell: () => shell.kind === 'mobile',
}));

import { readOpenLink } from './app-links/site';
import { receiveShellAppLinks } from './native-shell';

const LINK = 'openframe-console://ai/playbook?name=%2Fdisk-cleanup';
const globals = window as unknown as Record<string, unknown>;

afterEach(() => {
  delete globals.__TAURI__;
  delete globals.Capacitor;
  window.sessionStorage.clear();
});

describe('the desktop shell', () => {
  let held: string | null;
  let signal: () => void;
  const order: string[] = [];

  beforeEach(() => {
    shell.kind = 'desktop';
    order.length = 0;
    globals.__TAURI__ = {
      webviewWindow: { getCurrentWebviewWindow: () => ({ label: 'main' }) },
      event: {
        listen: (event: string, handler: () => void) => {
          order.push(event);
          signal = handler;
          return Promise.resolve();
        },
      },
      core: {
        invoke: (command: string, args?: { link: string }) => {
          order.push(command);
          if (command === 'pending_app_link') return Promise.resolve(held);
          if (args?.link === held) held = null;
          return Promise.resolve(null);
        },
      },
    };
  });

  it('hands over the link that started it, then forgets that one', async () => {
    held = LINK;
    const receive = vi.fn(() => {
      order.push('received');
      return true;
    });
    await receiveShellAppLinks(receive);
    expect(receive).toHaveBeenCalledWith(LINK);
    expect(order).toEqual(['app-link:received', 'pending_app_link', 'received', 'clear_pending_app_link']);
    expect(held).toBeNull();
  });

  it('hands one over once when its signal comes while it is being taken', async () => {
    held = LINK;
    const receive = vi.fn(() => true);
    const starting = receiveShellAppLinks(receive);
    await Promise.resolve();
    signal();
    await starting;
    await new Promise(resolve => setTimeout(resolve));
    expect(receive).toHaveBeenCalledTimes(1);
  });

  it('hands over one that comes while it runs', async () => {
    held = null;
    const receive = vi.fn(() => true);
    await receiveShellAppLinks(receive);
    expect(receive).not.toHaveBeenCalled();
    held = LINK;
    signal();
    await vi.waitFor(() => expect(receive).toHaveBeenCalledWith(LINK));
  });
});

describe('the phone app', () => {
  const opened = 'https://hub.openframe.ai/open/ai/playbook?name=%2Fdisk-cleanup';
  let launch: string | null;
  let open: (event: { url: string }) => void;

  beforeEach(() => {
    shell.kind = 'mobile';
    launch = null;
    globals.Capacitor = {
      Plugins: {
        App: {
          addListener: (_event: string, listener: typeof open) => {
            open = listener;
          },
          getLaunchUrl: () => Promise.resolve(launch ? { url: launch } : null),
        },
      },
    };
  });

  it('hands over the link that started it once, whatever the page reloads', async () => {
    launch = opened;
    const receive = vi.fn(() => true);
    await receiveShellAppLinks(receive);
    await receiveShellAppLinks(receive);
    expect(receive).toHaveBeenCalledTimes(1);
  });

  it('does not repeat one that came while it ran, and takes the same link tapped again', async () => {
    const receive = vi.fn(() => true);
    await receiveShellAppLinks(receive);
    open({ url: opened });
    open({ url: opened });
    expect(receive).toHaveBeenCalledTimes(2);
    // iOS answers the latest address as the launch URL; a reloaded page asks for it again.
    launch = opened;
    await receiveShellAppLinks(receive);
    expect(receive).toHaveBeenCalledTimes(2);
  });
});

it('a phone remembers its first and latest links, and follows one also when nothing can be remembered', async () => {
  const link = (id: number) => `https://hub.openframe.ai/open/tickets/dialog?id=t${id}`;
  let open: (event: { url: string }) => void = () => {};
  shell.kind = 'mobile';
  globals.Capacitor = {
    Plugins: {
      App: {
        addListener: (_event: string, listener: typeof open) => {
          open = listener;
        },
        getLaunchUrl: () => Promise.resolve({ url: link(0) }),
      },
    },
  };
  const receive = vi.fn(() => true);
  await receiveShellAppLinks(receive);
  for (let id = 1; id < 40; id += 1) open({ url: link(id) });
  // Android answers the address the app was started with for as long as it runs: a reload must still know it.
  await receiveShellAppLinks(receive);
  expect(receive).toHaveBeenCalledTimes(40);
  const kept = Object.values({ ...window.sessionStorage }).join();
  expect(kept).toContain(link(39));
  expect(kept).not.toContain(`${link(1)}"`);

  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  open({ url: link(40) });
  full.mockRestore();
  expect(receive).toHaveBeenLastCalledWith(link(40));
});

it('a phone reload never brings back the first link once another came (Android keeps answering it)', async () => {
  const first = 'https://hub.openframe.ai/open/devices/details?id=d1';
  const second = 'https://hub.openframe.ai/open/tickets/dialog?id=t1';
  let open: (event: { url: string }) => void = () => {};
  shell.kind = 'mobile';
  globals.Capacitor = {
    Plugins: {
      App: {
        addListener: (_event: string, listener: typeof open) => {
          open = listener;
        },
        getLaunchUrl: () => Promise.resolve({ url: first }),
      },
    },
  };
  const receive = vi.fn((url: string) => readOpenLink(url)?.address != null);
  await receiveShellAppLinks(receive);
  open({ url: second });
  const signInReturn = 'openframe-console://auth?devTicket=secret';
  open({ url: signInReturn });
  await receiveShellAppLinks(receive);
  expect(receive.mock.calls).toEqual([[first], [second], [signInReturn]]);
  // A sign-in return is not a link, and its ticket is kept nowhere.
  expect(JSON.stringify({ ...window.sessionStorage })).not.toContain('secret');
});

it('a browser has no shell to ask', async () => {
  shell.kind = 'web';
  const receive = vi.fn(() => true);
  await receiveShellAppLinks(receive);
  expect(receive).not.toHaveBeenCalled();
});
