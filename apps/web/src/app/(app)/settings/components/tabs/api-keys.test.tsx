/**
 * The API keys table follows the app's one table flag: the grid table where it is on, card rows where it is off,
 * loading rows until it is answered. The grid is as tall as its rows and has its gear; the row
 * menu is its action column, and the card layout's columns are what they were.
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

/** Whether roles are drawn (RBAC), and whether the signed-in person has anything above View. */
const gates = vi.hoisted(() => ({ roles: 'off', manage: true }));
// The tab bar shared with Webhooks asks who may see both pages; the flag is off here, so there are no tabs.
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useRolesGate: () => gates.roles,
  useCustomerScopeGate: () => gates.roles,
  usePermissionGate: (permission: string) => (gates.manage || permission.endsWith('_VIEW') ? 'allowed' : 'denied'),
  usePermissionOrAdminGate: () => 'allowed',
  usePermissionRequirement: (permission: string) => ({
    met: gates.manage || permission.endsWith('_VIEW'),
    reason: `Needs ${permission}`,
  }),
}));
// What the cells say of a key's access is `api-keys-access.test.tsx`; here only that the columns are there.
const accessOf = vi.hoisted(() => () => ({
  role: 'Technician',
  customers: '2 customers',
  customerNames: ['Acme', 'Globex'],
  unnamedCustomers: 0,
  followsOwner: true,
  isNaming: false,
}));
vi.mock('../../hooks/use-key-access', () => ({
  useKeyAccess: (_keys: unknown, drawn: boolean) => (drawn ? accessOf : null),
}));

// Roles off: the page reads the switch from the session (what roles change here: `api-keys-lifecycle.test.tsx`).
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', () => ({
  backendRunsRoles: () => false,
  useAuthSession: () => ({ me: null }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings',
  useSearchParams: () => new URLSearchParams(),
}));

const KEY = {
  id: 'ak_live_7f3c',
  name: 'Billing export',
  description: 'Nightly export to the data warehouse',
  enabled: true,
  totalRequests: 1280,
  createdAt: '2026-10-01T09:30:00Z',
  expiresAt: null,
};

vi.mock('../../hooks/use-api-keys', () => ({
  useApiKeys: () => ({
    items: [KEY],
    isLoading: false,
    error: null,
    fetchApiKeys: async () => undefined,
    createApiKey: async () => undefined,
    updateApiKey: async () => undefined,
    regenerateApiKey: async () => undefined,
    setApiKeyEnabled: async () => undefined,
  }),
}));

import { ApiKeysTab } from './api-keys';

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
  gates.roles = 'off';
  gates.manage = true;
});

afterEach(() => {
  unmountAll();
  answerTableFlag('loading');
  window.localStorage.clear();
});

/** The page action labelled `label`. */
const pageButton = (container: HTMLElement, label: string) =>
  Array.from(container.querySelectorAll('button')).find(button => button.textContent?.trim() === label);

/** Opens the first row's menu; its rows, by label, with whether each is disabled. */
function rowMenu(container: HTMLElement): Record<string, boolean> {
  const trigger = container.querySelector<HTMLButtonElement>('[data-no-row-click] button[aria-label="More actions"]');
  if (!trigger) throw new Error('no row menu');
  act(() => {
    trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
  });
  return Object.fromEntries(
    Array.from(document.querySelectorAll('[role="menuitem"]')).map(item => [
      item.textContent ?? '',
      item.getAttribute('aria-disabled') === 'true',
    ]),
  );
}

async function tab() {
  const mounted = mount(<ApiKeysTab />);
  await settle();
  return mounted.container;
}

describe('ApiKeysTab', () => {
  it('flag off: card rows, nothing of the grid', async () => {
    answerTableFlag('off');
    const container = await tab();

    expect(container.textContent).toContain('Billing export');
    expect(hasGridMarkup(container)).toBe(false);
    // The row above the table holds the count and the auto-refresh picker, 30s by default.
    expect(container.querySelector('[data-table-meta] [aria-label="Auto-refresh: 30s"]')).not.toBeNull();
  });

  it('flag on: the grid table, filling the page, with its gear and the row menu as an action column', async () => {
    answerTableFlag('on');
    const container = await tab();

    expect(gridRoot(container)).not.toBeNull();
    expect(gridHeaderColumns(container)).toEqual(['name', 'enabled', 'id', 'totalRequests', 'createdAt', 'expiresAt']);
    expect(gridViewport(container)).toBeNull();
    expect(gridSettingsGear(container)).not.toBeNull();
    expect(gridActions()).toEqual([['actions', 56]]);
    // The count is drawn once, above the table: the grid header does not draw the card header's right slot.
    expect((container.textContent ?? '').match(/1 API key/g)).toHaveLength(1);
    // One line a key: the description follows the name.
    expect(container.querySelector('[data-part="secondary"]')?.textContent).toBe(
      'Nightly export to the data warehouse',
    );
    expect(container.querySelector('button[aria-label="More actions"]')).not.toBeNull();
  });

  it('flag not answered: loading rows, no key drawn in either layout', async () => {
    answerTableFlag('loading');
    const container = await tab();

    expect(container.textContent).not.toContain('Billing export');
    expect(hasGridMarkup(container)).toBe(false);
  });

  it("keeps the card layout's columns", async () => {
    answerTableFlag('off');
    await tab();

    expect(cardMeta()).toEqual([
      ['name', 'flex-1 min-w-0', undefined, undefined],
      ['enabled', 'w-auto shrink-0 content-md:w-[140px]', undefined, undefined],
      ['id', 'w-[240px] shrink-0', 'xl', undefined],
      ['totalRequests', 'w-[100px] shrink-0', 'lg', undefined],
      ['createdAt', 'w-[140px] shrink-0', 'lg', undefined],
      ['expiresAt', 'w-[140px] shrink-0', 'md', undefined],
      ['actions', 'w-12 shrink-0 flex-none', undefined, 'right'],
    ]);
  });

  it('roles flag not answered: loading rows, and no key can be created before the form knows about roles', async () => {
    answerTableFlag('on');
    gates.roles = 'loading';
    const container = await tab();

    expect(container.textContent).not.toContain('Billing export');
    expect(pageButton(container, 'Create API Key')?.disabled).toBe(true);
  });

  describe('with roles drawn (RBAC)', () => {
    beforeEach(() => {
      gates.roles = 'on';
    });

    it("the key's role and customers follow its status, and the figures make room for them", async () => {
      answerTableFlag('off');
      const container = await tab();

      expect(cardMeta()).toEqual([
        ['name', 'flex-1 min-w-0', undefined, undefined],
        ['enabled', 'w-auto shrink-0 content-md:w-[140px]', undefined, undefined],
        ['role', 'w-[140px] shrink-0', 'md', undefined],
        ['customers', 'w-[160px] shrink-0', 'lg', undefined],
        ['id', 'w-[240px] shrink-0', '2xl', undefined],
        ['totalRequests', 'w-[100px] shrink-0', 'xl', undefined],
        ['createdAt', 'w-[140px] shrink-0', 'xl', undefined],
        ['expiresAt', 'w-[140px] shrink-0', 'md', undefined],
        ['actions', 'w-12 shrink-0 flex-none', undefined, 'right'],
      ]);
      expect(container.textContent).toContain('TechnicianFollows yours');
      expect(container.textContent).toContain('2 customersAcme, Globex');
    });

    it('the grid has both columns too, with the same words', async () => {
      answerTableFlag('on');
      const container = await tab();

      expect(gridHeaderColumns(container)).toEqual([
        'name',
        'enabled',
        'role',
        'customers',
        'id',
        'totalRequests',
        'createdAt',
        'expiresAt',
      ]);
      expect(container.textContent).toContain('TechnicianFollows yours');
      expect(container.textContent).toContain('2 customersAcme, Globex');
    });
  });

  it.each(['off', 'on'])(
    'API keys View is enough for the own keys: Create and every row action act (roles %s)',
    async roles => {
      gates.roles = roles;
      gates.manage = false;
      answerTableFlag('off');
      const container = await tab();

      expect(pageButton(container, 'Create API Key')?.disabled).toBe(false);
      expect(rowMenu(container)).toEqual({ Details: false, Edit: false, Regenerate: false, Disable: false });
    },
  );
});
