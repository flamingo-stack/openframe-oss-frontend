/**
 * The tenant's settings pages that came out of the Settings card's AI tabs, Branding and SSO Configuration (RBAC,
 * CU-17tkuw6b73x): each needs the permission its reads are guarded with, and its edit form by link (`?edit=true`) the
 * Manage its save needs, and every customer (CU-17tkuw6b742): they all share these settings. Without them the page is
 * an access message and never mounts.
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';

const url = vi.hoisted(() => ({ pathname: '', search: '' }));
const access = vi.hoisted(() => ({ held: new Set<string>() }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(url.search),
  useRouter: () => ({ replace: () => {} }),
  usePathname: () => url.pathname,
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => (access.held.has(permission) ? 'allowed' : 'denied'),
}));
/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => true,
}));
vi.mock('@/app/hooks/use-app-mode-redirect', () => ({ useAppModeRedirect: () => undefined }));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval-gate', () => ({
  useRemoteAccessApprovalGate: () => 'on',
}));
vi.mock('./components/tabs/sso-configuration', () => ({ SsoConfigurationTab: () => <p>the page</p> }));
vi.mock('./device-guardrails/device-guardrails-view', () => ({ DeviceGuardrailsView: () => <p>the page</p> }));
vi.mock('../mingo/customization/mingo-customization-view', () => ({ MingoCustomizationView: () => <p>the page</p> }));
vi.mock('../mingo/settings/mingo-settings-view', () => ({ MingoSettingsView: () => <p>the page</p> }));

import MingoCustomizationLayout from '../mingo/customization/layout';
import MingoCustomizationPage from '../mingo/customization/page';
import MingoSettingsLayout from '../mingo/settings/layout';
import MingoSettingsPage from '../mingo/settings/page';
import SettingsBrandingLayout from './branding/layout';
import DeviceGuardrailsLayout from './device-guardrails/layout';
import DeviceGuardrailsPage from './device-guardrails/page';
import SsoLayout from './sso/layout';
import SsoConfigurationPage from './sso/page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(url, { pathname: '', search: '' });
  customers.limit = 'every';
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function open(page: ReactNode, held: string[], search = '') {
  access.held = new Set(held);
  url.search = search;
  // A fresh mount each time, as opening the address is.
  act(() => root.render(null));
  act(() => root.render(page));
  return container.querySelector('h1')?.textContent ?? container.textContent;
}

const PAGES = [
  {
    name: 'Settings › Device Guardrails',
    path: '/settings/device-guardrails',
    view: 'REMOTE_SESSIONS_VIEW',
    area: 'Remote sessions',
    page: (
      <DeviceGuardrailsLayout>
        <DeviceGuardrailsPage />
      </DeviceGuardrailsLayout>
    ),
  },
  {
    name: 'Mingo › Customization',
    path: '/mingo/customization',
    view: 'SETTINGS_VIEW',
    area: 'Settings',
    page: (
      <MingoCustomizationLayout>
        <MingoCustomizationPage />
      </MingoCustomizationLayout>
    ),
  },
  {
    name: 'Mingo › Settings',
    path: '/mingo/settings',
    view: 'SETTINGS_VIEW',
    area: 'Settings',
    page: (
      <MingoSettingsLayout>
        <MingoSettingsPage />
      </MingoSettingsLayout>
    ),
  },
];

describe.each(PAGES)('$name', ({ page, path, view, area }) => {
  it('is an access message without its View, whatever else the person holds', () => {
    expect(open(page, ['SETTINGS_MANAGE'])).toBe(`No access to ${area}`);
  });

  it('opens with its View', () => {
    expect(open(page, [view])).toBe('the page');
    expect(open(page, [view], '?edit=false')).toBe('the page');
  });

  it('opens its edit form by link only with Manage on Settings', () => {
    expect(open(page, [view], '?edit=true')).toBe('Read-only access to Settings');
    expect(open(page, [view, 'SETTINGS_MANAGE'], '?edit=true')).toBe('the page');
  });

  it('tells a person limited to some customers why the edit form is closed, and leads to the page itself', () => {
    customers.limit = 'limited';
    url.pathname = path;
    expect(open(page, [view, 'SETTINGS_MANAGE'], '?tab=fae&edit=true')).toBe('Needs access to every customer');
    const readOnly = [...container.querySelectorAll('a')].find(link => link.textContent === 'View settings');
    expect(readOnly?.getAttribute('href')).toBe(`${path}?tab=fae`);
    open(page, [view, 'SETTINGS_MANAGE'], '?edit=true');
    expect(container.querySelector('a')?.getAttribute('href')).toBe(path);
    // Reading stays theirs, and the role's own reason comes first.
    expect(open(page, [view, 'SETTINGS_MANAGE'], '?tab=fae')).toBe('the page');
    expect(open(page, [view], '?edit=true')).toBe('Read-only access to Settings');
  });

  it('draws neither the form nor a message while the customers are not known', () => {
    customers.limit = 'loading';
    const drawn = open(page, [view, 'SETTINGS_MANAGE'], '?edit=true');
    expect(drawn).not.toContain('Needs access to every customer');
    expect(drawn).not.toContain('the page');
  });
});

describe('Settings › Branding', () => {
  const page = (
    <SettingsBrandingLayout>
      <p>the page</p>
    </SettingsBrandingLayout>
  );

  it('needs View on Settings', () => {
    expect(open(page, ['REMOTE_SESSIONS_VIEW'])).toBe('No access to Settings');
    expect(open(page, ['SETTINGS_VIEW'])).toBe('the page');
  });
});

describe('Settings › SSO Configuration', () => {
  const page = (
    <SsoLayout>
      <SsoConfigurationPage />
    </SsoLayout>
  );

  it('needs Manage on Settings, which its own read is guarded with: the answer carries the client secret', () => {
    expect(open(page, ['REMOTE_SESSIONS_VIEW'])).toBe('No access to Settings');
    expect(open(page, ['SETTINGS_VIEW'])).toBe('Read-only access to Settings');
    expect(open(page, ['SETTINGS_VIEW', 'SETTINGS_MANAGE'])).toBe('the page');
  });
});
