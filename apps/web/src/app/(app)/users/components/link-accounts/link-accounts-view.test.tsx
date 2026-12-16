/**
 * The Link accounts wizard (17tkuw6e7w1) over the real Relay store and a server that answers as the contract says
 * (CONTRACT.md 0.12 §1): the candidates with their reasons, the review with the suggested profile picked, a block that
 * turns Join off, a refusal that reads the preview again, and the join that lands.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
const markListChanged = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useRouter: () => router,
  usePathname: () => '/users/link',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('@/lib/list-refresh', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  markListChanged,
}));
// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const loaded = await Promise.all([
    import('@/__generated__/linkAccountsViewQuery.graphql'),
    import('@/__generated__/joinCandidatesStepQuery.graphql'),
    import('@/__generated__/joinCandidatesStep_candidate.graphql'),
    import('@/__generated__/joinReviewStepQuery.graphql'),
    import('@/__generated__/joinProfileCard_profile.graphql'),
    import('@/__generated__/useJoinProfilesMutation.graphql'),
  ]);
  const names = [
    'linkAccountsViewQuery',
    'joinCandidatesStepQuery',
    'joinCandidatesStep_candidate',
    'joinReviewStepQuery',
    'joinProfileCard_profile',
    'useJoinProfilesMutation',
  ];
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

import { ContentErrorBoundary } from '@/app/components/shared';
import { LinkAccountsView } from './link-accounts-view';

// jsdom has no `ResizeObserver` (the empty state measures itself), and nothing here depends on the measurement.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

interface Person {
  id: string;
  displayName: string;
  firstName: string;
  jobTitle: string | null;
  email: string | null;
  createdBy: string;
  notAPerson: boolean;
  editableFields: string[];
  accounts: { id: string; system: string }[];
}

const ALL_FIELDS = ['DISPLAY_NAME', 'JOB_TITLE', 'EMAIL', 'PHONES', 'ALIASES', 'NOTES'];

/** Ana, synced from Microsoft 365 with the account she signs in with, and Anastasia, the contact added by hand. */
const ana = (): Person => ({
  id: 'p-ana',
  displayName: 'Ana Brooks',
  firstName: 'Ana',
  jobTitle: 'HR Business Partner',
  email: 'ana@brooks.test',
  createdBy: 'HAND',
  notAPerson: false,
  editableFields: ALL_FIELDS,
  accounts: [],
});
const anastasia = (): Person => ({
  id: 'p-anastasia',
  displayName: 'Anastasia Brooks',
  firstName: 'Anastasia',
  jobTitle: 'HR consultant',
  email: 'a.brooks@brooks.test',
  createdBy: 'HAND',
  notAPerson: false,
  editableFields: ALL_FIELDS,
  accounts: [],
});

let people: Record<string, Person>;
let suggestedKeepId: string;
let blockedBy: string | null;
let refusals: { code: string; message: string }[][];
let requests: { name: string; variables: Record<string, unknown> }[];
let container: HTMLDivElement;
let root: Root;

const node = (person: Person) => ({
  __typename: 'Profile',
  id: person.id,
  displayName: person.displayName,
  jobTitle: person.jobTitle,
  email: person.email,
  createdBy: person.createdBy,
  editableFields: person.editableFields,
  linkedAccounts: person.accounts.map(account => ({
    __typename: 'LinkedAccount',
    id: account.id,
    system: account.system,
    state: 'ACTIVE',
    connection: { __typename: 'DirectoryConnection', id: `c-${account.id}`, name: 'Brooks Microsoft 365' },
  })),
  phones: [],
  customers: [{ __typename: 'ProfileCustomer', organizationId: 'org-1', name: 'Brooks & Co' }],
});

function answer(name: string, variables: Record<string, unknown>): unknown {
  switch (name) {
    case 'linkAccountsViewQuery': {
      const person = people[variables.id as string];
      return {
        profile: person
          ? {
              __typename: 'Profile',
              id: person.id,
              displayName: person.displayName,
              firstName: person.firstName,
              notAPerson: person.notAPerson,
            }
          : null,
      };
    }
    case 'joinCandidatesStepQuery':
      return {
        joinCandidates: [
          {
            __typename: 'JoinCandidate',
            likelihood: 'LIKELY',
            reasons: ['SURNAME', 'FIRST_NAME_SHORT_FORM'],
            profile: node(people['p-anastasia'] as Person),
          },
        ],
      };
    case 'joinReviewStepQuery': {
      const keep = people[variables.keepId as string] as Person;
      const fold = people[variables.foldId as string] as Person;
      return {
        joinPreview: {
          keep: node(keep),
          fold: node(fold),
          suggestedKeepId,
          blockedBy,
          moves: { directoryAccounts: fold.accounts.length, phones: 0, aliases: 1 },
        },
      };
    }
    case 'useJoinProfilesMutation': {
      const input = variables.input as { keepId: string };
      const userErrors = refusals.shift() ?? [];
      const kept = people[input.keepId] as Person;
      return {
        joinProfiles: {
          profile: userErrors.length ? null : { __typename: 'Profile', id: kept.id, displayName: kept.displayName },
          foldedId: userErrors.length ? null : 'folded',
          userErrors: userErrors.map(error => ({ __typename: 'UserError', ...error })),
        },
      };
    }
    default:
      throw new Error(`No answer for ${name}`);
  }
}

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
async function open(id = 'p-ana', withId: string | null = null) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      return { data: answer(request.name, variables) } as never;
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <ContentErrorBoundary message="Couldn't load this person.">
          <LinkAccountsView id={id} withId={withId} />
        </ContentErrorBoundary>
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
  await settle();
}

const text = () => container.textContent ?? '';
const byLabel = (label: string) => container.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === label);
async function press(element: HTMLElement | null | undefined) {
  expect(element).toBeTruthy();
  act(() => element?.click());
  await settle();
  await settle();
}
const sent = (name: string) => requests.filter(request => request.name === name).map(({ variables }) => variables);

beforeEach(() => {
  people = { 'p-ana': ana(), 'p-anastasia': anastasia() };
  suggestedKeepId = 'p-ana';
  blockedBy = null;
  refusals = [];
  requests = [];
  toast.mockClear();
  router.push.mockClear();
  router.replace.mockClear();
  markListChanged.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('who else may be this person (F44)', () => {
  it('lists each candidate with its likelihood and reasons, and picking one opens the review', async () => {
    await open();
    expect(text()).toContain('Link Accounts for Ana');
    expect(text()).toContain('Likely the same person');
    expect(text()).toContain('Same surname · Same first name or a short form of it');

    await press(byLabel('This Is Ana: Anastasia Brooks'));

    expect(sent('joinReviewStepQuery')).toEqual([{ keepId: 'p-ana', foldId: 'p-anastasia' }]);
    expect(button('Join as One User')).toBeTruthy();
  });
});

describe('the review (F46, F47)', () => {
  it('opens on the pair a Possible duplicates row gives, with the suggested profile picked', async () => {
    suggestedKeepId = 'p-anastasia';
    await open('p-ana', 'p-anastasia');

    expect(sent('joinCandidatesStepQuery')).toEqual([]);
    // The suggestion is the other profile: the preview is read again with it as the one that stays.
    expect(sent('joinReviewStepQuery')).toEqual([
      { keepId: 'p-ana', foldId: 'p-anastasia' },
      { keepId: 'p-anastasia', foldId: 'p-ana' },
    ]);
    expect(byLabel('Anastasia Brooks stays')?.getAttribute('aria-checked')).toBe('true');
    expect(byLabel('Ana Brooks stays')?.getAttribute('aria-checked')).toBe('false');
    expect(text()).toContain('What moves onto Anastasia Brooks');
  });

  it('lets the technician pick the profile that stays', async () => {
    suggestedKeepId = 'p-anastasia';
    await open('p-ana', 'p-anastasia');

    await press(byLabel('Ana Brooks stays'));

    expect(byLabel('Ana Brooks stays')?.getAttribute('aria-checked')).toBe('true');
    expect(text()).toContain('What moves onto Ana Brooks');
  });

  it('picks the profile that stays by a click anywhere on its card, and a name by its text', async () => {
    suggestedKeepId = 'p-anastasia';
    await open('p-ana', 'p-anastasia');

    const card = byLabel('Ana Brooks stays')?.closest('label');
    const cardName = [...(card?.querySelectorAll('span') ?? [])].find(span => span.textContent === 'Ana Brooks');
    await press(cardName);
    expect(byLabel('Ana Brooks stays')?.getAttribute('aria-checked')).toBe('true');

    const nameText = [...container.querySelectorAll('label span')].find(
      span => span.textContent === 'Anastasia Brooks',
    );
    await press(nameText as HTMLElement | undefined);
    expect(byLabel('Name: Anastasia Brooks')?.getAttribute('aria-checked')).toBe('true');
  });

  it('offers the name and the title when neither has a live directory account, and joins on the pick', async () => {
    await open('p-ana', 'p-anastasia');

    await press(byLabel('Name: Anastasia Brooks'));
    await press(button('Join as One User'));

    expect(sent('useJoinProfilesMutation')).toEqual([
      {
        input: {
          keepId: 'p-ana',
          foldId: 'p-anastasia',
          displayNameFrom: 'OTHER_PROFILE',
          jobTitleFrom: 'KEPT_PROFILE',
        },
      },
    ]);
  });

  it("shows the directory's name as fixed when one profile has a live directory account", async () => {
    people['p-anastasia'] = {
      ...anastasia(),
      createdBy: 'SYNC',
      editableFields: ['PHONES', 'ALIASES', 'NOTES'],
      accounts: [{ id: 'la-1', system: 'MICROSOFT_365' }],
    };
    await open('p-ana', 'p-anastasia');

    expect(byLabel('Name: Anastasia Brooks')).toBeNull();
    expect(text()).toContain('From the directory: the sync keeps it.');
  });

  it('turns Join off and says why when the preview is blocked', async () => {
    blockedBy = 'SAME_DIRECTORY';
    await open('p-ana', 'p-anastasia');

    expect(button('Join as One User')?.disabled).toBe(true);
    expect(text()).toContain(
      'Join is off: Each has an account in the same directory. Unlink one of the two accounts, then join.',
    );
  });

  it("shows the backend's refusal under Join, and reads the preview again when it is out of date", async () => {
    refusals = [[{ code: 'JOIN_CHANGED_MEANWHILE', message: 'One of them changed during the join. Try again.' }]];
    await open('p-ana', 'p-anastasia');

    await press(button('Join as One User'));

    expect(text()).toContain('One of them changed during the join. Try again.');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not join the profiles' }));
    expect(sent('joinReviewStepQuery')).toHaveLength(2);
    expect(markListChanged).not.toHaveBeenCalled();
    expect(button('Join as One User')?.disabled).toBe(false);
  });
});

describe('the join landed (F125)', () => {
  it('says who are one profile now and what moved, and refreshes the Users list', async () => {
    await open('p-ana', 'p-anastasia');

    await press(button('Join as One User'));

    expect(text()).toContain('Anastasia Brooks and Ana Brooks are one profile now');
    expect(text()).toContain('What moved');
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Profiles joined' }));

    await press(button('Back to Ana Brooks’s Page'));
    expect(router.push).toHaveBeenCalledWith('/users/details?id=p-ana');
  });

  it('goes on from the profile that stayed when the page person folded', async () => {
    suggestedKeepId = 'p-anastasia';
    await open('p-ana', 'p-anastasia');

    await press(button('Join as One User'));
    await press(button('Link Another'));

    expect(router.replace).toHaveBeenCalledWith('/users/link?id=p-anastasia');
  });
});

it('joins no profile marked Not a person', async () => {
  people['p-ana'] = { ...ana(), notAPerson: true };
  await open();

  expect(text()).toContain('This profile is marked Not a person');
  expect(sent('joinCandidatesStepQuery')).toEqual([]);
});
