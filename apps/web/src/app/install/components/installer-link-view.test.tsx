/**
 * Pins the public installer page a Send to Client link opens (`/install/?token=…`, CU-17tkuw6ddrx): it names the MSP and
 * offers this computer's installer first, the other one beside it, and tells a client who did not expect the link to
 * download nothing; a revoked, unknown or malformed link says it is no longer valid; a phone is sent to the computer;
 * and the page asks the backend as a visitor with no session.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  get: vi.fn(),
  copy: vi.fn(),
  tenantHost: '',
}));

vi.mock('@/lib/api-client', () => ({ apiClient: { get: state.get } }));
vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { tenantHostUrl: () => state.tenantHost } }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useCopyToClipboard: () => ({ copy: state.copy, copied: false }),
}));

import { InstallerLinkView } from './installer-link-view';

const TOKEN = 'Xq7KpL2mXq7KpL2mXq7KpL2mXq7KpL2m';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

function visit(search: string, userAgent = WINDOWS, maxTouchPoints = 0) {
  window.history.replaceState(null, '', `/install/${search}`);
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  // jsdom has no touch screen to report: the property is defined per visit.
  Object.defineProperty(window.navigator, 'maxTouchPoints', { value: maxTouchPoints, configurable: true });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient();
  state.tenantHost = 'https://acme.openframe.ai/';
  state.get.mockResolvedValue({ ok: true, status: 200, data: { mspName: 'Northwind IT' } });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/');
});

async function render() {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <InstallerLinkView />
      </QueryClientProvider>,
    );
  });
  await settle();
}

/** A few macrotasks: a query's answer reaches its observers through react-query's own scheduled notify. */
async function settle() {
  for (let tick = 0; tick < 3; tick += 1) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
}

const heading = () => container.querySelector('h1')?.textContent;
const link = (label: string) =>
  [...container.querySelectorAll('a')].find(element => element.textContent?.trim() === label);
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === label);

describe('InstallerLinkView', () => {
  it("names the MSP and offers this PC's installer first, the Mac one beside it", async () => {
    visit(`?token=${TOKEN}`);
    await render();
    expect(state.get).toHaveBeenCalledWith(`/api/installer/file/${TOKEN}/info`, {
      skipAuth: true,
      skipSessionGate: true,
    });
    expect(heading()).toBe('Northwind IT wants to install OpenFrame on this computer');
    const windows = link('Download for Windows');
    expect(windows?.getAttribute('href')).toBe(
      `https://acme.openframe.ai/api/installer/file/${TOKEN}?platform=windows`,
    );
    expect(windows?.hasAttribute('download')).toBe(true);
    expect(link('Download for Mac instead')?.getAttribute('href')).toBe(
      `https://acme.openframe.ai/api/installer/file/${TOKEN}?platform=macos`,
    );
    expect(container.textContent).toContain('Click Install.');
    expect(container.textContent).toContain("Didn't expect this link? Don't download anything. Contact Northwind IT.");
  });

  it('links to the installer on the page origin when no tenant host is set, which then fronts the gateway', async () => {
    state.tenantHost = '';
    visit(`?token=${TOKEN}`);
    await render();
    expect(link('Download for Windows')?.getAttribute('href')).toBe(
      `${window.location.origin}/api/installer/file/${TOKEN}?platform=windows`,
    );
  });

  it("offers a Mac's installer first on a Mac", async () => {
    visit(`?token=${TOKEN}`, MAC);
    await render();
    expect(link('Download for Mac')?.getAttribute('href')).toContain('platform=macos');
    expect(link('Download for Windows instead')?.getAttribute('href')).toContain('platform=windows');
  });

  it.each([
    { search: '', case: 'no token' },
    { search: '?token=short', case: 'a malformed token' },
    { search: `?token=${TOKEN.slice(1)}-`, case: 'a token with a character no token has' },
  ])('says the link is no longer valid for $case, and asks the backend nothing', async ({ search }) => {
    visit(search);
    await render();
    expect(heading()).toBe('This link is no longer valid.');
    expect(container.textContent).toContain('Ask your IT provider for a new one.');
    expect(state.get).not.toHaveBeenCalled();
  });

  it('says the link is no longer valid when it was revoked or never existed', async () => {
    state.get.mockResolvedValue({ ok: false, status: 404, data: { code: 'INSTALLER_LINK_NOT_FOUND' }, error: 'x' });
    visit(`?token=${TOKEN}`);
    await render();
    expect(heading()).toBe('This link is no longer valid.');
    expect(link('Download for Windows')).toBeUndefined();
  });

  it('asks the visitor to wait when the address asked too often', async () => {
    state.get.mockResolvedValue({ ok: false, status: 429, data: { code: 'INSTALLER_RATE_LIMITED' }, error: 'x' });
    visit(`?token=${TOKEN}`);
    await render();
    expect(heading()).toBe('Too many attempts');
  });

  it('offers to try again when the page could not load', async () => {
    state.get.mockResolvedValueOnce({ ok: false, status: 0, error: 'Network error' });
    visit(`?token=${TOKEN}`);
    await render();
    expect(heading()).toBe('This page could not load');

    const retry = button('Try Again');
    await act(async () => retry?.click());
    await settle();
    expect(heading()).toBe('Northwind IT wants to install OpenFrame on this computer');
  });

  it.each([
    { device: 'an iPhone', userAgent: IPHONE, touch: 5 },
    { device: 'an Android phone', userAgent: ANDROID, touch: 5 },
    { device: 'an iPad, which reports itself as a Mac', userAgent: MAC, touch: 5 },
  ])('sends the visitor on $device to the computer, with the link to copy', async ({ userAgent, touch }) => {
    visit(`?token=${TOKEN}`, userAgent, touch);
    await render();
    expect(heading()).toBe('Open this link on your computer');
    expect(container.textContent).toContain('Northwind IT');
    expect(link('Download for Windows')).toBeUndefined();
    await act(async () => button('Copy Link')?.click());
    expect(state.copy).toHaveBeenCalledWith(`${window.location.origin}/install/?token=${TOKEN}`);
  });

  it('names the sender generically when the backend sends no name', async () => {
    state.get.mockResolvedValue({ ok: true, status: 200, data: { mspName: '' } });
    visit(`?token=${TOKEN}`);
    await render();
    expect(heading()).toBe('Your IT provider wants to install OpenFrame on this computer');
    expect(container.textContent).toContain('Contact your IT provider.');
  });

  it('names the sender generically inside a sentence on a phone too', async () => {
    state.get.mockResolvedValue({ ok: true, status: 200, data: { mspName: '' } });
    visit(`?token=${TOKEN}`, IPHONE, 5);
    await render();
    expect(container.textContent).toContain('the Windows PC or Mac that your IT provider looks after');
  });
});
