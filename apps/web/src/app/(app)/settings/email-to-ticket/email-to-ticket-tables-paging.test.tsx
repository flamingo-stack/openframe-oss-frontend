'use no memo';

/**
 * Settings → Email to ticket: the Mailboxes list and a mailbox's Block list read one page per request, the cursor in
 * the URL. Both page forward only (`first` / `after`: the schema has no `last` / `before`). Over the real tables, the
 * real pager and a fake network.
 *
 * What matters:
 * - the row above the table holds the page's range over the server's `filteredCount`
 * - Next writes the next cursor and page to the URL; no request ever carries `last` / `before`, and a shared link's
 *   Prev has no server page to ask for (First is the way back)
 * - the Mailboxes keep their own keys (`search`, `status`, `ticketsSort`), and a search drops the cursor in the same
 *   URL write; the Block list, a section of the details page, writes its keys under `block` (`blockCursor`)
 * - Edit Mailbox's save marks the Block list changed: the page on screen is read again (no connection to edit)
 * - a disconnected mailbox leaves the cached page without taking the list down
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useForm } from 'react-hook-form';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {} }));

/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
// The page's own router. The core library's hooks (the URL params, the pager, the auto-refresh) read and write the
// document's location through the library's navigation shim, so a test puts the URL there (`openAt`) and reads it back.
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
/** The signed-in person's permissions (RBAC): all held unless a test takes some away. */
const access = vi.hoisted(() => ({ missing: new Set<string>() }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: (permission: string) => (access.missing.has(permission) ? 'denied' : 'allowed'),
  usePermissionRequirement: (permission: string) => ({
    met: !access.missing.has(permission),
    reason: `Needs ${permission}`,
  }),
}));
// The auto-refresh (30s by default) waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const load = async (modules: Promise<{ default: unknown }>[]) => (await Promise.all(modules)).map(m => m.default);
  const loaded = await load([
    import('@/__generated__/mailboxesTableQuery.graphql'),
    import('@/__generated__/mailboxRow_mailbox.graphql'),
    import('@/__generated__/blockListTableQuery.graphql'),
    import('@/__generated__/blockListEntryRow_entry.graphql'),
    import('@/__generated__/userSummaryFields_user.graphql'),
    import('@/__generated__/useSaveMailboxUpdateMutation.graphql'),
    import('@/__generated__/useBlockListMutationsAddMutation.graphql'),
    import('@/__generated__/useBlockListMutationsRemoveMutation.graphql'),
    import('@/__generated__/mailboxErrors_userError.graphql'),
  ]);
  const names = [
    'mailboxesTableQuery',
    'mailboxRow_mailbox',
    'blockListTableQuery',
    'blockListEntryRow_entry',
    'userSummaryFields_user',
    'useSaveMailboxUpdateMutation',
    'useBlockListMutationsAddMutation',
    'useBlockListMutationsRemoveMutation',
    'mailboxErrors_userError',
  ];
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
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

import { MailboxBlockList } from './components/block-list/mailbox-block-list';
import { useSaveMailbox } from './components/edit/use-save-mailbox';
import { EMPTY_MAILBOX_SETTINGS, type MailboxSettingsFormData } from './components/form/mailbox-defaults';
import { MailboxesView } from './components/list/mailboxes-view';

const PAGE_SIZE = 20;
const PAGE_INFO = { startCursor: 'c-start', endCursor: 'c-end', hasNextPage: true, hasPreviousPage: false };

const mailbox = (index: number) => ({
  id: `mailbox-${index}`,
  supportAddress: `support-${index}@acme.test`,
  provider: 'MICROSOFT_365',
  receivingState: 'RECEIVING',
  lastEmailAt: '2026-11-20T10:00:00Z',
  lastFinishedTestAt: null,
  setUpAt: '2026-11-19T10:00:00Z',
  stats: { ticketsCreated: index },
});

const entry = (index: number) => ({
  id: `entry-${index}`,
  value: `spam-${index}.test`,
  kind: 'DOMAIN',
  droppedLast30Days: index,
  addedBy: null,
});

/** What the fake server answers, by operation: full pages of 42, more after each. */
const ANSWERS: Record<string, unknown> = {
  mailboxesTableQuery: {
    mailboxes: {
      filteredCount: 42,
      edges: Array.from({ length: PAGE_SIZE }, (_, index) => ({ node: mailbox(index + 1) })),
      pageInfo: PAGE_INFO,
    },
  },
  blockListTableQuery: {
    emailBlockList: {
      filteredCount: 42,
      edges: Array.from({ length: PAGE_SIZE }, (_, index) => ({ node: entry(index + 1) })),
      pageInfo: PAGE_INFO,
    },
  },
  useSaveMailboxUpdateMutation: { updateMailbox: { mailbox: null, userErrors: [] } },
  useBlockListMutationsAddMutation: {
    addEmailBlockListEntry: { entry: { id: 'entry-new', value: 'new-spam.test' }, userErrors: [] },
  },
};

interface SeenRequest {
  name: string;
  variables: Record<string, unknown>;
}

/** The operations the environment was asked for, in order, with their variables. */
let requests: SeenRequest[] = [];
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
  return environment;
}

/** The page's URL, as the browser shows it. */
const openAt = (path: string, search = '') => window.history.replaceState(null, '', `${path}${search}`);
const reads = (name: string) => requests.filter(request => request.name === name);
const pagerRow = () => container.querySelector('[data-table-meta]')?.textContent ?? '';
const urlParams = () => new URLSearchParams(window.location.search);
/**
 * The query of every history entry the page pushed while `run` ran. The library's navigation shim writes the URL with
 * `history.pushState` / `replaceState`; a search change is ONE push that already has no cursor.
 */
async function pushedWhile(run: () => Promise<void>): Promise<URLSearchParams[]> {
  const pushState = vi.spyOn(window.history, 'pushState');
  try {
    await run();
    return pushState.mock.calls.map(([, , url]) => new URL(String(url), window.location.href).searchParams);
  } finally {
    pushState.mockRestore();
  }
}
const click = async (element: Element | null | undefined) => {
  expect(element).toBeTruthy();
  act(() => (element as HTMLElement).click());
  await settle();
};
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label,
  );
/** Types into the search box as a person does, then waits out its debounce into the URL. */
async function typeSearch(value: string) {
  const input = container.querySelector<HTMLInputElement>('input[placeholder="Search for Mailbox"]');
  expect(input).toBeTruthy();
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setValue?.call(input, value);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle(400);
}

/** The page variables no forward-only request may carry. */
const BACKWARD_KEYS = ['last', 'before'];

beforeEach(() => {
  stubLayoutApis();
  answerTableFlag('off');
  requests = [];
  access.missing = new Set();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  answerTableFlag('loading');
});

describe('the Mailboxes list', () => {
  const PATH = '/settings/email-to-ticket';

  it("reads the first page and puts its range over the server's total in the row above the table", async () => {
    openAt(PATH);
    await render(<MailboxesView />);

    expect(container.textContent).toContain('support-1@acme.test');
    expect(reads('mailboxesTableQuery')[0]?.variables).toEqual({
      search: null,
      filter: null,
      sort: null,
      first: PAGE_SIZE,
      after: null,
    });
    expect(pagerRow()).toContain('1–20 of 42 results');
  });

  it('pages forward only: Next writes the cursor and page, and no request asks for a page backward', async () => {
    openAt(PATH);
    await render(<MailboxesView />);

    await click(button('Go to next page'));

    expect(urlParams().get('cursor')).toBe('c-end');
    expect(urlParams().get('page')).toBe('2');
    expect(reads('mailboxesTableQuery').at(-1)?.variables).toMatchObject({ first: PAGE_SIZE, after: 'c-end' });
    expect(pagerRow()).toContain('21–40 of 42 results');
    for (const { variables } of reads('mailboxesTableQuery')) {
      expect(Object.keys(variables)).not.toEqual(expect.arrayContaining(BACKWARD_KEYS));
    }
  });

  it("has no server page before a shared link's page: Prev is off, First goes back", async () => {
    openAt(PATH, '?cursor=c-40&page=3');
    await render(<MailboxesView />);

    expect(reads('mailboxesTableQuery')[0]?.variables).toMatchObject({ first: PAGE_SIZE, after: 'c-40' });
    expect(button('Go to previous page')?.hasAttribute('disabled')).toBe(true);

    await click(button('Go to first page'));

    expect(urlParams().has('cursor')).toBe(false);
    expect(reads('mailboxesTableQuery').at(-1)?.variables).toMatchObject({ first: PAGE_SIZE, after: null });
  });

  it('drops the cursor in the same URL write that carries a new search (one history entry)', async () => {
    openAt(PATH, '?status=RECEIVING&cursor=c-40&page=3');
    await render(<MailboxesView />);

    const pushed = await pushedWhile(() => typeSearch('help'));

    expect(pushed.map(params => params.toString())).toEqual(['status=RECEIVING&search=help']);
    expect(reads('mailboxesTableQuery').at(-1)?.variables).toMatchObject({
      search: 'help',
      filter: { receivingStates: ['RECEIVING'] },
      after: null,
    });
  });

  it('draws the rest of a cached page whose mailbox was disconnected (QA M8)', async () => {
    openAt(PATH);
    const environment = await render(<MailboxesView />);

    act(() => environment.commitUpdate(store => store.delete('mailbox-1')));

    expect(container.textContent).not.toContain('support-1@acme.test');
    expect(container.textContent).toContain('support-2@acme.test');
  });

  it('says no mailbox is connected once the only one was disconnected (QA M8)', async () => {
    const answer = ANSWERS.mailboxesTableQuery;
    ANSWERS.mailboxesTableQuery = {
      mailboxes: { filteredCount: 1, edges: [{ node: mailbox(1) }], pageInfo: { ...PAGE_INFO, hasNextPage: false } },
    };
    try {
      openAt(PATH);
      const environment = await render(<MailboxesView />);
      act(() => environment.commitUpdate(store => store.delete('mailbox-1')));
      expect(container.textContent).toContain('No mailboxes connected yet');
    } finally {
      ANSWERS.mailboxesTableQuery = answer;
    }
  });
});

describe('the Mailboxes list and RBAC (mailboxes belong to Tickets)', () => {
  const PATH = '/settings/email-to-ticket';
  /** Connect mailbox: a link, drawn disabled with `aria-disabled`. */
  const connect = () =>
    [...container.querySelectorAll('a')].find(link => link.textContent?.trim() === 'Connect mailbox') ?? null;

  it('with Tickets Manage: Connect mailbox leads to the new mailbox page', async () => {
    openAt(PATH);
    await render(<MailboxesView />);

    expect(connect()?.getAttribute('aria-disabled')).toBeNull();
  });

  it('with Tickets View only: the list is read, Connect mailbox is disabled', async () => {
    access.missing = new Set(['TICKETS_MANAGE']);
    openAt(PATH);
    await render(<MailboxesView />);

    expect(container.textContent).toContain('support-1@acme.test');
    expect(connect()?.getAttribute('aria-disabled')).toBe('true');
  });

  it('for a person limited to some customers Connect mailbox is disabled: a new mailbox is for every customer', async () => {
    customers.limit = 'limited';
    openAt(PATH);
    await render(<MailboxesView />);
    customers.limit = 'every';

    expect(container.textContent).toContain('support-1@acme.test');
    expect(connect()?.getAttribute('aria-disabled')).toBe('true');
  });

  it.each([
    ['limited to some customers', 'limited', [], ['true', 'true']],
    ['with every customer', 'every', [], [null, null]],
    // The list's own button is as it was before the customer scope: only the page's action follows the role.
    ['with every customer and Tickets View only', 'every', ['TICKETS_MANAGE'], ['true', null]],
  ] as const)(
    'with no mailbox yet, both Connect mailbox buttons for a person %s',
    async (_who, limit, missing, both) => {
      access.missing = new Set(missing);
      const answer = ANSWERS.mailboxesTableQuery;
      ANSWERS.mailboxesTableQuery = {
        mailboxes: { filteredCount: 0, edges: [], pageInfo: { ...PAGE_INFO, hasNextPage: false } },
      };
      customers.limit = limit;
      try {
        openAt(PATH);
        await render(<MailboxesView />);
        expect(container.textContent).toContain('No mailboxes connected yet');
        const links = [...container.querySelectorAll('a')].filter(a => a.textContent?.trim() === 'Connect mailbox');
        expect(links.map(link => link.getAttribute('aria-disabled'))).toEqual(both);
      } finally {
        ANSWERS.mailboxesTableQuery = answer;
        customers.limit = 'every';
      }
    },
  );
});

describe("a mailbox's Block list", () => {
  const PATH = '/settings/email-to-ticket/details';

  /** Edit Mailbox's save, as the edit page runs it: the form's Block list rows against what was stored. */
  function SaveButton({ rows }: { rows: MailboxSettingsFormData['blockList'] }) {
    const form = useForm<MailboxSettingsFormData>({ defaultValues: { ...EMPTY_MAILBOX_SETTINGS, blockList: rows } });
    const { save } = useSaveMailbox({ mailboxId: 'mailbox-1', form, storedEntries: [] });
    return <button onClick={() => save(form.getValues())}>Save Mailbox</button>;
  }

  it('reads its first page and writes its cursor under its own prefix with Next', async () => {
    openAt(PATH, '?id=mailbox-1');
    await render(<MailboxBlockList mailboxId="mailbox-1" />);

    expect(container.textContent).toContain('spam-1.test');
    expect(reads('blockListTableQuery')[0]?.variables).toEqual({
      mailboxId: 'mailbox-1',
      first: PAGE_SIZE,
      after: null,
    });
    expect(pagerRow()).toContain('1–20 of 42 results');

    await click(button('Go to next page'));

    expect(urlParams().get('blockCursor')).toBe('c-end');
    expect(urlParams().get('blockPage')).toBe('2');
    expect(urlParams().has('cursor')).toBe(false);
    expect(urlParams().get('id')).toBe('mailbox-1');
    expect(reads('blockListTableQuery').at(-1)?.variables).toEqual({
      mailboxId: 'mailbox-1',
      first: PAGE_SIZE,
      after: 'c-end',
    });
    expect(pagerRow()).toContain('21–40 of 42 results');
  });

  it('reads blockCursor from the URL, never an unprefixed cursor', async () => {
    openAt(PATH, '?id=mailbox-1&cursor=c-other&page=7&blockCursor=c-40&blockPage=3');
    await render(<MailboxBlockList mailboxId="mailbox-1" />);

    expect(reads('blockListTableQuery')[0]?.variables).toEqual({
      mailboxId: 'mailbox-1',
      first: PAGE_SIZE,
      after: 'c-40',
    });
    expect(pagerRow()).toContain('41–');
  });

  it("reads the page on screen again after Edit Mailbox's save adds a sender", async () => {
    openAt(PATH, '?id=mailbox-1&blockCursor=c-40&blockPage=3');
    await render(
      <>
        <MailboxBlockList mailboxId="mailbox-1" />
        <SaveButton rows={[{ value: 'new-spam.test' }]} />
      </>,
    );
    const before = reads('blockListTableQuery').length;

    await click(button('Save Mailbox'));
    await settle();

    expect(reads('useSaveMailboxUpdateMutation')).toHaveLength(1);
    expect(reads('useBlockListMutationsAddMutation')[0]?.variables).toEqual({
      input: { mailboxId: 'mailbox-1', value: 'new-spam.test' },
    });
    expect(reads('blockListTableQuery')).toHaveLength(before + 1);
    expect(reads('blockListTableQuery').at(-1)?.variables).toEqual({
      mailboxId: 'mailbox-1',
      first: PAGE_SIZE,
      after: 'c-40',
    });
    expect(container.textContent).toContain('spam-1.test');
  });
});
