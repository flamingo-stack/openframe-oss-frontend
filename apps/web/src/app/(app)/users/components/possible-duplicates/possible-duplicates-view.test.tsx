/* oxlint-disable no-unsafe-optional-chaining -- `(value?.field as Type).other` throws when `value` is missing, and in
 * a test that is the failure it should be. */
/**
 * Possible duplicates (17tkuw6hqk3; Figma "IAM 20261225" 2.1, 2.2, 2.7, 2.8), over the real screens and a fake network:
 * - the banner on a customer's Users tab: how many pairs, and Review to their page; nothing at all with no pair
 * - the page: a row per pair with both profiles and what matches, an empty state, and a failed read that offers Retry
 * - Not the Same Person asks first, then the pair leaves; also when someone else decided it first
 * - Join Profiles opens the join of the pair and goes on to the joined person's page
 * - without Manage on Cloud tenants (RBAC) both actions are drawn disabled with the reason, and nothing opens
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gridColumns, setTableGridFlag } from '@/app/components/shared/table-layout-scope.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const { toast, router, denied, customer } = vi.hoisted(() => ({
  toast: vi.fn(),
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  /** The permissions the role lacks (RBAC): none unless a test takes one away. */
  denied: new Set<string>(),
  customer: { name: 'Northwind Logistics' as string | null },
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('@/app/(app)/customers/hooks/use-customer-details', () => ({
  useCustomerDetails: () => ({
    organization: customer.name ? { name: customer.name } : null,
    isLoading: false,
    isOffline: false,
  }),
}));
// The auto-refresh waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// Vitest runs no Relay Babel transform: the tags resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});

import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { contact, type FakePerson, JoinServer, profileNode, synced } from '../link-accounts/join.fixtures';
import { PossibleDuplicatesBanner } from './possible-duplicates-banner';
import { PossibleDuplicatesView } from './possible-duplicates-view';

interface FakePair {
  id: string;
  reasons: string[];
  synced: FakePerson;
  handMade: FakePerson;
}

const DANA: FakePair = {
  id: 'dup-1',
  reasons: ['ADDRESS_MATCH'],
  synced: synced('p-1', 'Dana Reyes'),
  handMade: contact('p-2', 'D. Reyes'),
};
const OMAR: FakePair = {
  id: 'dup-2',
  reasons: ['PHONE_MATCH', 'NAME_MATCH'],
  synced: synced('p-3', 'Omar Haddad'),
  handMade: contact('p-4', 'Omar Haddad', { email: null }),
};

let server: JoinServer;
let pairs: FakePair[];
/** The next answers of the list that fail. */
let failures: number;
let dismissRefusal: string | null;
/** The access changes of the synced profile; null: they cannot be read. */
let accessChanges: Record<string, unknown>[] | null;
let requests: { name: string; variables: Record<string, unknown> }[];
let container: HTMLDivElement;
let root: Root;

const decide = (left: (pair: FakePair) => boolean) => {
  pairs = pairs.filter(left);
};

function answer(name: string, variables: Record<string, unknown>) {
  if (name === 'possibleDuplicatesTableQuery' || name === 'possibleDuplicatesBannerQuery') {
    if (failures > 0) {
      failures -= 1;
      return { data: null, errors: [{ message: 'Down' }] };
    }
    return {
      data: {
        possibleDuplicates: {
          totalCount: pairs.length,
          edges: pairs.map(pair => ({
            node: {
              __typename: 'PossibleDuplicate',
              id: pair.id,
              reasons: pair.reasons,
              createdAt: '2026-12-20T10:00:00Z',
              syncedProfile: profileNode(pair.synced),
              handMadeProfile: profileNode(pair.handMade),
            },
          })),
          pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
        },
      },
    };
  }
  if (name === 'useDismissDuplicateMutation') {
    const { id } = variables.input as { id: string };
    decide(pair => pair.id !== id);
    return {
      data: {
        dismissPossibleDuplicate: dismissRefusal
          ? { dismissedId: null, userErrors: [{ code: dismissRefusal, message: 'Not found', field: null }] }
          : { dismissedId: id, userErrors: [] },
      },
    };
  }
  if (name === 'readDuplicateDecisionQuery') {
    if (!accessChanges) return { data: null, errors: [{ message: 'Down' }] };
    return { data: { accessChanges: { edges: accessChanges.map(node => ({ node })) } } };
  }
  const joined = server.answer(name, variables);
  if (!joined) throw new Error(`No answer for ${name}`);
  if (name === 'useJoinProfilesMutation') {
    const { foldId } = variables.input as { foldId: string };
    decide(pair => pair.synced.id !== foldId && pair.handMade.id !== foldId);
  }
  return joined;
}

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });

async function render(element: ReactElement) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      return answer(request.name, variables) as never;
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <TableLayoutScope>{element}</TableLayoutScope>
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
  await settle();
}

const text = () => container.textContent ?? '';
const dialog = () => document.body.querySelector('[role="dialog"], [role="alertdialog"]');
const byLabel = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const button = (label: string, scope: ParentNode | null = container) =>
  [...(scope?.querySelectorAll('button') ?? [])].find(element => element.textContent?.trim() === label);
async function press(element: HTMLElement | null | undefined) {
  expect(element).toBeTruthy();
  act(() => element?.click());
  await settle();
  await settle();
}
const sent = (name: string) => requests.filter(request => request.name === name).map(({ variables }) => variables);

const NOT_DANA = 'Not the Same Person: Dana Reyes and D. Reyes';
const JOIN_DANA = 'Join Profiles: Dana Reyes and D. Reyes';

beforeEach(() => {
  stubLayoutApis();
  setTableGridFlag('on');
  vi.clearAllMocks();
  denied.clear();
  customer.name = 'Northwind Logistics';
  server = new JoinServer();
  for (const pair of [DANA, OMAR]) server.add(pair.synced, pair.handMade);
  server.suggestedKeepId = DANA.synced.id;
  pairs = [DANA, OMAR];
  failures = 0;
  dismissRefusal = null;
  accessChanges = [];
  requests = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("the banner on a customer's Users tab (2.1)", () => {
  it('counts the pairs, names the directory they are from, and opens their page', async () => {
    await render(<PossibleDuplicatesBanner organizationId="org-1" />);

    expect(text()).toContain('2 possible duplicates at Northwind Logistics');
    expect(text()).toContain('A profile from Microsoft 365 and one added by hand look like the same person.');
    const review = [...container.querySelectorAll('a')].find(link => link.textContent?.trim() === 'Review');
    expect(review?.getAttribute('href')).toBe('/customers/duplicates?id=org-1');
  });

  it('draws nothing for a customer with no pair', async () => {
    pairs = [];
    await render(<PossibleDuplicatesBanner organizationId="org-1" />);

    expect(sent('possibleDuplicatesBannerQuery')).toHaveLength(1);
    expect(text()).toBe('');
  });

  it('counts before the name of the customer is read', async () => {
    customer.name = null;
    pairs = [DANA];
    await render(<PossibleDuplicatesBanner organizationId="org-1" />);

    expect(text()).toContain('1 possible duplicate');
    expect(text()).not.toContain('1 possible duplicate at');
  });
});

describe('the page (2.2)', () => {
  const page = <PossibleDuplicatesView organizationId="org-1" />;

  it('lists both profiles of each pair with a link to each, their addresses and what matches', async () => {
    await render(page);

    expect(sent('possibleDuplicatesTableQuery')).toEqual([{ organizationId: 'org-1', first: 20, after: null }]);
    expect(text()).toContain('Profiles at Northwind Logistics that may be one person.');
    expect(gridColumns(container)).toEqual(['synced', 'syncedEmail', 'handMade', 'handMadeEmail', 'matches', 'found']);
    for (const shown of ['Dana Reyes', 'p-1@northwind.test', 'D. Reyes', 'p-2@northwind.test', 'Address']) {
      expect(text()).toContain(shown);
    }
    expect(text()).toContain('Name and phone');
    expect(container.querySelector('a[href="/users/details?id=p-1"]')).toBeTruthy();
    expect(container.querySelector('a[href="/users/details?id=p-2"]')).toBeTruthy();
  });

  it('offers the same in the card rows', async () => {
    setTableGridFlag('off');
    await render(page);

    expect(text()).toContain('p-2@northwind.test');
    expect(byLabel(NOT_DANA)).toBeTruthy();
    expect(byLabel(JOIN_DANA)).toBeTruthy();
  });

  it('says when a pair would show here once there is none', async () => {
    pairs = [];
    await render(page);

    expect(text()).toContain('No possible duplicates');
    expect(text()).toContain('A pair shows here when a profile from a directory and one added by hand share an email');
  });

  it('offers Retry when the pairs fail to load', async () => {
    failures = 1;
    await render(page);
    expect(text()).toContain("Couldn't load possible duplicates.");

    await press(
      [...container.querySelectorAll('button')].find(element => /retry|try again/i.test(element.textContent ?? '')),
    );
    expect(text()).toContain('Dana Reyes');
  });

  it('asks before Not the Same Person, and Cancel sends nothing', async () => {
    await render(page);
    await press(byLabel(NOT_DANA));

    expect(dialog()?.textContent).toContain('Keep as Two Profiles?');
    expect(dialog()?.textContent).toContain(
      'Dana Reyes from Microsoft 365 and D. Reyes added by hand stay two separate profiles. ' +
        "OpenFrame won't suggest this pair again.",
    );
    await press(button('Cancel', dialog()));
    expect(dialog()).toBeNull();
    expect(sent('useDismissDuplicateMutation')).toEqual([]);
  });

  it('takes the pair off once it is confirmed', async () => {
    await render(page);
    await press(byLabel(NOT_DANA));
    await press(button('Keep as Two Profiles', dialog()));

    expect(sent('useDismissDuplicateMutation')).toEqual([{ input: { id: 'dup-1' } }]);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Kept as two profiles', variant: 'success' }));
    expect(dialog()).toBeNull();
    expect(text()).not.toContain('Dana Reyes');
    expect(text()).toContain('Omar Haddad');
  });

  it('takes off a pair someone else decided first, and says who that was', async () => {
    dismissRefusal = 'DUPLICATE_NOT_FOUND';
    accessChanges = [
      {
        __typename: 'AccessChange',
        id: 'change-1',
        at: new Date(Date.now() - 61_000).toISOString(),
        action: 'POSSIBLE_DUPLICATE_DISMISSED',
        actor: { __typename: 'User', id: 'u-1', firstName: 'Kai', lastName: 'Novak', email: 'kai@msp.test' },
        details: [{ key: 'otherProfileId', value: 'p-2' }],
      },
    ];
    await render(page);
    await press(byLabel(NOT_DANA));
    await press(button('Keep as Two Profiles', dialog()));

    expect(sent('readDuplicateDecisionQuery')).toEqual([{ personId: 'p-1', first: 20 }]);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith({
      title: 'Already decided',
      description: 'Kai Novak decided 1m ago that these are two different people.',
      variant: 'info',
    });
    expect(text()).not.toContain('Dana Reyes');
  });

  it.each([
    ['the pair was joined instead', () => (accessChanges = [])],
    ['it cannot be read who decided', () => (accessChanges = null)],
  ])('says only that it is decided when %s', async (_, given) => {
    dismissRefusal = 'DUPLICATE_NOT_FOUND';
    given();
    await render(page);
    await press(byLabel(NOT_DANA));
    await press(button('Keep as Two Profiles', dialog()));

    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith({
      title: 'Already decided',
      description: 'Someone already decided this.',
      variant: 'info',
    });
  });

  it("joins the pair, and goes on to the joined person's page", async () => {
    await render(page);
    await press(byLabel(JOIN_DANA));

    expect(sent('joinProfilesModalQuery')).toEqual([{ firstId: 'p-1', secondId: 'p-2' }]);
    await press(button('Join Profiles', dialog()));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Profiles joined' }));
    expect(router.push).toHaveBeenCalledWith('/users/details?id=p-1');
    expect(text()).not.toContain('D. Reyes');
  });

  it('draws both actions disabled with the reason without Manage on Cloud tenants', async () => {
    denied.add('CLOUD_TENANTS_MANAGE');
    await render(page);

    for (const label of [NOT_DANA, JOIN_DANA]) {
      expect(byLabel(label)?.disabled).toBe(true);
      await press(byLabel(label));
      expect(dialog()).toBeNull();
    }
    act(() => (byLabel(JOIN_DANA)?.closest('[tabindex="0"]') as HTMLElement).focus());
    expect(document.body.textContent).toContain('Needs CLOUD_TENANTS_MANAGE');
  });
});
