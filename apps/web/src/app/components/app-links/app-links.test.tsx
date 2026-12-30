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
  tenantHost: 'https://acme.openframe.ai',
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: world.push }) }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: world.toast }),
}));
vi.mock('@/lib/fae-app', () => ({ canOpenFaeApp: () => true, openFaeApp: world.openFae }));
vi.mock('@/lib/posthog/posthog-events', () => ({ trackAppLinkOpened: world.track }));
vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { tenantHostUrl: () => world.tenantHost } }));
vi.mock('../shared/confirm-dialog', () => ({
  ConfirmDialog: ({ open, onConfirm }: { open: boolean; onConfirm: () => void }) =>
    open ? (
      <button type="button" onClick={onConfirm}>
        Open in Browser
      </button>
    ) : null,
}));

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
  for (const mock of [world.push, world.toast, world.openFae, world.track]) mock.mockReset();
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

  it('opens its record and is gone', async () => {
    leave(DEVICE);
    await render();
    expect(world.push).toHaveBeenCalledWith(expect.stringMatching(/^\/devices\/details\?id=d1/));
    expect(waiting()).toBe(false);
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
    const button = container.querySelector('button');
    act(() => button?.click());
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

  it('goes to Fae when it is for Fae', async () => {
    await render();
    await act(async () => {
      followInPlace(`${PLAYBOOK}&app=fae`);
    });
    expect(world.openFae).toHaveBeenCalledWith(expect.objectContaining({ app: 'fae', action: 'ai/playbook' }));
    expect(draft()).toBeNull();
  });
});
