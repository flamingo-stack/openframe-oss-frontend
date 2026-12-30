/**
 * The Branding save: one request after another, only for what changed, and a part that fails stays staged while the
 * rest is saved. An icon is shown as it was picked until the API reports the new one.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clientViewQueryKeys } from '../../ai-settings/hooks/use-client-view';
import type { ClientView } from '../../ai-settings/types/ai-settings';
import { brandingOf, clientViewOf, pngFile } from '../branding.fixtures';
import type { Branding } from '../types/branding';
import { useBranding } from './use-branding';
import { type BrandingDraft, useBrandingDraft } from './use-branding-draft';

const api = vi.hoisted(() => ({
  /** Every write, in order. */
  sent: [] as string[],
  /** The server's own records. */
  branding: null as Branding | null,
  view: null as ClientView | null,
  viewInput: null as Record<string, unknown> | null,
  viewReadFails: false,
  refuse: new Set<string>(),
  toast: vi.fn<(options: { title: string; description: string; variant: string }) => void>(),
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: api.toast, dismiss: vi.fn() }),
}));
vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { tenantHostUrl: () => 'https://tenant.test' } }));

vi.mock('@/lib/upload-with-auth', () => {
  const write = (verb: string) => async (endpoint: string) => {
    api.sent.push(`${verb} ${endpoint}`);
    if (api.refuse.has(endpoint)) throw new Error('The icon must be square');
    return '/image';
  };
  return { uploadWithAuth: write('POST'), deleteWithAuth: write('DELETE') };
});

vi.mock('../utils/check-brand-icon', () => ({ checkBrandIcon: async () => ({ ok: true, warnings: [] }) }));

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    post: async (
      _url: string,
      { query, variables }: { query: string; variables?: { input: Record<string, string> } },
    ) => {
      const data = answer(query, variables?.input ?? {});
      return data ? { ok: true, data: { data } } : { ok: false, error: 'Service unavailable' };
    },
  },
}));

function answer(query: string, input: Record<string, string>): object | null {
  const raw = (branding: unknown) => {
    if (!branding) return null;
    const { icons, ...rest } = branding as Branding;
    return { id: 'b1', ...rest, ...icons };
  };
  if (query.includes('updateBranding')) {
    api.sent.push(`name ${input.productName}`);
    api.branding = { ...(api.branding ?? brandingOf()), productName: input.productName || null };
    return { updateBranding: { branding: raw(api.branding), userErrors: [] } };
  }
  if (query.includes('updateClientView')) {
    api.sent.push(`color ${input.accentColor}`);
    api.viewInput = input;
    api.view = { ...(api.view ?? clientViewOf('')), accentColor: input.accentColor };
    return { updateClientView: { view: api.view, userErrors: [] } };
  }
  if (query.includes('clientView')) return api.viewReadFails ? null : { clientView: api.view };
  return { branding: raw(api.branding) };
}

const seen = { draft: null as BrandingDraft | null };
const draft = () => {
  if (!seen.draft) throw new Error('The harness has not rendered');
  return seen.draft;
};

function Harness({ view }: { view: ClientView | null }) {
  const { branding } = useBranding();
  const result = useBrandingDraft(branding, view);
  useEffect(() => {
    seen.draft = result;
  });
  return null;
}

let root: Root;
let queryClient: QueryClient;

async function open(branding: Branding | null, view: ClientView | null) {
  api.branding = branding;
  api.view = view;
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(['branding'], branding);
  root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <Harness view={view} />
      </QueryClientProvider>,
    ),
  );
  act(() => draft().startEditing());
}

const type = (name: 'productName' | 'color', value: string) => act(() => draft().form.setValue(name, value));
const save = () => act(async () => void (await draft().submit()));

beforeEach(() => {
  api.sent = [];
  api.viewInput = null;
  api.viewReadFails = false;
  api.refuse.clear();
  api.toast.mockClear();
  let files = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++files}`);
  URL.revokeObjectURL = vi.fn();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useBrandingDraft save', () => {
  it('sends only what changed, one by one, in a fixed order', async () => {
    await open(brandingOf({ menuBarIconMacos: 'h1' }), clientViewOf('#111111'));
    await act(async () => void (await draft().icons.pick('trayIconWindows', pngFile(32))));
    act(() => draft().icons.clear('menuBarIconMacos'));
    await act(async () => void (await draft().icons.pick('appIcon', pngFile(1024))));
    type('color', '#2bb3a3');
    type('productName', ' Acme Assist ');
    await save();

    expect(api.sent).toEqual([
      'name Acme Assist',
      'color #2bb3a3',
      'POST /api/branding/app-icon',
      'POST /api/branding/tray-icon-windows',
      'DELETE /api/branding/menu-bar-icon-macos',
    ]);
    expect(api.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Branding saved', variant: 'success' }));
    expect(draft().isEditing).toBe(false);
  });

  it('cannot save without a change, or the same color in other letters', async () => {
    await open(brandingOf({}, 'Acme Assist'), clientViewOf('#2BB3A3'));
    type('color', '#2bb3a3');
    expect(draft().canSave).toBe(false);
    await save();
    expect(api.sent).toEqual([]);
  });

  it('takes a name nobody can see for an empty one, and clears a saved name with it', async () => {
    await open(null, null);
    type('productName', '\u200b\u200b\u200b');
    expect(draft().canSave).toBe(false);
    expect(draft().preview.productName).toBe('OpenFrame');
    act(() => root.unmount());

    await open(brandingOf({}, 'Acme Assist'), clientViewOf('#111111'));
    type('productName', '\u00a0\u200b\u00a0');
    await save();
    expect(api.sent).toEqual(['name ']);
  });

  it('keeps only the failed part staged and sends only it the next time', async () => {
    await open(null, clientViewOf('#111111'));
    type('productName', 'Acme Assist');
    await act(async () => void (await draft().icons.pick('trayIconWindows', pngFile(32))));
    await act(async () => void (await draft().icons.pick('menuBarIconMacos', pngFile(36))));
    api.refuse.add('/api/branding/tray-icon-windows');
    await save();

    expect(api.sent).toHaveLength(3);
    expect(api.toast).toHaveBeenCalledWith({
      title: 'Part of the branding was not saved',
      description: 'Tray Icon · Windows: The icon must be square. Everything else is saved.',
      variant: 'destructive',
    });
    expect(draft().isEditing).toBe(true);

    api.sent = [];
    api.refuse.clear();
    await save();
    expect(api.sent).toEqual(['POST /api/branding/tray-icon-windows']);
    expect(draft().isEditing).toBe(false);
  });

  it('refuses a name of 2 characters without a request, and says why', async () => {
    await open(null, null);
    type('productName', 'ab');
    await save();
    expect(api.sent).toEqual([]);
    expect(api.toast).toHaveBeenCalledWith({
      title: 'Cannot save yet',
      description: 'Use 3 to 40 characters, or leave it empty for OpenFrame',
      variant: 'destructive',
    });
    expect(draft().isEditing).toBe(true);
  });
});

describe('useBrandingDraft brand color', () => {
  it('changes only the accent of existing AI settings', async () => {
    await open(null, clientViewOf('#111111'));
    type('color', '#2bb3a3');
    await save();
    expect(api.viewInput).toEqual({ accentColor: '#2bb3a3' });
    expect(queryClient.getQueryData(clientViewQueryKeys.detail(null))).toMatchObject({ accentColor: '#2bb3a3' });
  });

  it("creates the AI settings with Fae's own name when there are none", async () => {
    await open(null, null);
    type('color', '#2bb3a3');
    await save();
    expect(api.viewInput).toEqual({ accentColor: '#2bb3a3', assistantName: 'Fae', applicationTheme: 'DARK' });
  });

  it('never creates over settings saved since the page was opened', async () => {
    await open(null, null);
    api.view = clientViewOf('#111111');
    type('color', '#2bb3a3');
    await save();
    expect(api.viewInput).toEqual({ accentColor: '#2bb3a3' });
  });

  it('saves nothing when the AI settings cannot be read right before', async () => {
    await open(null, null);
    type('color', '#2bb3a3');
    api.viewReadFails = true;
    await save();
    expect(api.sent).toEqual([]);
    expect(api.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Branding was not saved' }));
  });
});

describe('useBrandingDraft icons', () => {
  it('shows the uploaded file until the API has the new icon', async () => {
    await open(brandingOf({ appIcon: 'old' }), clientViewOf('#111111'));
    await act(async () => void (await draft().icons.pick('appIcon', pngFile(1024))));
    expect(draft().preview.icons.appIcon).toBe('blob:1');
    await save();
    // The read that follows the save is still behind.
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(draft().preview.icons.appIcon).toBe('blob:1');

    api.branding = brandingOf({ appIcon: 'new' });
    await act(async () => void (await vi.advanceTimersByTimeAsync(1100)));
    expect(draft().preview.icons.appIcon).toContain('new');
    expect(draft().preview.icons.appIcon).not.toContain('blob:');
  });

  it('shows OpenFrame at once after an icon is cleared and saved', async () => {
    await open(brandingOf({ appIcon: 'old' }), clientViewOf('#111111'));
    act(() => draft().icons.clear('appIcon'));
    await save();
    expect(api.sent).toEqual(['DELETE /api/branding/app-icon']);
    expect(draft().preview.icons.appIcon).toBeUndefined();
  });

  it('asks for no delete when the staged file was all there was', async () => {
    await open(null, null);
    await act(async () => void (await draft().icons.pick('appIcon', pngFile(1024))));
    act(() => draft().icons.clear('appIcon'));
    expect(draft().canSave).toBe(false);
  });

  it('brings the saved icon back on Cancel', async () => {
    await open(brandingOf({ appIcon: 'old' }), clientViewOf('#111111'));
    const before = draft().preview.icons.appIcon;
    expect(before).toContain('old');
    await act(async () => void (await draft().icons.pick('appIcon', pngFile(1024))));
    act(() => draft().cancel());
    expect(draft().preview.icons.appIcon).toBe(before);
    expect(draft().icons.hasEdits).toBe(false);
  });
});
