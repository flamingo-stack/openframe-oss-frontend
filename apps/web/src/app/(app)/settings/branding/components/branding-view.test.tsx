/** Settings › Branding as a page: who sees it, who may edit it, and what it says about a file or a color. */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import type { ClientView } from '../../ai-settings/types/ai-settings';
import { brandingOf, clientViewOf, pngFile } from '../branding.fixtures';
import type { Branding } from '../types/branding';
import { BrandingView } from './branding-view';

const page = vi.hoisted(() => ({
  flag: 'on',
  roles: 'off' as 'loading' | 'on' | 'off',
  mayEdit: 'allowed' as 'loading' | 'allowed' | 'denied',
  branding: { data: undefined as Branding | null | undefined, error: null as string | null, isOffline: false },
  view: { data: undefined as ClientView | null | undefined, error: null as string | null, isOffline: false },
  refetch: vi.fn(),
  saveName: vi.fn<() => Promise<never>>(),
}));

/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<object>()),
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: () => page.flag }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useRolesGate: () => page.roles,
  usePermissionOrAdminGate: () => page.mayEdit,
  usePermissionRequirement: (permission: string) => ({
    met: page.roles !== 'on' || page.mayEdit !== 'denied',
    reason: `Needs ${permission}`,
  }),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => vi.fn() }));
vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { tenantHostUrl: () => 'https://tenant.test' } }));
vi.mock('@tanstack/react-query', async importOriginal => ({
  ...(await importOriginal<object>()),
  useQueryClient: () => ({}),
}));
vi.mock('../hooks/use-branding', () => ({
  useBranding: () => ({
    branding: page.branding.data ?? null,
    hasData: page.branding.data !== undefined,
    ...page.branding,
    refetch: page.refetch,
  }),
  brandingQueryOptions: { queryKey: ['branding'] },
  updateProductName: page.saveName,
}));
vi.mock('../../ai-settings/hooks/use-client-view', () => ({
  useClientView: () => ({
    view: page.view.data ?? null,
    hasData: page.view.data !== undefined,
    ...page.view,
    refetch: page.refetch,
  }),
  useUpdateClientView: () => ({ update: vi.fn() }),
}));
// The Fae window is a screen of its own, with its own data.
vi.mock('../../ai-settings/components/previews/fae-chat-preview', () => ({
  FaeChatPreview: ({ brand }: { brand: { productName: string } }) => (
    <p data-testid="fae-window">{brand.productName}</p>
  ),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(page, { flag: 'on', roles: 'off', mayEdit: 'allowed' });
  customers.limit = 'every';
  page.branding = { data: undefined, error: null, isOffline: false };
  page.view = { data: undefined, error: null, isOffline: false };
  page.refetch.mockClear();
  URL.createObjectURL = vi.fn(() => 'blob:picked');
  URL.revokeObjectURL = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(branding?: Branding | null, view?: ClientView | null) {
  page.branding.data = branding;
  page.view.data = view;
  act(() => root.render(<BrandingView />));
}

const text = () => container.textContent ?? '';
const buttons = (name: string) => [...container.querySelectorAll('button')].filter(b => b.textContent?.trim() === name);
/** Off to a click: disabled, or kept focusable with its reason (`aria-disabled`). */
const isOff = (button: HTMLButtonElement) => button.disabled || button.getAttribute('aria-disabled') === 'true';
const click = (name: string) => act(() => buttons(name)[0].click());
const group = (name: string) => {
  const found = container.querySelector(`[role="group"][aria-label="${name}"]`);
  if (!found) throw new Error(`No "${name}" field`);
  return found;
};
/** What a screen reader reads for the field: the notes its `aria-describedby` names. */
const description = (name: string) =>
  document.getElementById(group(name).getAttribute('aria-describedby') ?? '')?.textContent ?? '';

async function pick(field: string, file: File) {
  const input = group(field).querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error(`No file input in "${field}"`);
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

function typeName(value: string) {
  const input = container.querySelector<HTMLInputElement>('input[name="productName"]');
  if (!input) throw new Error('No product name field');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return input;
}

describe('BrandingView access', () => {
  it('is not found while the flag is off', () => {
    page.flag = 'off';
    const silenced = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(null, null)).toThrow('NOT_FOUND');
    silenced.mockRestore();
  });

  it('with roles off offers Edit Settings to an admin only', () => {
    render(null, null);
    expect(buttons('Edit Settings')).toHaveLength(1);
    page.mayEdit = 'denied';
    render(brandingOf(), null);
    expect(buttons('Edit Settings')).toHaveLength(0);
    expect(text()).toContain('Stays OpenFrame');
  });

  it('with roles on draws Edit Settings disabled, with the reason, without Manage on Settings', () => {
    Object.assign(page, { roles: 'on', mayEdit: 'denied' });
    render(brandingOf(), null);
    expect(buttons('Edit Settings').map(isOff)).toEqual([true]);
    click('Edit Settings');
    expect(buttons('Save Settings')).toHaveLength(0);

    page.mayEdit = 'allowed';
    render(brandingOf(), null);
    expect(buttons('Edit Settings').map(isOff)).toEqual([false]);
  });

  it('keeps Edit Settings disabled until it is known who may edit', () => {
    Object.assign(page, { roles: 'loading', mayEdit: 'loading' });
    render(brandingOf(), null);
    expect(buttons('Edit Settings').map(isOff)).toEqual([true]);
  });

  it('disables Save Settings when Manage is taken away while the form is open', () => {
    page.roles = 'on';
    render(brandingOf({ trayIconWindows: 'h1' }), null);
    click('Edit Settings');
    act(() => group('Tray Icon · Windows').querySelector<HTMLButtonElement>('[aria-label="Remove image"]')?.click());
    expect(buttons('Save Settings').some(b => !isOff(b))).toBe(true);

    page.mayEdit = 'denied';
    act(() => root.render(<BrandingView />));
    expect(buttons('Save Settings').every(isOff)).toBe(true);
  });

  it.each(['branding', 'view'] as const)('shows an error with Retry, and no form, when %s cannot be read', failed => {
    page[failed].error = 'Service unavailable';
    render(failed === 'branding' ? undefined : null, failed === 'view' ? undefined : null);
    expect(text()).toContain("Couldn't load the branding.");
    expect(buttons('Edit Settings')).toHaveLength(0);
    act(() =>
      [...container.querySelectorAll('button')].find(b => /retry|try again/i.test(b.textContent ?? ''))?.click(),
    );
    expect(page.refetch).toHaveBeenCalledTimes(2);
  });
});

describe('BrandingView Save Settings, off because nothing changed', () => {
  /** The reasons on the header's button and on the phone's bottom bar, read the keyboard's way: from their tab stops. */
  const reasons = () =>
    [...container.querySelectorAll<HTMLElement>('span[tabindex="0"]')]
      .filter(box => box.textContent === 'Save Settings')
      .map(box => {
        act(() => box.focus());
        const reason = document.getElementById(box.getAttribute('aria-describedby') ?? '')?.textContent;
        act(() => box.blur());
        return reason;
      });
  const NOTHING_CHANGED = 'Nothing changed, so there is nothing to save';

  it('says so in the header and in the bottom bar, until something changes', () => {
    render(brandingOf({}, 'Acme Assist'), null);
    click('Edit Settings');
    expect(reasons()).toEqual([NOTHING_CHANGED, NOTHING_CHANGED]);
    typeName('Acme Help');
    expect(reasons()).toEqual([]);
    typeName('Acme Assist ');
    expect(reasons()).toEqual([NOTHING_CHANGED, NOTHING_CHANGED]);
  });

  it('gives the missing permission as the reason instead', () => {
    page.roles = 'on';
    render(brandingOf(), null);
    click('Edit Settings');
    page.mayEdit = 'denied';
    act(() => root.render(<BrandingView />));
    expect(reasons()).toEqual(['Needs SETTINGS_MANAGE', 'Needs SETTINGS_MANAGE']);
  });

  it('a person whose customers became some of them while editing cannot save, and reads why', () => {
    render(brandingOf(), null);
    click('Edit Settings');
    customers.limit = 'limited';
    act(() => root.render(<BrandingView />));
    expect(buttons('Save Settings').every(isOff)).toBe(true);
    expect(reasons()).toEqual(['Needs access to every customer', 'Needs access to every customer']);
  });

  it('gives no reason while a picked icon is being checked', async () => {
    render(brandingOf(), null);
    click('Edit Settings');
    const file = pngFile(1024);
    let answerRead = (_bytes: ArrayBuffer) => {};
    file.slice = () =>
      Object.assign(new Blob(), { arrayBuffer: () => new Promise<ArrayBuffer>(resolve => (answerRead = resolve)) });
    await pick('App Icon', file);
    expect(reasons()).toEqual([]);
    expect(buttons('Save Settings').every(isOff)).toBe(true);
    await act(async () => {
      answerRead(new ArrayBuffer(8));
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(reasons()).toEqual([NOTHING_CHANGED, NOTHING_CHANGED]);
  });
});

describe('BrandingView view mode', () => {
  it('says OpenFrame branding is used until something is set', () => {
    render(null, null);
    expect(text()).toContain('Using OpenFrame branding');
    render(brandingOf({}, 'Acme Assist'), null);
    expect(text()).not.toContain('Using OpenFrame branding');
  });

  it('a person limited to some customers reads the page and cannot edit it: it is the look every customer gets', () => {
    customers.limit = 'limited';
    render(brandingOf({}, 'Acme Assist'), clientViewOf('#1B2A4A'));
    expect(text()).toContain('Acme Assist');
    expect(buttons('Edit Settings').length).toBeGreaterThan(0);
    expect(buttons('Edit Settings').every(isOff)).toBe(true);
    click('Edit Settings');
    expect(buttons('Save Settings')).toEqual([]);
    expect(container.querySelector('[role="group"][aria-label="Brand Color"] input')).toBeNull();

    customers.limit = 'every';
    render(brandingOf({}, 'Acme Assist'), clientViewOf('#1B2A4A'));
    expect(buttons('Edit Settings').some(isOff)).toBe(false);
  });

  it('counts a color of its own as branding', () => {
    render(null, clientViewOf('#2bb3a3'));
    expect(text()).not.toContain('Using OpenFrame branding');
    expect(text()).toContain('#2BB3A3');
  });

  it('says whose icon each one is', () => {
    render(brandingOf({ appIcon: 'h1' }), null);
    expect(text()).toContain('CustomApp Icon');
    expect(text()).toContain('OpenFrameTray Icon · Windows');
    expect(text()).toContain('OpenFrameMenu Bar Icon · macOS');
  });
});

describe('BrandingView edit mode', () => {
  it('shows the typed name in the tray, the menu bar, the notification and the Fae window at once', () => {
    render(brandingOf({}, 'Acme Assist'), null);
    click('Edit Settings');
    typeName('Brightpath Help');
    const previews = container.querySelector('[aria-label="Desktop app preview"]')?.textContent ?? '';
    // The tray tooltip, two menu bar tooltips, the notification's sender and the Fae window.
    expect(previews.split('Brightpath Help')).toHaveLength(6);
    expect(text()).toContain('15/40');

    click('Cancel');
    expect(text()).toContain('Acme Assist');
    expect(text()).not.toContain('Brightpath Help');
  });

  it('gives the focus back to the name after Enter starts a save that fails', async () => {
    render(brandingOf({}, 'Acme Assist'), null);
    click('Edit Settings');
    const input = typeName('Brightpath Help');
    input.focus();
    let refuse = (_reason: Error) => {};
    page.saveName.mockImplementation(() => new Promise((_resolve, reject) => (refuse = reject)));
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    await act(async () => {
      input.form?.requestSubmit();
      await settle();
    });
    expect(input.form?.getAttribute('aria-busy')).toBe('true');

    // What a browser does to a focused field when its form becomes `inert` (jsdom does not).
    input.blur();
    await act(async () => {
      refuse(new Error('Service unavailable'));
      await settle();
    });
    expect(document.activeElement).toBe(input);
  });

  it('refuses a JPEG under its field, keeps the old icon and has nothing to save', async () => {
    render(brandingOf({ appIcon: 'h1' }), null);
    click('Edit Settings');
    await pick('App Icon', new File([new Uint8Array([0xff, 0xd8, 0xff])], 'logo.jpg', { type: 'image/jpeg' }));
    expect(group('App Icon').querySelector('[role="alert"]')?.textContent).toContain('Use a PNG image');
    expect(description('App Icon')).toContain('Use a PNG image');
    expect(description('App Icon')).toContain('1024 × 1024 px or larger, up to 5 MB');
    expect(group('App Icon').querySelector('img')?.getAttribute('src')).toContain('h1');
    expect(buttons('Save Settings').map(b => b.disabled)).toEqual([true, true]);
  });

  it('never draws a damaged menu bar icon, even where the browser would', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 64, height: 64, close: () => {} }));
    render(brandingOf({ menuBarIconMacos: 'h1' }), null);
    click('Edit Settings');
    const half = new File([pngFile(64, 64, { bytes: 4000 }).slice(0, 2000)], 'half.png', { type: 'image/png' });
    await pick('Menu Bar Icon · macOS', half);
    vi.unstubAllGlobals();
    expect(description('Menu Bar Icon · macOS')).toContain('This file could not be read as a PNG image');
    expect(group('Menu Bar Icon · macOS').textContent).toContain('How macOS draws it, at its real size.');
    const drawn = [...group('Menu Bar Icon · macOS').querySelectorAll('img')].map(img => img.getAttribute('src'));
    expect(drawn.filter(src => !src?.includes('h1'))).toEqual([]);
  });

  it('clears an icon back to OpenFrame', () => {
    render(brandingOf({ trayIconWindows: 'h1' }), null);
    click('Edit Settings');
    act(() => group('Tray Icon · Windows').querySelector<HTMLButtonElement>('[aria-label="Remove image"]')?.click());
    expect(group('Tray Icon · Windows').querySelector('img')).toBeNull();
    expect(buttons('Save Settings').some(b => !b.disabled)).toBe(true);
  });

  it('warns about a color that is hard to see, and takes it back with Reset to OpenFrame', () => {
    render(null, clientViewOf('#1B2A4A'));
    click('Edit Settings');
    expect(group('Brand Color').textContent).toContain("Hard to see on Fae's dark theme: contrast 1.2:1");
    expect(description('Brand Color')).toContain("Hard to see on Fae's dark theme");
    click('Reset to OpenFrame');
    expect(group('Brand Color').textContent).toContain('#F357BB');
    expect(group('Brand Color').textContent).not.toContain('Hard to see');
  });
});
