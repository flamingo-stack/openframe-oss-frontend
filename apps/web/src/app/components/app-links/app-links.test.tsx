import { APP_LINK_CASES, parseAppLink } from '@flamingo-stack/openframe-frontend-core/app-links';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';

const world = vi.hoisted(() => ({
  push: vi.fn(),
  toast: vi.fn(),
  openFae: vi.fn(),
  track: vi.fn(),
  offer: vi.fn(),
  launch: vi.fn(),
  tenantHostUrl: vi.fn(() => 'https://acme.openframe.ai'),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: world.push }) }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: world.toast }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  showToast: world.offer,
}));
vi.mock('@/lib/desktop-auth-return', () => ({ launchDesktopApp: world.launch }));
vi.mock('@/lib/fae-app', () => ({ canOpenFaeApp: () => true, openFaeApp: world.openFae }));
vi.mock('@/lib/posthog/posthog-events', () => ({ trackAppLinkOpened: world.track }));
vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { tenantHostUrl: world.tenantHostUrl } }));
vi.mock('../shared/confirm-dialog', () => ({
  ConfirmDialog: ({ open, onConfirm }: { open: boolean; onConfirm: () => void }) =>
    open ? (
      <button type="button" onClick={onConfirm}>
        Open in Browser
      </button>
    ) : null,
}));

import { receiveAppLink } from '@/lib/app-links/waiting-app-link';
import { AppLinks } from './app-links';
import { followInPlace } from './app-links-store';

const PLAYBOOK = 'https://hub.openframe.ai/open/ai/playbook?name=%2Fdisk-cleanup';
const DEVICE = 'https://hub.openframe.ai/open/device/view?id=d1';

let container: HTMLDivElement;
let root: Root;
const render = (props: { ready?: boolean; hasMingo?: boolean } = {}) =>
  act(async () => root.render(<AppLinks ready hasMingo {...props} />));
const leave = (url: string) => {
  document.cookie = `of_open=${encodeURIComponent(url)}; Path=/`;
};
const waiting = () => document.cookie.includes('of_open=');
const draft = () => {
  const request = useMingoLauncherStore.getState().dockRequest;
  return request?.kind === 'draft' ? request.draft.text : null;
};

beforeEach(() => {
  for (const mock of [world.push, world.toast, world.openFae, world.track, world.offer, world.launch]) mock.mockReset();
  useMingoLauncherStore.setState({ dockRequest: null });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  // A followed command is taken by the dock, so nothing of one test waits into the next.
  await act(async () => {
    useMingoLauncherStore.getState().consumeDockRequest();
  });
  act(() => root.unmount());
  container.remove();
  document.cookie = 'of_open=; Max-Age=0; Path=/';
});

describe('the link that waits', () => {
  it('writes its command for the person to send, and is kept until the message box took it', async () => {
    leave(PLAYBOOK);
    await render({ ready: false });
    expect(draft()).toBeNull();
    await render();
    expect(draft()).toBe('/disk-cleanup');
    expect(waiting()).toBe(true);
    await act(async () => {
      useMingoLauncherStore.getState().consumeDockRequest();
    });
    expect(waiting()).toBe(false);
    expect(world.track).toHaveBeenCalledWith(expect.objectContaining({ action: 'ai/playbook' }), 'opened');
  });

  it('gives way to a later link when the message box never took its command', async () => {
    leave(PLAYBOOK);
    await render();
    expect(draft()).toBe('/disk-cleanup');
    leave(DEVICE);
    await act(async () => receiveAppLink(DEVICE));
    expect(world.push).toHaveBeenCalledWith(expect.stringMatching(/^\/devices\/details\?id=d1/));
    expect(waiting()).toBe(false);
    expect(world.track.mock.calls.map(([link]) => link.action)).toEqual(['device/view']);
    // A message box that opens now writes nothing.
    expect(draft()).toBeNull();
    window.localStorage.clear();
  });

  it('is followed once, also when the page is drawn again meanwhile', async () => {
    leave(PLAYBOOK);
    await render();
    const first = useMingoLauncherStore.getState().dockRequest;
    await render({ ready: false });
    await render();
    expect(useMingoLauncherStore.getState().dockRequest).toBe(first);
  });

  it('asks for no address before there is a link: the pages are also rendered at build time', async () => {
    world.tenantHostUrl.mockClear();
    await render();
    expect(world.tenantHostUrl).not.toHaveBeenCalled();
  });

  it('opens any page that shows something, by its address in the app', async () => {
    const page = `https://hub.openframe.ai/open/page/view?path=${encodeURIComponent('/incidents/details?id=i-1&tab=fixes')}`;
    leave(page);
    await render();
    expect(world.push.mock.calls).toEqual([['/incidents/details?id=i-1&tab=fixes']]);
    expect(waiting()).toBe(false);
    expect(world.track).toHaveBeenCalledWith(expect.objectContaining({ action: 'page/view' }), 'opened');
  });

  it('opens no page that starts something by itself, and says so', async () => {
    leave(`https://hub.openframe.ai/open/page/view?path=${encodeURIComponent('/devices/details/remote-shell?id=d-1')}`);
    await render();
    expect(world.push).not.toHaveBeenCalled();
    expect(world.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'This page does not open from a link' }));
    expect(waiting()).toBe(false);
    expect(world.track).toHaveBeenCalledWith(expect.objectContaining({ action: 'page/view' }), 'refused');
  });

  it('is not offered in the desktop app when it was refused here: it would be refused there too', async () => {
    const agent = vi
      .spyOn(navigator, 'userAgent', 'get')
      .mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)');
    leave(PLAYBOOK);
    await render({ hasMingo: false });
    expect(world.toast).toHaveBeenCalledTimes(1);
    expect(world.offer).not.toHaveBeenCalled();
    agent.mockRestore();
    document.cookie = 'of_app=; Max-Age=0; Path=/';
  });

  it('opens its record and is gone', async () => {
    leave(DEVICE);
    await render();
    expect(world.push).toHaveBeenCalledWith(expect.stringMatching(/^\/devices\/details\?id=d1/));
    expect(waiting()).toBe(false);
  });

  it('is not tried again on every reload when its page cannot be opened, and says so', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    world.push.mockImplementation(() => {
      throw new Error('no such page');
    });
    leave(DEVICE);
    await render();
    expect(waiting()).toBe(false);
    expect(world.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'This link could not be opened' }));
    expect(world.track.mock.calls).toEqual([[expect.objectContaining({ action: 'device/view' }), 'refused']]);
    logged.mockRestore();
  });

  it('is dropped with a notice for a person without Mingo', async () => {
    leave(PLAYBOOK);
    await render({ hasMingo: false });
    expect(draft()).toBeNull();
    expect(world.toast).toHaveBeenCalledTimes(1);
    expect(waiting()).toBe(false);
  });

  it('for another workspace is offered in the browser and opens nothing here', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    leave(`${DEVICE}&tenant=other.openframe.ai`);
    await render();
    expect(world.push).not.toHaveBeenCalled();
    // Until it is answered a reload asks again.
    expect(waiting()).toBe(true);
    const button = container.querySelector('button');
    await act(async () => button?.click());
    expect(waiting()).toBe(false);
    const url = new URL(String(open.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe('https://hub.openframe.ai/api/open/continue');
    expect(parseAppLink(url.searchParams.get('link'))).toMatchObject({ tenant: 'other.openframe.ai' });
    open.mockRestore();
  });

  it('for this workspace opens here', async () => {
    leave(`${DEVICE}&tenant=acme.openframe.ai`);
    await render();
    expect(world.push).toHaveBeenCalledTimes(1);
  });

  it('can still open in the desktop app, on a computer that runs it', async () => {
    const agent = vi
      .spyOn(navigator, 'userAgent', 'get')
      .mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)');
    leave(DEVICE);
    await render();
    const [{ description, position }] = world.offer.mock.calls[0];
    // The usual corner is where the message box and its Send button are.
    expect(position).toMatch(/^top/);
    document.cookie = 'of_open_in=browser';
    act(() => description.props.onClick());
    expect(world.launch).toHaveBeenCalledWith('openframe-console://device/view?id=d1');
    expect(document.cookie).toContain('of_app=1');
    // An earlier "Always in the browser" ends here: it had no other way back.
    expect(document.cookie).not.toContain('of_open_in');

    // Fae was opened, so nothing opened in the browser.
    world.offer.mockReset();
    leave(`${PLAYBOOK}&app=fae`);
    await render({ ready: false });
    await render();
    expect(world.openFae).toHaveBeenCalledTimes(1);
    expect(world.offer).not.toHaveBeenCalled();

    agent.mockReturnValue('Mozilla/5.0 (X11; Linux x86_64)');
    leave(DEVICE);
    await render({ ready: false });
    await render();
    expect(world.offer).not.toHaveBeenCalled();
    agent.mockRestore();
    document.cookie = 'of_app=; Max-Age=0; Path=/';
  });

  it('follows every accepted link of the shared cases, and none that is not ours', async () => {
    const said: string[] = [];
    for (const { url, action, params } of APP_LINK_CASES.accepted) {
      if (parseAppLink(url)?.app === 'fae') continue;
      leave(url);
      await render({ ready: false });
      await render();
      if (action === 'ai/playbook') said.push(url);
      expect(action === 'ai/playbook' ? draft() : world.push.mock.lastCall?.[0], url).toContain(
        action === 'ai/playbook' ? params.name : (params.path ?? encodeURIComponent(params.id)),
      );
      await act(async () => {
        useMingoLauncherStore.getState().consumeDockRequest();
      });
    }
    expect(said.length).toBeGreaterThan(0);
    for (const url of APP_LINK_CASES.notAppLinks) expect(followInPlace(url), url).toBe(false);
  });

  it('never does anything a refused link asks', async () => {
    for (const url of APP_LINK_CASES.openOnly) {
      leave(url);
      await render({ ready: false });
      await render();
      expect(waiting(), url).toBe(false);
    }
    expect(draft()).toBeNull();
    expect(world.push).not.toHaveBeenCalled();
  });
});

describe('a link clicked inside OpenFrame', () => {
  it('opens in place', async () => {
    await render();
    await act(async () => {
      expect(followInPlace(DEVICE)).toBe(true);
    });
    expect(world.push).toHaveBeenCalledTimes(1);
    expect(followInPlace('https://www.flamingo.run/blog')).toBe(false);
  });

  it('says so when its page cannot be opened', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    world.push.mockImplementation(() => {
      throw new Error('no such page');
    });
    await render();
    await act(async () => void followInPlace(DEVICE));
    expect(world.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'This link could not be opened' }));
    logged.mockRestore();
  });

  it('goes to Fae when it is for Fae', async () => {
    await render();
    await act(async () => {
      followInPlace(`${PLAYBOOK}&app=fae`);
    });
    expect(world.openFae).toHaveBeenCalledWith(expect.objectContaining({ app: 'fae', action: 'ai/playbook' }));
    expect(draft()).toBeNull();
  });
});
