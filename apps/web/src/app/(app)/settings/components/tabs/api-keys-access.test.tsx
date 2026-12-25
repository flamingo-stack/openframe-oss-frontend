/**
 * An API key's own role and customers on its page (CU-17tkuw6b740), over the real gates, readers and dialogs, a real
 * Relay store and the real requests, with only the server answered here: what the person is offered, what is sent, what
 * a refusal leaves on screen, and how a key's access reads afterwards, with no raw id anywhere.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, type GraphQLResponse, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { onAccessRefused } from '@/lib/access';
import { decodeGlobalId, toGlobalId } from '@/lib/relay-id';
import type { ApiKeyRecord } from '../../hooks/use-api-keys';

const person = vi.hoisted((): TestPerson => ({ me: null }));
const toast = vi.hoisted(() => vi.fn());
const server = vi.hoisted(() => ({
  keys: [] as unknown[],
  created: { ok: false, status: 500 } as { ok: boolean; status: number; data?: unknown; error?: string },
  /** What the person may give; null refuses the read. */
  grantable: null as {
    roles: { id: string; name: string; description: string | null; locked: boolean }[];
    customers: string[] | 'all';
  } | null,
  grantableReads: 0,
  /** The read is on its way until this resolves. */
  answering: null as Promise<void> | null,
  posts: [] as [path: string, body: Record<string, unknown> | undefined][],
}));

vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings/api-keys',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));

const CUSTOMERS: Record<string, string> = {
  'org-raw-acme': 'Acme',
  'org-raw-globex': 'Globex',
  'org-raw-initech': 'Initech',
};
const ok = (data: unknown) => ({ ok: true, status: 200, data });
vi.mock('@/lib/api-client', () => ({
  REQUEST_TIMEOUT_MS: 30_000,
  apiClient: {
    get: async () => ok(server.keys),
    put: async () => ok({}),
    post: async (path: string, body?: Record<string, unknown>) => {
      if (path === '/api/graphql') {
        const edges = Object.entries(CUSTOMERS).map(([organizationId, name]) => ({ node: { organizationId, name } }));
        return ok({ data: { organizations: { edges } } });
      }
      server.posts.push([path, body]);
      const { created } = server;
      if (created.ok) server.keys = [...server.keys, (created.data as { apiKey: unknown }).apiKey];
      return created;
    },
  },
}));

import { ApiKeysTab } from './api-keys';

const TECHNICIAN = { id: 'TECHNICIAN', name: 'Technician', description: null, locked: false };
const ADMIN = { id: 'ADMIN', name: 'Admin', description: null, locked: true };
const NIGHT_SHIFT = { id: '6900aa11bb22cc33dd44ee55', name: 'Night shift', description: null, locked: false };
const SECRET = 'ak_new.sk_only_once';

const customerRef = (id: string) => ({ id: toGlobalId('Organization', id), name: CUSTOMERS[id] });

const network = Network.create(async (operation, variables): Promise<GraphQLResponse> => {
  if (operation.name === 'useGrantableAccessQuery') {
    server.grantableReads += 1;
    await server.answering;
    if (!server.grantable) throw new Error('refused');
    const { roles, customers } = server.grantable;
    const all = customers === 'all';
    return {
      data: { grantableRoles: roles, grantableCustomers: { all, items: all ? [] : customers.map(customerRef) } },
    };
  }
  const nodes = (variables.ids as string[]).map(id => {
    const organizationId = decodeGlobalId(id)?.rawId ?? '';
    return { __typename: 'Organization', id, organizationId, name: CUSTOMERS[organizationId], image: null };
  });
  return { data: { nodes } };
});

const key = (over: Partial<ApiKeyRecord> = {}): ApiKeyRecord => ({
  id: 'ak_1',
  name: 'Billing export',
  description: 'Nightly export',
  enabled: true,
  createdAt: '2026-10-01T09:30:00Z',
  updatedAt: '2026-10-01T09:30:00Z',
  expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
  totalRequests: 5,
  successfulRequests: 5,
  failedRequests: 0,
  roleId: null,
  customers: null,
  ...over,
});

const settle = (ms = 20) =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });

type Me = { role?: { id: string; name: string }; customers?: string[] | 'all'; without?: 'CUSTOMERS_VIEW' };
function signIn({ role = { id: 'TECHNICIAN', name: 'Technician' }, customers = 'all', without }: Me = {}) {
  const all = customers === 'all';
  const access = { role, customers: { all, items: all ? [] : customers.map(customerRef) } };
  person.me = { ...everythingBut(...(without ? ([without, 'CUSTOMERS_MANAGE'] as const) : [])), ...access };
}

async function page(...keys: ApiKeyRecord[]) {
  server.keys = keys;
  const environment = new Environment({ network, store: new Store(new RecordSource()) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mount(
    <QueryClientProvider client={client}>
      <RelayEnvironmentProvider environment={environment}>
        <ApiKeysTab />
      </RelayEnvironmentProvider>
    </QueryClientProvider>,
  );
  await settle();
}

/** The dialog on top; the picker's open list is a `dialog` of its own, inside the popper's wrapper. */
const dialog = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]'))
    .filter(element => !element.closest('[data-radix-popper-content-wrapper]'))
    .at(-1);
const text = () => dialog()?.textContent ?? '';
const tableText = () => document.querySelector('[data-table-meta]')?.parentElement?.textContent ?? '';

async function press(label: string, scope: ParentNode = dialog() ?? document) {
  const target = Array.from(scope.querySelectorAll('button')).find(b => b.textContent?.trim() === label);
  if (!target) throw new Error(`no button "${label}"`);
  await act(async () => target.click());
  await settle();
}

async function choose(label: string) {
  const trigger = document.querySelector<HTMLButtonElement>('[data-no-row-click] button[aria-label="More actions"]');
  await act(async () => {
    trigger?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
  });
  const item = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
    i => i.textContent === label,
  );
  if (!item) throw new Error(`no menu item "${label}"`);
  await act(async () => item.click());
  await settle();
}

async function openCreate(name = 'Patch runner') {
  await press('Create API Key', document);
  const input = dialog()?.querySelector<HTMLInputElement>('input[placeholder="Enter Name Here"]');
  if (!input) throw new Error('no name');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, name);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const nameField = () => dialog()?.querySelector<HTMLInputElement>('input[placeholder="Enter Name Here"]')?.value;

const roleSelect = () => dialog()?.querySelector<HTMLButtonElement>('button[role="combobox"][aria-label="Role"]');
const options = () => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
async function openRoles() {
  await act(async () => {
    roleSelect()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  });
  return options();
}
async function pickRole(name: string) {
  const option = (await openRoles()).find(o => o.textContent === name);
  if (!option) throw new Error(`no role "${name}"`);
  await act(async () => option.click());
  await settle();
}

/** The two radios of the customers field, by label. */
const customersRadio = (label: string) =>
  Array.from(dialog()?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? []).find(radio =>
    radio.closest('label, div')?.textContent?.includes(label),
  );
const picker = () => dialog()?.querySelector<HTMLInputElement>('input[aria-label="Selected customers"]');
/** Opens the picker and turns these customers on or off. */
async function togglePicks(...names: string[]) {
  for (const name of names) {
    await act(async () => picker()?.focus());
    await settle();
    const option = options().find(o => o.textContent?.includes(name));
    if (!option) throw new Error(`no customer "${name}"`);
    await act(async () => option.click());
    await settle();
  }
}
const createRequest = () => server.posts[0]?.[1];

beforeEach(() => {
  stubLayoutApis();
  Element.prototype.scrollIntoView ??= () => undefined;
  Element.prototype.hasPointerCapture ??= () => false;
  vi.clearAllMocks();
  answerFeatureFlags({ roles: true, 'roles-customer-scope': true });
  signIn();
  server.grantable = { roles: [ADMIN, TECHNICIAN, NIGHT_SHIFT], customers: 'all' };
  server.grantableReads = 0;
  server.answering = null;
  server.posts = [];
  server.created = ok({ apiKey: key({ id: 'ak_new', name: 'Patch runner' }), fullKey: SECRET });
});

afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
  window.localStorage.clear();
});

describe('what a new key is created with', () => {
  it('the role of its owner until another is picked: neither a role nor customers are sent', async () => {
    await page();
    await openCreate();
    expect(roleSelect()?.textContent).toBe('Same as your role (Technician)');
    expect(text()).toContain('The key follows your role and customers as they change.');
    expect(customersRadio('Every customer')).toBeUndefined();

    await press('Create API Key');
    expect(createRequest()).toMatchObject({ name: 'Patch runner' });
    expect(createRequest()).not.toHaveProperty('roleId');
    expect(createRequest()).not.toHaveProperty('customers');
  });

  it("an Owner's own role reads Admin, and says why", async () => {
    signIn({ role: { id: 'OWNER', name: 'Owner' } });
    await page();
    await openCreate();
    expect(roleSelect()?.textContent).toBe('Same as your role (Admin)');
    expect(text()).toContain("An Owner's key acts as Admin.");
  });

  it('a role of its own keeps every customer unless some are picked', async () => {
    await page();
    await openCreate();
    expect((await openRoles()).map(o => o.textContent)).toEqual([
      'Same as your role (Technician)',
      'Admin',
      'Technician',
      'Night shift',
    ]);
    await act(async () => options().at(-1)?.click());
    await settle();
    expect(text()).toContain('The key keeps this role. It is disabled if your own access falls below it.');
    expect(customersRadio('Every customer')?.getAttribute('aria-checked')).toBe('true');
    expect(text()).not.toContain('Monitoring');

    await press('Create API Key');
    expect(createRequest()?.roleId).toBe(NIGHT_SHIFT.id);
    expect(createRequest()?.customers).toBeUndefined();
  });

  it('selected customers: at least one, sent by raw id, and the form says that Monitoring is off', async () => {
    await page();
    await openCreate();
    await pickRole('Technician');
    await act(async () => customersRadio('Selected customers')?.click());
    await settle();
    expect(text()).toContain('A key limited to some customers cannot use Monitoring.');

    await press('Create API Key');
    expect(server.posts).toEqual([]);
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe('Pick at least one customer');

    // The field may be scrolled out of the dialog: every refused press brings what is wrong back into view.
    const intoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    await press('Create API Key');
    expect(intoView.mock.contexts).toContain(dialog()?.querySelector('[role="alert"]'));
    intoView.mockRestore();

    await togglePicks('Acme', 'Initech');
    expect(dialog()?.querySelector('[role="alert"]')).toBeNull();
    await press('Create API Key');
    expect(createRequest()).toMatchObject({
      roleId: 'TECHNICIAN',
      customers: { all: false, organizationIds: ['org-raw-acme', 'org-raw-initech'] },
    });
  });

  it('Admin is always every customer: nothing to pick', async () => {
    await page();
    await openCreate();
    await pickRole('Admin');
    expect(customersRadio('Every customer')).toBeUndefined();
    await press('Create API Key');
    expect(createRequest()?.roleId).toBe('ADMIN');
    expect(createRequest()?.customers).toBeUndefined();
  });

  it('without Customers View, selected customers are closed with the reason', async () => {
    signIn({ without: 'CUSTOMERS_VIEW' });
    await page();
    await openCreate();
    await pickRole('Technician');
    expect(customersRadio('Selected customers')?.disabled).toBe(true);
    expect(text()).toContain('Needs View on Customers');
  });

  it('each opening asks again and starts empty', async () => {
    await page();
    await openCreate();
    await pickRole('Technician');
    await press('Cancel');
    await openCreate('');
    expect(server.grantableReads).toBe(2);
    expect(nameField()).toBe('');
    expect(roleSelect()?.textContent).toBe('Same as your role (Technician)');
  });
});

describe('a person limited to some customers', () => {
  beforeEach(() => signIn({ customers: ['org-raw-acme', 'org-raw-globex'] }));

  it('never every customer: their own, picked beforehand', async () => {
    server.grantable = { roles: [NIGHT_SHIFT], customers: ['org-raw-acme', 'org-raw-globex'] };
    await page();
    await openCreate();
    await pickRole('Night shift');
    expect(customersRadio('Every customer')).toBeUndefined();
    expect(text()).toContain('Acme');
    expect(text()).toContain('cannot use Monitoring');

    await togglePicks('Globex');
    await press('Create API Key');
    expect(createRequest()?.customers).toEqual({ all: false, organizationIds: ['org-raw-acme'] });
  });

  it('with no role to give, the key can only follow them, and the form says why', async () => {
    server.grantable = { roles: [], customers: ['org-raw-acme'] };
    await page();
    await openCreate();
    expect((await openRoles()).map(o => o.textContent)).toEqual(['Same as your role (Technician)']);
    expect(text()).toContain('Your access is limited to some customers');
  });

  it('with the customer scope off no role can be given: it would mean every customer', async () => {
    answerFeatureFlags({ roles: true, 'roles-customer-scope': false });
    server.grantable = { roles: [NIGHT_SHIFT], customers: ['org-raw-acme'] };
    await page();
    await openCreate();
    expect((await openRoles()).map(o => o.textContent)).toEqual(['Same as your role (Technician)']);
  });
});

it('the customer scope off: a role with no word of customers', async () => {
  answerFeatureFlags({ roles: true, 'roles-customer-scope': false });
  await page();
  await openCreate();
  await pickRole('Technician');
  expect(customersRadio('Every customer')).toBeUndefined();
  await press('Create API Key');
  expect(createRequest()?.roleId).toBe('TECHNICIAN');
  expect(createRequest()?.customers).toBeUndefined();
});

describe('when what may be given is not there', () => {
  it('while the roles are read the field is loading, and a key that follows its owner can already be created', async () => {
    server.answering = new Promise(() => undefined);
    await page();
    await openCreate();
    expect(
      dialog()
        ?.querySelector('[aria-busy="true"]')
        ?.contains(roleSelect() ?? null),
    ).toBe(true);
    expect(dialog()?.querySelector('[role="alert"]')).toBeNull();
    await press('Create API Key');
    expect(createRequest()).not.toHaveProperty('roleId');
    expect(text()).toContain(SECRET);
  });

  it('the roles cannot be read: the form says so, Retry reads them, and the key may still follow its owner', async () => {
    server.grantable = null;
    await page();
    await openCreate();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load");
    expect(roleSelect()?.disabled).toBe(true);

    server.grantable = { roles: [TECHNICIAN], customers: 'all' };
    await press('Retry');
    expect(dialog()?.querySelector('[role="alert"]')).toBeNull();
    await pickRole('Technician');
    await press('Create API Key');
    expect(createRequest()?.roleId).toBe('TECHNICIAN');
  });

  it('a role that may no longer be given: the backend says why, the form stays filled, the role is marked', async () => {
    const accessRefused = vi.fn();
    const unsubscribe = onAccessRefused(accessRefused);
    await page();
    await openCreate();
    await pickRole('Night shift');
    const why = 'You cannot give a role with more access than your own';
    server.created = { ok: false, status: 403, error: why, data: { code: 'GRANT_NOT_ALLOWED' } };
    server.grantable = { roles: [TECHNICIAN], customers: 'all' };
    await press('Create API Key');
    unsubscribe();

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Create failed', description: why }));
    expect(accessRefused).toHaveBeenCalledOnce();
    expect(nameField()).toBe('Patch runner');
    expect(roleSelect()?.textContent).toBe('Night shift');
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain('You cannot give the role');

    // Marked, so it is not sent again; another one is.
    await press('Create API Key');
    expect(server.posts).toHaveLength(1);
    await pickRole('Technician');
    expect(dialog()?.querySelector('[role="alert"]')).toBeNull();
    server.created = ok({ apiKey: key({ id: 'ak_new', roleId: 'TECHNICIAN' }), fullKey: SECRET });
    await press('Create API Key');
    expect(server.posts[1][1]?.roleId).toBe('TECHNICIAN');
    expect(text()).toContain(SECRET);
  });
});

describe("a key's access, afterwards", () => {
  const own = {
    roleId: NIGHT_SHIFT.id,
    customers: { all: false, organizationIds: ['org-raw-globex', 'org-raw-acme'] },
  };
  const noRawId = () => {
    for (const id of [NIGHT_SHIFT.id, ...Object.keys(CUSTOMERS)]) expect(document.body.textContent).not.toContain(id);
  };

  it('the list: the role and the customers by name', async () => {
    await page(key(own));
    expect(tableText()).toContain('Night shift');
    expect(tableText()).not.toContain('Follows yours');
    expect(tableText()).toContain('2 customersAcme, Globex');
    noRawId();
  });

  it("the list: a key with no role of its own shows its owner's, an Owner's as Admin", async () => {
    signIn({ role: { id: 'OWNER', name: 'Owner' } });
    await page(key());
    expect(tableText()).toContain('AdminFollows yours');
    expect(tableText()).toContain('Every customer');
    // Nothing on the page needed what the person may give.
    expect(server.grantableReads).toBe(0);
  });

  it('names the person may not read: "Custom role" and how many customers', async () => {
    signIn({ without: 'CUSTOMERS_VIEW' });
    server.grantable = null;
    await page(key(own));
    expect(tableText()).toContain('Custom role');
    expect(tableText()).toContain('2 customers');
    noRawId();
  });

  it('Details: the role and every customer', async () => {
    await page(key(own));
    await choose('Details');
    expect(dialog()?.textContent).toContain('RoleNight shiftCustomers');
    expect(Array.from(dialog()?.querySelectorAll('li') ?? []).map(li => li.textContent)).toEqual(['Acme', 'Globex']);
    noRawId();
  });

  it('Edit shows both and how to change them', async () => {
    await page(key(own));
    await choose('Edit');
    expect(text()).toContain('RoleNight shift');
    expect(text()).toContain('CustomersAcmeGlobex');
    expect(text()).toContain('To change them, create a new key.');
    expect(roleSelect()).toBeNull();
  });

  it.each([
    ['its own', own, 'The new key keeps the role and customers: Night shift, 2 customers.'],
    [
      "its owner's",
      { roleId: null, customers: null },
      'The new key keeps following your role and customers: Technician, Every customer.',
    ],
  ])('Regenerate says that the new key keeps %s', async (_name, access, sentence) => {
    await page(key(access));
    await choose('Regenerate');
    expect(text()).toContain(sentence);
  });

  it('the secret is shown once, with what the key may do', async () => {
    server.created = ok({ apiKey: key({ id: 'ak_new', name: 'Patch runner', ...own }), fullKey: SECRET });
    await page();
    await openCreate();
    await press('Create API Key');
    await settle();
    expect(text()).toContain('Copy your key now');
    expect(text()).toContain('It is shown once. After you close this, only the key ID stays visible.');
    const rows = Array.from(dialog()?.querySelectorAll('dl > div') ?? []).map(row => row.textContent);
    expect(rows.slice(0, 3)).toEqual(['NamePatch runner', 'RoleNight shift', 'CustomersAcmeGlobex']);
    expect(rows[3]).toMatch(/^Expires\d/);
    expect(text()).not.toContain('Recorded as');

    await press('I have saved it');
    expect(document.body.textContent).not.toContain(SECRET);
    noRawId();
  });
});

it("roles not drawn: today's form, list and secret dialog, and nothing is asked", async () => {
  answerFeatureFlags({ roles: false, 'roles-customer-scope': true });
  await page(key({ roleId: NIGHT_SHIFT.id }));
  expect(tableText()).not.toContain('Role');
  await openCreate();
  expect(roleSelect()).toBeNull();
  await press('Create API Key');
  expect(Object.keys(createRequest() ?? {})).toEqual(['name', 'description', 'expiresAt']);
  expect(text()).toContain('API Key Created');
  expect(text()).not.toContain('Night shift');
  expect(server.grantableReads).toBe(0);
});
