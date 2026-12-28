/**
 * Link Accounts (17tkuw6e7w1, 17tkuw6hqk3; Figma "IAM" 4.1, 4.4, 4.5) over the real Relay store: the page's own
 * profile, the people the API suggests with why, the search for one it misses, and Join Profiles on a row, which goes
 * back to the person's page once the two are one.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gridColumns, setTableGridFlag } from '@/app/components/shared/table-layout-scope.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const toast = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));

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
// Vitest runs no Relay Babel transform: the tags resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});

import { ContentErrorBoundary } from '@/app/components/shared';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { contact, type FakePerson, JoinServer, profileNode, synced } from './join.fixtures';
import { LinkAccountsView } from './link-accounts-view';

interface FakeCandidate {
  person: FakePerson;
  likelihood: string | null;
  reasons: string[];
}

let server: JoinServer;
let hints: FakeCandidate[];
let found: FakeCandidate[];
let hintsFail: boolean;
/** False: the person's read never answers. */
let answerPerson: boolean;
let requests: { name: string; variables: Record<string, unknown> }[];
let container: HTMLDivElement;
let root: Root;

const DANA = synced('p-dana', 'Dana Reyes', { phones: [{ number: '+1 312 555 0142', type: 'MOBILE' }] });
const SECOND = contact('p-second', 'Dana Reyes', { jobTitle: 'Accountant' });
const SUGGESTIONS_ASKED = { personId: DANA.id, search: null, list: true };

function answer(name: string, variables: Record<string, unknown>) {
  const joined = server.answer(name, variables);
  if (joined) return joined;
  if (name === 'linkAccountsViewQuery') {
    const person = server.people[variables.id as string];
    return { data: { profile: person ? profileNode(person) : null } };
  }
  if (name === 'joinCandidatesTableQuery') {
    if (variables.search === null && hintsFail) return { data: null, errors: [{ message: 'Down' }] };
    const listed = variables.search === null ? hints : found;
    return {
      data: {
        joinCandidates: listed.map(({ person, likelihood, reasons }) => ({
          __typename: 'JoinCandidate',
          likelihood,
          reasons,
          profile: profileNode(person),
        })),
      },
    };
  }
  throw new Error(`No answer for ${name}`);
}

const settle = (ms = 10) =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });

async function open(id = DANA.id) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      if (request.name === 'linkAccountsViewQuery' && !answerPerson) return new Promise<never>(() => undefined);
      return answer(request.name, variables) as never;
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <TableLayoutScope>
          <ContentErrorBoundary message="Couldn't load this person.">
            <LinkAccountsView id={id} />
          </ContentErrorBoundary>
        </TableLayoutScope>
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
  await settle();
}

const text = () => document.body.textContent ?? '';
const byLabel = (label: string) => document.body.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const button = (label: string, scope: ParentNode = document.body) =>
  [...scope.querySelectorAll('button')].find(element => element.textContent?.trim() === label);
async function press(element: HTMLElement | null | undefined) {
  expect(element).toBeTruthy();
  act(() => element?.click());
  await settle();
  await settle();
}
/** Types into the search as a person does: React hears of a value set past its own setter. */
async function search(value: string) {
  const input = container.querySelector<HTMLInputElement>('input[placeholder="Name or email"]');
  expect(input).toBeTruthy();
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // The field's debounce.
  await settle(350);
  await settle();
}
const sent = (name: string) => requests.filter(request => request.name === name).map(({ variables }) => variables);

beforeEach(() => {
  stubLayoutApis();
  setTableGridFlag('on');
  vi.clearAllMocks();
  server = new JoinServer();
  server.add(DANA, SECOND);
  server.suggestedKeepId = DANA.id;
  hints = [{ person: SECOND, likelihood: 'LIKELY', reasons: ['PHONE', 'SURNAME'] }];
  found = [];
  hintsFail = false;
  answerPerson = true;
  requests = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('the suggested profiles (4.1)', () => {
  it('shows the profile itself, and each match with how likely it is and why', async () => {
    await open();

    expect(text()).toContain('Link Accounts for Dana Reyes');
    expect(text()).toContain(
      'Dana Reyes may have a second profile at Northwind Logistics. Pick it, and the two become one user.',
    );
    for (const own of ['This Profile', 'p-dana@northwind.test', '+1 312 555 0142', 'Microsoft 365']) {
      expect(text()).toContain(own);
    }
    expect(text()).toContain('Found at Northwind Logistics');
    expect(gridColumns(container)).toEqual(['profile', 'match', 'why']);
    expect(text()).toContain('Likely');
    expect(text()).toContain('Same phone, same surname');
    // The table and the line under the title read one answer.
    expect(sent('joinCandidatesTableQuery')).toEqual([SUGGESTIONS_ASKED]);
  });

  // The list takes most of the page: left out of the loading form, it would push the page down when the person lands.
  it('draws the whole page while the person is read, and asks for the person alone', async () => {
    answerPerson = false;
    await open();

    // The line under the title keeps its row too.
    expect(container.querySelector('p > span[aria-hidden]')).toBeTruthy();
    expect(text()).toContain('This Profile');
    expect(text()).toContain('Found profiles');
    expect(container.querySelector('[data-grid-root]')).toBeTruthy();
    expect(container.querySelector<HTMLInputElement>('input[placeholder="Name or email"]')?.disabled).toBe(true);
    expect(requests.map(({ name }) => name)).toEqual(['linkAccountsViewQuery']);
  });

  it('offers the same in the card rows', async () => {
    setTableGridFlag('off');
    await open();

    expect(text()).toContain('Same phone, same surname');
    expect(byLabel('Join Profiles: Dana Reyes')).toBeTruthy();
    expect(byLabel('Open Dana Reyes in new tab')).toBeTruthy();
  });

  it('points at the search when there is no match (4.4)', async () => {
    hints = [];
    await open();

    expect(text()).toContain('No suggestions. Search for a profile below.');
    expect(text()).toContain('Someone else at Northwind Logistics?');
    expect(text()).toContain(
      'If Dana Reyes has a second profile at Northwind Logistics, pick it, and the two become one user.',
    );
    expect(text()).not.toContain('may have a second profile');
  });

  it('keeps the page and the search when the matches fail to load', async () => {
    hintsFail = true;
    await open();

    expect(text()).toContain("Couldn't read who else may be this person.");
    expect(text()).toContain('Link Accounts for Dana Reyes');

    hintsFail = false;
    await press(button('Retry'));
    expect(text()).toContain('Same phone, same surname');
  });

  it('says there is no match in both places when a retry finds none', async () => {
    hintsFail = true;
    await open();
    expect(text()).toContain('Dana Reyes may have a second profile at Northwind Logistics.');

    hintsFail = false;
    hints = [];
    requests = [];
    await press(button('Retry'));
    expect(text()).toContain('No suggestions. Search for a profile below.');
    expect(text()).toContain('If Dana Reyes has a second profile at Northwind Logistics, pick it');
    expect(sent('joinCandidatesTableQuery')).toEqual([SUGGESTIONS_ASKED]);
  });
});

describe('Someone else? (4.5)', () => {
  it('searches from two characters, and says who each person found is', async () => {
    hints = [];
    found = [
      {
        person: contact('p-omar', 'Omar Haddad', {
          jobTitle: 'Warehouse Lead',
          phones: [
            { number: '+1 312 555 0199', type: 'MOBILE' },
            { number: '+1 312 555 0100', type: 'WORK' },
          ],
        }),
        likelihood: null,
        reasons: [],
      },
    ];
    await open();

    await search('o');
    expect(text()).toContain('Type two characters or more.');
    expect(sent('joinCandidatesTableQuery')).toHaveLength(1);

    await search(' om ');
    expect(sent('joinCandidatesTableQuery').at(-1)).toEqual({ ...SUGGESTIONS_ASKED, search: 'om' });
    expect(gridColumns(container)).toEqual(['profile', 'email', 'phone', 'jobTitle']);
    for (const shown of ['Omar Haddad', 'p-omar@northwind.test', '+1 312 555 0199', 'Warehouse Lead']) {
      expect(text()).toContain(shown);
    }
    expect(text()).not.toContain('+1 312 555 0100');
    expect(byLabel('Join Profiles: Omar Haddad')).toBeTruthy();
  });

  it('dashes what the API does not know of a person', async () => {
    hints = [];
    found = [{ person: contact('p-omar', 'Omar Haddad', { email: null }), likelihood: null, reasons: [] }];
    await open();
    await search('omar');

    expect(text().match(/—/g)).toHaveLength(3);
  });

  it('says so when no one matches', async () => {
    await open();
    await search('zz');
    expect(text()).toContain('No one at Northwind Logistics matches.');
  });
});

describe('Join Profiles on a row (4.2)', () => {
  it('opens the join of the two, and goes back to the person once they are one', async () => {
    await open();
    await press(byLabel('Join Profiles: Dana Reyes'));

    expect(sent('joinProfilesModalQuery')).toEqual([{ firstId: DANA.id, secondId: SECOND.id }]);
    expect(text()).toContain('The two Dana Reyes profiles become one at Northwind Logistics.');

    const dialog = document.body.querySelector('[role="dialog"]');
    await press(button('Join Profiles', dialog ?? document.body));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Profiles joined' }));
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(router.replace).toHaveBeenCalledWith('/users/details?id=p-dana');
  });

  it('acts on the kept profile when the link holds the id of one joined into it', async () => {
    server.people['p-old'] = DANA;
    await open('p-old');

    expect(sent('joinCandidatesTableQuery')).toEqual([SUGGESTIONS_ASKED]);
  });
});

describe('a profile that is joined with no one', () => {
  it('says so for one marked Not a person, and for one that is gone', async () => {
    server.add({ ...DANA, notAPerson: true });
    await open();
    expect(text()).toContain('This profile is marked Not a person');

    act(() => root.render(null));
    await open('p-nobody');
    expect(text()).toContain('This person no longer exists');
    expect(sent('joinCandidatesTableQuery')).toEqual([]);
  });
});
