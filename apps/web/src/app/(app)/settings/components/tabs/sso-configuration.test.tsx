/**
 * The SSO providers table follows the app's one table flag: the grid table where it is on, card rows where it is off,
 * loading rows until it is answered. A handful of rows under the sign-in card: the grid keeps its natural height. The
 * edit button is its action column, and the card layout's columns are what they were.
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import {
  answerTableFlag,
  gridHeaderColumns,
  gridRoot,
  gridSettingsGear,
  gridViewport,
  hasGridMarkup,
  stubLayoutApis,
} from '@/app/hooks/use-table-layout.fixtures';

interface SeenColumn {
  id?: string;
  accessorKey?: string;
  size?: number;
  meta?: { width?: string; hideAt?: string; align?: string; gridKind?: string };
}

/** The columns the table handed `useDataTable`: what the two layouts read of them. */
const seen = vi.hoisted(() => ({ columns: [] as SeenColumn[] }));

vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => {
  const actual = await importOriginal<{ useDataTable: (options: { columns: SeenColumn[] }) => unknown }>();
  return {
    ...actual,
    useDataTable: (options: { columns: SeenColumn[] }) => {
      seen.columns = options.columns;
      return actual.useDataTable(options);
    },
  };
});

// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings',
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * The signed-in person's permissions (RBAC): all held unless a test takes some away. `asked` lists every permission the
 * tab asked about.
 */
const access = vi.hoisted(() => ({ missing: new Set<string>(), asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    return access.missing.has(permission) ? 'denied' : 'allowed';
  },
  usePermissionRequirement: (permission: string) => {
    access.asked.push(permission);
    return { met: !access.missing.has(permission), reason: `Needs ${permission}` };
  },
}));

vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);

// The hooks hand back the same functions on every render, as the real ones do (the tab reads on mount, keyed on them).
const sso = vi.hoisted(() => ({
  config: {
    // Microsoft has no configuration yet: it is what Add SSO Configuration offers.
    fetchAvailableProviders: async () => [
      { provider: 'google', displayName: 'Google Workspace' },
      { provider: 'microsoft', displayName: 'Microsoft' },
    ],
    fetchProviderConfig: async (provider: string) =>
      provider === 'google'
        ? {
            enabled: true,
            clientId: 'client-id',
            clientSecret: null,
            allowedDomains: ['acme.io'],
            autoProvisionUsers: true,
          }
        : null,
    updateProviderConfig: async () => undefined,
    toggleProviderEnabled: async () => undefined,
    deleteProviderConfig: async () => undefined,
  },
  domain: {
    fetchTenantDomain: vi.fn(async () => ({ domain: 'acme.io', generic: false, autoAllow: false })),
    updateSharedAutoProvision: async () => undefined,
    isLoading: false,
    isUpdating: false,
  },
}));

vi.mock('../../hooks/use-sso-config', () => ({ useSsoConfig: () => sso.config }));
vi.mock('../../hooks/use-tenant-domain', () => ({ useTenantDomain: () => sso.domain }));

import { SsoConfigurationTab } from './sso-configuration';

const settle = async () => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
};
/** What the card layout reads of each column. */
const cardMeta = () =>
  seen.columns.map(({ id, accessorKey, meta }) => [id ?? accessorKey, meta?.width, meta?.hideAt, meta?.align]);
/** The grid's action columns. */
const gridActions = () =>
  seen.columns.filter(column => column.meta?.gridKind === 'action').map(({ id, size }) => [id, size]);

beforeEach(() => {
  stubLayoutApis();
  seen.columns = [];
  access.missing = new Set();
  access.asked = [];
  sso.domain.fetchTenantDomain.mockClear();
});

afterEach(() => {
  unmountAll();
  answerTableFlag('loading');
  window.localStorage.clear();
});

async function tab() {
  const mounted = mount(<SsoConfigurationTab />);
  await settle();
  return mounted.container;
}
const editButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>('button[aria-label="Edit Google Workspace"]');
/** The page action labelled `label`. */
const pageButton = (container: HTMLElement, label: string) =>
  Array.from(container.querySelectorAll('button')).find(button => button.textContent?.trim() === label);
/** A sign-in option's switch, by its row's id: whether it is disabled, or null when the row is not drawn. */
const optionDisabled = (container: HTMLElement, id: string) => {
  const option = container.querySelector<HTMLButtonElement>(`#${id}`);
  return option ? option.disabled : null;
};

describe('SsoConfigurationTab', () => {
  it('flag off: card rows, the edit button outlined', async () => {
    answerTableFlag('off');
    const container = await tab();

    expect(container.textContent).toContain('Google Workspace');
    expect(hasGridMarkup(container)).toBe(false);
    expect(editButton(container)?.className).not.toContain('border-0');
  });

  it('flag on: the grid table with its gear, at its natural height, the edit button in its action column', async () => {
    answerTableFlag('on');
    const container = await tab();

    expect(gridRoot(container)).not.toBeNull();
    expect(gridHeaderColumns(container)).toEqual(['provider', 'status', 'allowedDomains', 'hasConfig']);
    expect(gridSettingsGear(container)).not.toBeNull();
    // Under the sign-in card and the search: the page scrolls, the table has no viewport of its own.
    expect(gridViewport(container)).toBeNull();
    expect(gridActions()).toEqual([['actions', 56]]);
    // The count is drawn once, above the table: the grid header does not draw the card header's right slot.
    expect((container.textContent ?? '').match(/1 result/g)).toHaveLength(1);
    expect(editButton(container)?.className).toContain('border-0');
    // One line a provider: its key follows its name.
    expect(container.querySelector('[data-part="secondary"]')?.textContent).toBe('google');
  });

  it('flag not answered: loading rows, no provider drawn in either layout', async () => {
    answerTableFlag('loading');
    const container = await tab();

    expect(editButton(container)).toBeNull();
    expect(hasGridMarkup(container)).toBe(false);
  });

  it("keeps the card layout's columns: the edit column keeps its own width", async () => {
    answerTableFlag('off');
    await tab();

    expect(cardMeta()).toEqual([
      ['provider', 'flex-1 min-w-0', undefined, undefined],
      ['status', 'w-auto shrink-0 content-md:w-[120px]', undefined, undefined],
      ['allowedDomains', 'w-[220px] shrink-0', 'md', undefined],
      ['hasConfig', 'w-[140px] shrink-0', 'lg', undefined],
      ['actions', 'w-11 shrink-0 content-md:w-16', undefined, 'right'],
    ]);
  });

  describe('RBAC', () => {
    it('with every permission: the providers, the OpenFrame login and open access all act', async () => {
      answerTableFlag('off');
      const container = await tab();

      expect(pageButton(container, 'Add SSO Configuration')?.disabled).toBe(false);
      expect(editButton(container)?.disabled).toBe(false);
      expect(optionDisabled(container, 'openframe-sso-enabled')).toBe(false);
      expect(optionDisabled(container, 'shared-auto-provision')).toBe(false);
    });

    it('without Settings Manage: Add, Edit and the OpenFrame login are disabled; open access stays its own', async () => {
      access.missing = new Set(['SETTINGS_MANAGE']);
      answerTableFlag('off');
      const container = await tab();

      expect(pageButton(container, 'Add SSO Configuration')?.disabled).toBe(true);
      expect(editButton(container)?.disabled).toBe(true);
      expect(optionDisabled(container, 'openframe-sso-enabled')).toBe(true);
      expect(optionDisabled(container, 'shared-auto-provision')).toBe(false);
    });

    it('without Users and roles Manage: the open access switch is disabled', async () => {
      access.missing = new Set(['USERS_AND_ROLES_MANAGE']);
      answerTableFlag('off');
      const container = await tab();

      expect(optionDisabled(container, 'shared-auto-provision')).toBe(true);
      expect(optionDisabled(container, 'openframe-sso-enabled')).toBe(false);
    });

    it('without Users and roles View: the domain is never asked for and its row is not drawn', async () => {
      access.missing = new Set(['USERS_AND_ROLES_VIEW', 'USERS_AND_ROLES_MANAGE']);
      answerTableFlag('off');
      const container = await tab();

      expect(access.asked).toContain('USERS_AND_ROLES_VIEW');
      expect(sso.domain.fetchTenantDomain).not.toHaveBeenCalled();
      expect(optionDisabled(container, 'shared-auto-provision')).toBeNull();
      expect(optionDisabled(container, 'openframe-sso-enabled')).toBe(false);
    });
  });
});
