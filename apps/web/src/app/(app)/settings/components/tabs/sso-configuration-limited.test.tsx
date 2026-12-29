/**
 * SSO Configuration for a person limited to some customers (RBAC customer scope, CU-17tkuw6b742), over the real gates:
 * how people sign in holds for the whole company, so they read the page and change nothing on it, with the reason on
 * each control. With every customer, or either flag off, everything acts. The table itself is `sso-configuration.test`.
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings/sso',
  useSearchParams: () => new URLSearchParams(),
}));
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('../disable-openframe-sso-modal', () => ({
  DisableOpenframeSsoModal: (modal: { open: boolean }) => (modal.open ? <p>turn the login off?</p> : null),
}));

/** Every request that changes how people sign in, and what the page reads. */
const sso = vi.hoisted(() => ({
  enabled: true,
  openframe: true,
  change: vi.fn(),
  reads: {} as object,
  domain: {} as object,
}));
vi.mock('../../hooks/use-sso-config', () => ({ useSsoConfig: () => sso.reads }));
vi.mock('../../hooks/use-tenant-domain', () => ({ useTenantDomain: () => sso.domain }));

import { SsoConfigurationTab } from './sso-configuration';

const REASON = 'Needs access to every customer';
const TABLES: [string, boolean][] = [
  ['card rows', false],
  ['the grid table', true],
];

// The same functions on every render, as the real hooks hand them back: the page reads on mount, keyed on them.
sso.reads = {
  fetchAvailableProviders: async () => [
    { provider: 'google', displayName: 'Google Workspace' },
    { provider: 'microsoft', displayName: 'Microsoft' },
  ],
  fetchProviderConfig: async (provider: string) => {
    if (provider === 'openframe') return { enabled: sso.openframe };
    if (provider !== 'google') return undefined;
    return { enabled: sso.enabled, clientId: 'client-id', clientSecret: 'secret', allowedDomains: ['acme.test'] };
  },
  updateProviderConfig: async (...args: unknown[]) => sso.change('save', ...args),
  toggleProviderEnabled: async (...args: unknown[]) => sso.change('toggle', ...args),
  deleteProviderConfig: async (...args: unknown[]) => sso.change('delete', ...args),
};
sso.domain = {
  fetchTenantDomain: async () => ({ domain: 'acme.test', generic: false, autoAllow: true }),
  updateSharedAutoProvision: async (enabled: boolean) => {
    sso.change('open access', enabled);
    return { success: true };
  },
};

const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 10))));

/** `data-table-grid` is the app's one table flag. */
function answer(flags: { roles?: boolean; scope?: boolean; grid?: boolean } = {}) {
  const { roles = true, scope = true, grid = false } = flags;
  answerFeatureFlags({ roles, 'roles-customer-scope': scope, 'data-table-grid': grid });
}

async function open() {
  mount(<SsoConfigurationTab />);
  await settle();
}

const control = (name: string) =>
  document.querySelector<HTMLButtonElement>(`#${name}`) ??
  [...document.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === name || element.textContent?.trim() === name,
  );
const press = async (name: string) => {
  await act(async () => control(name)?.click());
  await settle();
};
const isOff = (name: string) => {
  const element = control(name);
  return element ? element.disabled || element.getAttribute('aria-disabled') === 'true' : null;
};
/** The reason as the keyboard reads it: from the focusable box around the disabled control. */
function reasonOf(name: string) {
  const box = control(name)?.closest<HTMLElement>('span[tabindex="0"]');
  if (!box) return null;
  act(() => box.focus());
  const reason = document.getElementById(box.getAttribute('aria-describedby') ?? '')?.textContent;
  act(() => box.blur());
  return reason;
}
const openDetails = async () => {
  const row = [...document.querySelectorAll('span, p, div')].findLast(
    element => element.textContent === 'Google Workspace',
  );
  await act(async () => (row as HTMLElement | undefined)?.click());
  await settle();
};
const text = () => document.body.textContent ?? '';

const ADD = 'Add SSO Configuration';
const EDIT = 'Edit Google Workspace';
const OPENFRAME_LOGIN = 'openframe-sso-enabled';
const OPEN_ACCESS = 'shared-auto-provision';

beforeEach(() => {
  stubLayoutApis();
  vi.clearAllMocks();
  Object.assign(sso, { enabled: true, openframe: true });
  person.me = limitedTo('own');
  answer();
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

describe('limited to some customers', () => {
  it.each(TABLES)(
    '%s: Add, Edit and both switches are disabled with the reason, and nothing opens',
    async (_n, grid) => {
      answer({ grid });
      await open();
      for (const name of [ADD, EDIT, OPENFRAME_LOGIN, OPEN_ACCESS]) {
        expect([name, isOff(name), reasonOf(name)]).toEqual([name, true, REASON]);
        await press(name);
      }
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(text()).not.toContain('turn the login off?');
      expect(sso.change).not.toHaveBeenCalled();
    },
  );

  it('reads the page: the provider, its domains, and how the two switches stand', async () => {
    await open();
    expect(text()).toContain('Google Workspace');
    expect(text()).toContain('acme.test');
    expect([OPENFRAME_LOGIN, OPEN_ACCESS].map(name => control(name)?.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
    ]);
  });

  it.each([
    ['an active provider', 'Disable', true],
    ['an inactive provider', 'Enable', false],
  ])('%s: its details open, %s and Delete are disabled with the reason', async (_name, toggle, enabled) => {
    sso.enabled = enabled;
    await open();
    await openDetails();
    expect(text()).toContain('Configuration Details');
    expect(text()).toContain('client-id');
    for (const name of [toggle, 'Delete Configuration']) {
      expect([name, isOff(name), reasonOf(name)]).toEqual([name, true, REASON]);
      await press(name);
    }
    expect(text()).not.toContain('Confirm');
    expect(sso.change).not.toHaveBeenCalled();
  });

  it('without Manage on the area either: the role is the reason', async () => {
    person.me = {
      ...limitedTo('own'),
      permissions: everythingBut('SETTINGS_MANAGE', 'USERS_AND_ROLES_MANAGE').permissions,
    };
    await open();
    expect([ADD, OPEN_ACCESS].map(reasonOf)).toEqual(['Needs Manage on Settings', 'Needs Manage on Users and roles']);
  });
});

it('not known yet whether limited: no reason on any control, and every one of them closes once it is', async () => {
  useFeatureFlagsStore.getState().reset();
  await open();
  expect([ADD, OPENFRAME_LOGIN, OPEN_ACCESS].map(reasonOf)).toEqual([null, null, null]);
  await act(async () => answer());
  await settle();
  expect([ADD, EDIT, OPENFRAME_LOGIN, OPEN_ACCESS].map(reasonOf)).toEqual([REASON, REASON, REASON, REASON]);
  expect([ADD, EDIT, OPENFRAME_LOGIN, OPEN_ACCESS].map(isOff)).toEqual([true, true, true, true]);
});

describe.each<[string, () => void]>([
  ['with every customer', () => void (person.me = { ...everythingBut(), customers: { all: true, items: [] } })],
  ['limited, the customer scope off', () => answer({ scope: false })],
  ['limited, roles off', () => answer({ roles: false })],
])('%s', (_name, change) => {
  beforeEach(change);

  it('Add and Edit open the form, with no reason on them', async () => {
    await open();
    expect([ADD, EDIT, OPENFRAME_LOGIN, OPEN_ACCESS].map(reasonOf)).toEqual([null, null, null, null]);
    await press(ADD);
    expect(text()).toContain('New SSO Configuration');
    await press('Cancel');
    await press(EDIT);
    expect(text()).toContain('Edit SSO Configuration');
  });

  it('open access is switched, and an inactive provider enabled', async () => {
    sso.enabled = false;
    await open();
    await press(OPEN_ACCESS);
    expect(sso.change).toHaveBeenLastCalledWith('open access', false);
    await openDetails();
    await press('Enable');
    expect(sso.change).toHaveBeenLastCalledWith('toggle', 'google', true);
  });
});
