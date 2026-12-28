/**
 * Monitoring → Configuration Profiles: one page of profiles per request, searched, filtered and paged by the server
 * (`mdmProfilesConnection`), the cursor in the URL. Over the real table, the real pager and a fake network.
 *
 * What matters:
 * - the URL's search, Customers and Status filters and cursor reach the query as they are, pasted spaces trimmed
 * - Next writes the next cursor; Previous asks the server for the page before (`last` / `before`)
 * - a cursor from before server paging (a number) reads the first page
 * - a profile saved, deleted or retried anywhere (`markListChanged('mdmProfiles')`) reads the page again
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { markListChanged } from '@/lib/list-refresh';

// RBAC (CU-17tkuw6b73x), over the real gates: a person who may do everything unless a test says otherwise.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The auto-refresh waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const names = [
    'profilesTableQuery',
    'profileRow_profile',
    'useProfileCustomersQuery',
    'profileDefaultsDialogQuery',
    'profileRecord_rule',
    'useProfileMutationsUpdateDefaultsMutation',
    'useDiskEncryptionListRowQuery',
    'diskEncryptionSummary_counts',
  ];
  const loaded = await Promise.all([
    import('@/__generated__/profilesTableQuery.graphql'),
    import('@/__generated__/profileRow_profile.graphql'),
    import('@/__generated__/useProfileCustomersQuery.graphql'),
    import('@/__generated__/profileDefaultsDialogQuery.graphql'),
    import('@/__generated__/profileRecord_rule.graphql'),
    import('@/__generated__/useProfileMutationsUpdateDefaultsMutation.graphql'),
    import('@/__generated__/useDiskEncryptionListRowQuery.graphql'),
    import('@/__generated__/diskEncryptionSummary_counts.graphql'),
  ]);
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index].default]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

import { WindowsProfiles } from './profiles-list';

const PAGE_SIZE = 20;
/** The table flag is left out: off. */
const FLAGS = { roles: true, 'roles-customer-scope': true };
const EVERY_CUSTOMER = { ...everythingBut(), customers: { all: true, items: [] } };

const profile = (index: number) => ({
  id: `profile-${index}`,
  name: `Clipboard ${index}`,
  organizationIds: ['customer-a1'],
  verified: 1,
  verifying: 0,
  pending: 0,
  failed: 0,
  createdAt: '2026-12-08T10:00:00Z',
  incidentRule: { createIncident: true, severity: 'MEDIUM' },
});

const initialDefaults = {
  __typename: 'MdmProfileIncidentRule',
  createIncident: false,
  severity: 'MEDIUM',
  createTicket: false,
  ticketStatusId: null,
  ticketAssigneeId: null,
};

/** What the fake server answers, by operation: a full page of 42 profiles, with more after it. */
const ANSWERS: Record<string, unknown> = {
  profilesTableQuery: {
    mdmProfilesConnection: {
      edges: Array.from({ length: PAGE_SIZE }, (_, index) => ({ node: profile(index + 1) })),
      pageInfo: { startCursor: 'c-start', endCursor: 'c-end', hasNextPage: true, hasPreviousPage: false },
      filteredCount: 42,
      organizationIds: ['customer-a1'],
    },
  },
  useProfileCustomersQuery: {
    nodes: [
      { __typename: 'Organization', id: 'org-global-a1', organizationId: 'customer-a1', name: 'Alpha', image: null },
    ],
  },
};

let requests: { name: string; variables: Record<string, unknown> }[] = [];
let existingCount: number;
let defaults: typeof initialDefaults;
let defaultsResponse: Promise<void>;
let saveRefused: boolean;
let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

async function render(element: ReactElement) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      if (request.name === 'profileDefaultsDialogQuery') {
        await defaultsResponse;
        return {
          data: { mdmProfileIncidentDefaults: defaults, mdmProfilesConnection: { filteredCount: existingCount } },
        };
      }
      if (request.name === 'useProfileMutationsUpdateDefaultsMutation') {
        if (saveRefused) return { errors: [{ message: 'Incident defaults were refused.' }] };
        defaults = { ...defaults, ...(variables.input as Partial<typeof defaults>) };
        return { data: { updateMdmProfileIncidentDefaults: defaults } };
      }
      return { data: ANSWERS[request.name] as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
}

const openAt = (search: string) => window.history.replaceState(null, '', `/monitoring?tab=profiles${search}`);
const reads = () => requests.filter(request => request.name === 'profilesTableQuery');
const saves = () => requests.filter(request => request.name === 'useProfileMutationsUpdateDefaultsMutation');
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const urlParams = () => new URLSearchParams(window.location.search);
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
  );
const click = async (label: string) => {
  const element = button(label);
  expect(element).toBeTruthy();
  act(() => element?.click());
  await settle();
};

async function moveInHistory(direction: 'back' | 'forward') {
  await act(async () => {
    const navigated = new Promise(resolve => window.addEventListener('popstate', resolve, { once: true }));
    window.history[direction]();
    await navigated;
  });
  await settle();
}

beforeEach(() => {
  person.me = EVERY_CUSTOMER;
  vi.clearAllMocks();
  stubLayoutApis();
  answerFeatureFlags(FLAGS);
  requests = [];
  existingCount = 73;
  defaults = initialDefaults;
  defaultsResponse = Promise.resolve();
  saveRefused = false;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  answerTableFlag('loading');
});

describe('the Configuration Profiles list', () => {
  it('returns focus to Incident Defaults after pointer activation without focusing its trigger first', async () => {
    openAt('');
    await render(<WindowsProfiles />);
    const search = document.querySelector<HTMLInputElement>('[aria-label="Search configuration profiles"]');
    const trigger = button('Incident Defaults');
    search?.focus();
    expect(document.activeElement).toBe(search);

    await click('Incident Defaults');
    await click('Cancel');

    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('draws Add Profile and Incident Defaults disabled without Manage on Devices', async () => {
    person.me = { ...EVERY_CUSTOMER, ...everythingBut('DEVICES_MANAGE') };
    openAt('');
    await render(<WindowsProfiles />);

    expect(button('Add Profile')?.disabled).toBe(true);
    expect(button('Incident Defaults')?.disabled).toBe(true);
    await click('Incident Defaults');
    expect(dialog()).toBeNull();
  });

  // Every customer's profiles start with the defaults; a profile is made for the customers a person has.
  it('limited to some customers: Incident Defaults is disabled with the reason, Add Profile works', async () => {
    person.me = limitedTo('customer-a1');
    openAt('');
    await render(<WindowsProfiles />);

    expect(button('Incident Defaults')?.disabled).toBe(true);
    const box = button('Incident Defaults')?.closest<HTMLElement>('span[tabindex="0"]');
    act(() => box?.focus());
    expect(document.getElementById(box?.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Needs access to every customer',
    );
    await click('Incident Defaults');
    expect(dialog()).toBeNull();

    expect(button('Add Profile')?.disabled).toBe(false);
    await click('Add Profile');
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the customer scope', 'roles-customer-scope'],
    ['roles', 'roles'],
  ])('limited to some customers, %s off: Incident Defaults opens', async (_name, flag) => {
    person.me = limitedTo('customer-a1');
    answerFeatureFlags({ ...FLAGS, [flag]: false });
    openAt('');
    await render(<WindowsProfiles />);

    await click('Incident Defaults');
    expect(dialog()).not.toBeNull();
  });

  it('draws the defaults controls disabled while loading and allows cancellation', async () => {
    openAt('');
    defaultsResponse = new Promise(() => {});
    await render(<WindowsProfiles />);
    await click('Incident Defaults');

    expect(dialog()?.textContent).toContain('Create an incident');
    expect(dialog()?.textContent).toContain('Create a ticket');
    expect(dialog()?.textContent).toContain('Apply to existing custom profiles');
    expect(dialog()?.querySelector('fieldset')?.hasAttribute('disabled')).toBe(true);
    expect(button('Save Defaults')?.disabled).toBe(true);
    expect(dialog()?.textContent).not.toContain('73 existing custom profiles');
    await click('Cancel');
    expect(dialog()).toBeNull();
    expect(saves()).toHaveLength(0);
  });

  it('reads the unfiltered custom profile count in Incident Defaults', async () => {
    openAt('&profilesStatuses=FAILED');
    await render(<WindowsProfiles />);

    await click('Incident Defaults');

    expect(dialog()?.textContent).toContain('Apply to 73 existing custom profiles');
    expect(dialog()?.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe('false');
    expect(button('Save Defaults')?.disabled).toBe(true);
  });

  it('saves workspace defaults without applying them to existing profiles by default', async () => {
    openAt('');
    await render(<WindowsProfiles />);
    await click('Incident Defaults');

    act(() => dialog()?.querySelector<HTMLButtonElement>('[role="switch"]')?.click());
    await click('Save Defaults');

    expect(saves().map(request => request.variables)).toEqual([
      {
        input: {
          createIncident: true,
          severity: 'MEDIUM',
          createTicket: false,
          ticketStatusId: null,
          ticketAssigneeId: null,
        },
        applyToExisting: false,
      },
    ]);
    expect(dialog()).toBeNull();
    await click('Incident Defaults');
    expect(dialog()?.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
  });

  it('keeps the dialog open with the edits when the defaults save fails, and Cancel still closes it', async () => {
    openAt('');
    saveRefused = true;
    await render(<WindowsProfiles />);
    await click('Incident Defaults');

    act(() => dialog()?.querySelector<HTMLButtonElement>('[role="switch"]')?.click());
    await click('Save Defaults');

    expect(saves()).toHaveLength(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Could not save incident defaults',
        description: 'Incident defaults were refused.',
        variant: 'destructive',
      }),
    );
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Incident defaults saved' }));
    expect(dialog()).not.toBeNull();
    expect(dialog()?.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
    expect(button('Save Defaults')?.disabled).toBe(false);

    await click('Cancel');
    expect(dialog()).toBeNull();
    await click('Incident Defaults');
    expect(dialog()?.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
  });

  it('applies the defaults to existing profiles only after selecting the checkbox and saving', async () => {
    openAt('');
    await render(<WindowsProfiles />);
    const listReadsBeforeApply = reads().length;
    await click('Incident Defaults');
    act(() => dialog()?.querySelector<HTMLButtonElement>('[role="checkbox"]')?.click());

    expect(saves()).toHaveLength(0);
    await click('Save Defaults');

    expect(saves()).toHaveLength(1);
    expect(saves()[0]?.variables.applyToExisting).toBe(true);
    expect(dialog()).toBeNull();
    expect(reads().length).toBeGreaterThan(listReadsBeforeApply);
  });

  it('disables applying defaults when the workspace has no custom profiles', async () => {
    openAt('');
    existingCount = 0;
    await render(<WindowsProfiles />);
    await click('Incident Defaults');

    expect(dialog()?.textContent).toContain('Apply to 0 existing custom profiles');
    expect(dialog()?.querySelector<HTMLButtonElement>('[role="checkbox"]')?.disabled).toBe(true);
  });

  it('restores first-page status filters on Back and Forward', async () => {
    openAt('');
    await render(<WindowsProfiles />);
    const entries = history.length;

    await click('Filter by Status');
    await click('Failed');
    await click('Apply');
    await click('Filter by Status');
    await click('Verified');
    await click('Apply');

    expect(history.length).toBe(entries + 2);
    expect(urlParams().getAll('profilesStatuses')).toEqual(['FAILED', 'VERIFIED']);
    await moveInHistory('back');
    expect(urlParams().getAll('profilesStatuses')).toEqual(['FAILED']);
    expect(reads().at(-1)?.variables.filter).toEqual({ organizationIds: [], statuses: ['FAILED'] });
    await moveInHistory('forward');
    expect(urlParams().getAll('profilesStatuses')).toEqual(['FAILED', 'VERIFIED']);
    expect(reads().at(-1)?.variables.filter).toEqual({ organizationIds: [], statuses: ['FAILED', 'VERIFIED'] });
  });

  it("reads the first page and draws each profile's customer, devices and incident severity", async () => {
    openAt('');
    await render(<WindowsProfiles />);

    expect(reads()[0]?.variables).toEqual({
      search: null,
      filter: { organizationIds: [], statuses: [] },
      first: PAGE_SIZE,
      after: null,
      last: null,
      before: null,
    });
    expect(container.textContent).toContain('Clipboard 1');
    expect(container.textContent).toContain('Alpha');
    expect(container.textContent).toContain('1/1 verified');
    expect(container.textContent).toContain('Medium');
    expect(container.textContent).toContain('1–20 of 42 results');
  });

  it("sends the URL's search, filters and backward cursor to the server", async () => {
    openAt(
      '&search=USB&profilesCustomers=customer-a1&profilesStatuses=FAILED' +
        '&profileConnectionCursor=opaque&profileConnectionPage=3&profileConnectionDir=before',
    );
    await render(<WindowsProfiles />);

    expect(reads().at(-1)?.variables).toEqual({
      search: 'USB',
      filter: { organizationIds: ['customer-a1'], statuses: ['FAILED'] },
      first: null,
      after: null,
      last: PAGE_SIZE,
      before: 'opaque',
    });
  });

  it('reads the first page for a cursor from before server paging, and trims pasted search text', async () => {
    openAt('&search=%C2%A0USB%EF%BB%BF&profilesCursor=10000&profilesPage=501');
    await render(<WindowsProfiles />);

    expect(reads().at(-1)?.variables).toMatchObject({ search: 'USB', first: PAGE_SIZE, after: null, before: null });
  });

  it('pages forward with the end cursor', async () => {
    openAt('');
    await render(<WindowsProfiles />);

    await click('Go to next page');
    expect(urlParams().get('profileConnectionCursor')).toBe('c-end');
    expect(reads().at(-1)?.variables).toMatchObject({ first: PAGE_SIZE, after: 'c-end' });
  });

  it("asks the server for the page before a shared link's page", async () => {
    openAt('&profileConnectionCursor=c-shared&profileConnectionPage=3');
    await render(<WindowsProfiles />);

    await click('Go to previous page');
    expect(reads().at(-1)?.variables).toMatchObject({ first: null, after: null, last: PAGE_SIZE, before: 'c-start' });
  });

  it('reads the page again when a profile changes anywhere', async () => {
    openAt('');
    await render(<WindowsProfiles />);
    const before = reads().length;

    act(() => markListChanged('mdmProfiles'));
    await settle();

    expect(reads().length).toBe(before + 1);
  });
});
