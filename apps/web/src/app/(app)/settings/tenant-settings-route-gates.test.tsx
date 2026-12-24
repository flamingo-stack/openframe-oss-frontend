/**
 * The tenant's settings pages that came out of the Settings card's AI tabs, Branding and SSO Configuration (RBAC,
 * CU-17tkuw6b73x): each needs the permission its reads are guarded with, and its edit form by link (`?edit=true`) the
 * Manage its save needs. Without them the page is an access message and never mounts.
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const url = vi.hoisted(() => ({ search: '' }));
const access = vi.hoisted(() => ({ held: new Set<string>() }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(url.search),
  useRouter: () => ({ replace: () => {} }),
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => (access.held.has(permission) ? 'allowed' : 'denied'),
}));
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
  url.search = '';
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
    view: 'SETTINGS_VIEW',
    area: 'Settings',
    page: (
      <MingoSettingsLayout>
        <MingoSettingsPage />
      </MingoSettingsLayout>
    ),
  },
];

describe.each(PAGES)('$name', ({ page, view, area }) => {
  it('is an access message without its View, whatever else the person holds', () => {
    expect(open(page, ['SETTINGS_MANAGE'])).toBe(`No access to ${area}`);
  });

  it('opens with its View', () => {
    expect(open(page, [view])).toBe('the page');
  });

  it('opens its edit form by link only with Manage on Settings', () => {
    expect(open(page, [view], '?edit=true')).toBe('Read-only access to Settings');
    expect(open(page, [view, 'SETTINGS_MANAGE'], '?edit=true')).toBe('the page');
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
