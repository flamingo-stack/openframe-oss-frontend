/**
 * Possible duplicates on a customer's Users tab, over the real block and a fake network:
 * - the count of pairs shows when there is one, nothing at all when there is none
 * - Review Them opens the pairs: both profiles, the keys that agree, Not the Same Person, and Join, a link to the
 *   Link accounts wizard at the review of the pair
 * - Not the Same Person takes the pair off for good, and the count down with it
 * - a pair someone else decided first leaves too, read as already decided
 * - without Manage on Cloud tenants (RBAC) both actions are drawn disabled with the reason, and nothing is sent
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
/** The permissions the role lacks (RBAC): none unless a test takes one away. */
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const names = [
    'possibleDuplicatesQuery',
    'possibleDuplicates_list',
    'possibleDuplicatesListPaginationQuery',
    'possibleDuplicatePair_pair',
    'possibleDuplicatePair_profile',
    'useDismissDuplicateMutation',
  ];
  const loaded = await Promise.all([
    import('@/__generated__/possibleDuplicatesQuery.graphql'),
    import('@/__generated__/possibleDuplicates_list.graphql'),
    import('@/__generated__/possibleDuplicatesListPaginationQuery.graphql'),
    import('@/__generated__/possibleDuplicatePair_pair.graphql'),
    import('@/__generated__/possibleDuplicatePair_profile.graphql'),
    import('@/__generated__/useDismissDuplicateMutation.graphql'),
  ]);
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index]?.default]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

import { PossibleDuplicates } from './possible-duplicates';

function profile(id: string, displayName: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    displayName,
    jobTitle: null,
    email: `${id}@example.com`,
    createdBy: 'HAND',
    createdAt: '2026-12-01T10:00:00Z',
    linkedAccounts: [],
    ...overrides,
  };
}

const SYNCED = {
  createdBy: 'SYNC',
  linkedAccounts: [{ id: 'link-1', system: 'MICROSOFT_365', state: 'ACTIVE' }],
};

function pair(id: string, reasons: string[], synced: string, handMade: string) {
  return {
    cursor: `c-${id}`,
    node: {
      __typename: 'PossibleDuplicate',
      id,
      reasons,
      syncedProfile: profile(`${id}-s`, synced, SYNCED),
      handMadeProfile: profile(`${id}-h`, handMade),
    },
  };
}

function page(edges: ReturnType<typeof pair>[]) {
  return {
    possibleDuplicates: {
      totalCount: edges.length,
      edges,
      pageInfo: { endCursor: edges.at(-1)?.cursor ?? null, hasNextPage: false },
    },
  };
}

const TWO_PAIRS = page([
  pair('dup-1', ['NAME_MATCH', 'PHONE_MATCH'], 'Misha Nosan', 'Misha Nosan'),
  pair('dup-2', ['ADDRESS_MATCH'], 'Dana Reyes', 'D. Reyes'),
]);

interface SeenRequest {
  name: string;
  variables: Record<string, unknown>;
}

let requests: SeenRequest[] = [];
let listAnswer: unknown = TWO_PAIRS;
let dismissAnswer: unknown = null;
let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

async function render() {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      if (request.name === 'possibleDuplicatesQuery') return { data: listAnswer as never };
      if (request.name === 'useDismissDuplicateMutation') return { data: dismissAnswer as never };
      return { data: {} as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <PossibleDuplicates organizationId="org-1" />
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
}

const button = (label: string) =>
  [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === label);
const click = async (element: Element | undefined) => {
  expect(element).toBeTruthy();
  act(() => (element as HTMLElement).click());
  await settle();
};
const notTheSame = () =>
  [...container.querySelectorAll('button')].filter(element => element.textContent?.trim() === 'Not the Same Person');

beforeEach(() => {
  stubLayoutApis();
  requests = [];
  listAnswer = TWO_PAIRS;
  dismissAnswer = null;
  toast.mockReset();
  denied.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('PossibleDuplicates', () => {
  it("reads the customer's pairs and shows their count, the pairs closed", async () => {
    await render();

    expect(requests[0]).toEqual({ name: 'possibleDuplicatesQuery', variables: { organizationId: 'org-1', first: 5 } });
    expect(container.textContent).toContain('Possibly the same person');
    expect(container.textContent).toContain('2 pairs of a profile from the directory and one made by hand');
    expect(button('Review Them')?.getAttribute('aria-expanded')).toBe('false');
    expect(notTheSame()).toHaveLength(0);
  });

  it('draws nothing when the customer has no pair', async () => {
    listAnswer = page([]);
    await render();

    expect(container.textContent).toBe('');
  });

  it('opens the pairs: both profiles, the keys that agree, Not the Same Person and Join', async () => {
    await render();
    await click(button('Review Them'));

    expect(button('Hide')?.getAttribute('aria-expanded')).toBe('true');
    expect(notTheSame()).toHaveLength(2);
    const joins = [...container.querySelectorAll('a')].filter(element => element.textContent?.trim() === 'Join');
    expect(joins.map(element => element.getAttribute('href'))).toEqual([
      '/users/link?id=dup-1-s&with=dup-1-h',
      '/users/link?id=dup-2-s&with=dup-2-h',
    ]);
    const text = container.textContent ?? '';
    expect(text).toContain('Likely the same person');
    expect(text).toContain('Same name · Same phone');
    expect(text).toContain('Same email address');
    expect(text).toContain('Dana Reyes');
    expect(text).toContain('D. Reyes');
    expect(text).toContain('Synced from Microsoft 365');
    expect(text).toContain('Added by hand · Contact');
    expect(container.querySelector('a[href="/users/details?id=dup-2-h"]')).toBeTruthy();
  });

  it('takes a pair off for good on Not the Same Person, and the count down with it', async () => {
    dismissAnswer = { dismissPossibleDuplicate: { dismissedId: 'dup-1', userErrors: [] } };
    await render();
    await click(button('Review Them'));

    await click(notTheSame()[0]);

    expect(requests.at(-1)).toEqual({
      name: 'useDismissDuplicateMutation',
      variables: { input: { id: 'dup-1' } },
    });
    expect(notTheSame()).toHaveLength(1);
    expect(container.textContent).toContain('1 pair of a profile from the directory and one made by hand');
    expect(container.textContent).not.toContain('Misha Nosan');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Kept apart', variant: 'success' }));
  });

  it('reads a pair someone else decided as already decided, and takes it off too', async () => {
    dismissAnswer = {
      dismissPossibleDuplicate: {
        dismissedId: null,
        userErrors: [{ code: 'DUPLICATE_NOT_FOUND', message: 'Not found', field: null }],
      },
    };
    await render();
    await click(button('Review Them'));

    await click(notTheSame()[1]);

    expect(notTheSame()).toHaveLength(1);
    expect(container.textContent).not.toContain('Dana Reyes');
    expect(toast).toHaveBeenCalledWith({
      title: 'Already decided',
      description: 'Someone already decided this.',
      variant: 'info',
    });
  });

  it('draws Not the Same Person and Join disabled with the reason without Manage on Cloud tenants', async () => {
    denied.add('CLOUD_TENANTS_MANAGE');
    await render();
    await click(button('Review Them'));

    const [first] = notTheSame();
    expect(first?.disabled).toBe(true);
    act(() => first?.click());
    await settle();
    expect(requests.map(request => request.name)).not.toContain('useDismissDuplicateMutation');
    const join = [...container.querySelectorAll('a')].find(element => element.textContent?.trim() === 'Join');
    expect(join?.getAttribute('aria-disabled')).toBe('true');
    act(() => (first?.closest('span[tabindex="0"]') as HTMLElement).focus());
    expect(document.body.textContent).toContain('Needs CLOUD_TENANTS_MANAGE');
  });

  it('is gone once the last pair is decided', async () => {
    listAnswer = page([pair('dup-1', ['ADDRESS_MATCH'], 'Misha Nosan', 'Misha Nosan')]);
    dismissAnswer = { dismissPossibleDuplicate: { dismissedId: 'dup-1', userErrors: [] } };
    await render();
    await click(button('Review Them'));

    await click(notTheSame()[0]);

    expect(container.textContent).toBe('');
  });
});
