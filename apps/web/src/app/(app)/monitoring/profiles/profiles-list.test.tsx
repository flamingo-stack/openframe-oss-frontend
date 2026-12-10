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
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { markListChanged } from '@/lib/list-refresh';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The auto-refresh waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const names = ['profilesTableQuery', 'profileRow_profile', 'useProfileCustomersQuery'];
  const loaded = await Promise.all([
    import('@/__generated__/profilesTableQuery.graphql'),
    import('@/__generated__/profileRow_profile.graphql'),
    import('@/__generated__/useProfileCustomersQuery.graphql'),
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
      return { data: ANSWERS[request.name] as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
}

const openAt = (search: string) => window.history.replaceState(null, '', `/monitoring?tab=profiles${search}`);
const reads = () => requests.filter(request => request.name === 'profilesTableQuery');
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

beforeEach(() => {
  stubLayoutApis();
  answerTableFlag('off');
  requests = [];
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
