'use no memo';

/**
 * Edit Mailbox over a Block list longer than one page (QA D12). The form opens with the first page, Load More adds the
 * next one under the rows, and a save sends only what changed in the rows on screen. Over the real form and Relay store,
 * and a server that keeps the list as the API does: newest first, paged by entry id, one entry per sender.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MailboxPageFrame } from '../shared/mailbox-page-frame';

const toast = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const loaded = await Promise.all([
    import('@/__generated__/editMailboxViewQuery.graphql'),
    import('@/__generated__/editMailboxForm_mailbox.graphql'),
    import('@/__generated__/editMailboxForm_query.graphql'),
    import('@/__generated__/mailboxDefaults_mailbox.graphql'),
    import('@/__generated__/useSaveMailboxUpdateMutation.graphql'),
    import('@/__generated__/useBlockListMutationsAddMutation.graphql'),
    import('@/__generated__/useBlockListMutationsRemoveMutation.graphql'),
    import('@/__generated__/mailboxErrors_userError.graphql'),
  ]);
  const names = [
    'editMailboxViewQuery',
    'editMailboxForm_mailbox',
    'editMailboxForm_query',
    'mailboxDefaults_mailbox',
    'useSaveMailboxUpdateMutation',
    'useBlockListMutationsAddMutation',
    'useBlockListMutationsRemoveMutation',
    'mailboxErrors_userError',
  ];
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index]?.default]));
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
vi.mock('../sign-in/send-as-sign-in-card', () => ({ SendAsSignInCard: () => null }));
vi.mock('../form/mailbox-defaults-fields', () => ({ MailboxDefaultsFields: () => null }));
vi.mock('../shared/mailbox-page-frame', () => ({
  SAVE_MAILBOX_ACTION: { label: 'Save Mailbox' },
  MailboxPageFrame: ({ actions, children }: Parameters<typeof MailboxPageFrame>[0]) => (
    <>
      {actions?.map(action => (
        <button key={String(action.label)} disabled={action.disabled} onClick={action.onClick}>
          {action.label}
        </button>
      ))}
      {children}
    </>
  ),
}));

import { EditMailboxView } from './edit-mailbox-view';

const PAGE_QUERY = 'editMailboxFormBlockListPaginationQuery';

interface Entry {
  id: string;
  value: string;
}

/** The `index`-th entry of a stored list, newest first: the ids fall, and a save's additions are above them all. */
const storedEntry = (index: number): Entry => ({ id: `e${String(5000 - index)}`, value: `spam-${index}.test` });
const senders = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => `spam-${from + index}.test`);

/** The Block list on the server. */
let list: Entry[];
let setUpAt: string | null;
/** Operations the server fails as a whole. */
let failing: Set<string>;
/** Operations that wait for `release`. */
let held: Map<string, () => void>;
let holding: Set<string>;
let requests: { name: string; variables: Record<string, unknown> }[];
let container: HTMLDivElement;
let root: Root;

function answer(name: string, variables: Record<string, unknown>): unknown {
  const input = variables.input as { id: string; value: string };
  switch (name) {
    case 'editMailboxViewQuery':
    case PAGE_QUERY: {
      const { first = 100, after } = variables as { first?: number; after?: string | null };
      const rest = after ? list.filter(({ id }) => id < after) : list;
      const page = rest.slice(0, first);
      return {
        mailbox: {
          __typename: 'Mailbox',
          id: 'mailbox-1',
          setUpAt,
          defaultOrganization: null,
          defaultStatus: null,
          defaultAssignee: null,
          sendAsSignIn: null,
        },
        emailBlockList: {
          edges: page.map(node => ({ cursor: node.id, node: { __typename: 'EmailBlockListEntry', ...node } })),
          pageInfo: { hasNextPage: rest.length > first, endCursor: page.at(-1)?.id ?? null },
        },
      };
    }
    case 'useBlockListMutationsAddMutation': {
      const taken = list.some(({ value }) => value === input.value);
      const entry = { id: `e${6000 + requests.length}`, value: input.value };
      if (!taken) list = [entry, ...list];
      return {
        addEmailBlockListEntry: {
          entry: taken ? null : entry,
          userErrors: taken
            ? [{ __typename: 'UserError', code: 'EMAIL_BLOCK_LIST_DUPLICATE', message: 'Duplicate', field: ['value'] }]
            : [],
        },
      };
    }
    case 'useBlockListMutationsRemoveMutation':
      list = list.filter(({ id }) => id !== input.id);
      return { removeEmailBlockListEntry: { userErrors: [] } };
    default:
      return { updateMailbox: { mailbox: null, userErrors: [] } };
  }
}

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
async function open() {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      if (holding.has(request.name)) await new Promise<void>(resolve => held.set(request.name, resolve));
      if (failing.has(request.name)) throw new Error('Relay fetch failed: 502');
      return { data: answer(request.name, variables) } as never;
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <EditMailboxView id="mailbox-1" />
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
}
async function release(name: string) {
  holding.delete(name);
  held.get(name)?.();
  await settle();
}

const inputs = () => [...container.querySelectorAll('input')];
const rows = () => inputs().map(input => input.value);
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === label);
async function click(label: string) {
  const element = button(label);
  expect(element, label).toBeTruthy();
  act(() => element?.click());
  await settle();
}
function type(row: number, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setValue?.call(inputs()[row], value);
    inputs()[row]?.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const trash = (row: number) =>
  act(() => container.querySelectorAll<HTMLButtonElement>('button[aria-label="Remove sender"]')[row]?.click());
async function addSender(value: string) {
  await click('Add Sender');
  type(inputs().length - 1, value);
}
/** What the saves sent of the Block list, in order. */
const sent = () =>
  requests.flatMap(({ name, variables }) => {
    const input = variables.input as Entry;
    if (name === 'useBlockListMutationsAddMutation') return [`add ${input.value}`];
    return name === 'useBlockListMutationsRemoveMutation' ? [`remove ${input.id}`] : [];
  });

beforeEach(() => {
  list = Array.from({ length: 205 }, (_, index) => storedEntry(index));
  setUpAt = '2026-11-19T10:00:00Z';
  failing = new Set();
  held = new Map();
  holding = new Set();
  requests = [];
  toast.mockClear();
  router.replace.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('a Block list longer than one page', () => {
  it('opens with the first page at once, and Load More adds the next ones to the last', async () => {
    await open();
    expect(requests.map(({ name }) => name)).toEqual(['editMailboxViewQuery']);
    expect(rows()).toEqual(senders(0, 100));
    expect(button('Save Mailbox')?.disabled).toBe(false);

    await click('Load More');
    expect(requests.at(-1)).toEqual({
      name: PAGE_QUERY,
      variables: { mailboxId: 'mailbox-1', first: 100, after: 'e4901' },
    });
    expect(rows()).toEqual(senders(0, 200));

    await click('Load More');
    expect(rows()).toEqual(senders(0, 205));
    expect(button('Load More')).toBeUndefined();
  });

  it('offers no Load More when the first page is the whole list', async () => {
    list = list.slice(0, 100);
    await open();
    expect(rows()).toHaveLength(100);
    expect(button('Load More')).toBeUndefined();
  });

  it('keeps unsaved edits, removals and new rows when a page loads, and the cursor in its row', async () => {
    await open();
    type(0, 'edited.test');
    trash(1);
    await addSender('new.test');
    act(() => inputs()[0]?.focus());

    await click('Load More');

    expect(rows()).toEqual(['edited.test', ...senders(2, 100), 'new.test', ...senders(100, 200)]);
    expect(document.activeElement).toBe(inputs()[0]);
  });

  it('saves a change in a page loaded later, and only the changes', async () => {
    await open();
    await click('Load More');
    trash(150);
    type(160, 'edited.test');

    await click('Save Mailbox');

    expect(sent()).toEqual(['add edited.test', `remove ${storedEntry(150).id}`, `remove ${storedEntry(161).id}`]);
    expect(list).toHaveLength(204);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it('still offers the pages not loaded once every row on screen is removed, and a save removes no more', async () => {
    list = list.slice(0, 101);
    await open();
    for (let row = 0; row < 100; row += 1) trash(0);
    expect(rows()).toEqual([]);
    expect(button('Load More')).toBeTruthy();

    await click('Save Mailbox');

    expect(list).toEqual([storedEntry(100)]);
  });

  it('says a page did not load, keeps the form and its edits, and Load More asks again', async () => {
    await open();
    type(0, 'edited.test');
    failing.add(PAGE_QUERY);

    await click('Load More');

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Could not load more senders', variant: 'destructive' }),
    );
    expect(rows()).toEqual(['edited.test', ...senders(1, 100)]);
    expect(button('Save Mailbox')?.disabled).toBe(false);

    failing.clear();
    await click('Load More');
    expect(rows()).toEqual(['edited.test', ...senders(1, 200)]);
  });

  it('neither saves while a page loads nor loads a page while it saves', async () => {
    await open();
    holding.add(PAGE_QUERY);
    await click('Load More');
    expect(button('Save Mailbox')?.disabled).toBe(true);
    expect(inputs()[0]?.disabled).toBe(false);
    await release(PAGE_QUERY);
    expect(button('Save Mailbox')?.disabled).toBe(false);

    holding.add('useSaveMailboxUpdateMutation');
    await click('Save Mailbox');
    expect(button('Load More')?.disabled).toBe(true);
    await release('useSaveMailboxUpdateMutation');
  });
});

describe('Load More from the keyboard', () => {
  const status = () => container.querySelector('[role="status"]')?.textContent;
  /** Presses Load More as it holds focus, and leaves the page on its way. */
  async function press() {
    holding.add(PAGE_QUERY);
    act(() => button('Load More')?.focus());
    await click('Load More');
    // A browser takes focus off the disabled button. jsdom leaves it there, and blurs only a field.
    act(() => {
      inputs()[0]?.focus();
      inputs()[0]?.blur();
    });
    expect(document.activeElement).toBe(document.body);
  }

  it('says a page is loading, and how many senders are loaded once it is in', async () => {
    await open();
    expect(status()).toBe('');

    await press();
    expect(status()).toBe('Loading more senders');

    await release(PAGE_QUERY);
    expect(status()).toBe('200 senders loaded');
  });

  it('gets its focus back when there is more to load, or when the page failed', async () => {
    await open();
    await press();
    await release(PAGE_QUERY);
    expect(document.activeElement).toBe(button('Load More'));

    failing.add(PAGE_QUERY);
    await press();
    await release(PAGE_QUERY);
    expect(rows()).toHaveLength(200);
    expect(document.activeElement).toBe(button('Load More'));
  });

  it('hands its focus to the first row of the last page, which it goes with', async () => {
    list = list.slice(0, 105);
    await open();
    trash(0);
    await press();
    await release(PAGE_QUERY);

    expect(button('Load More')).toBeUndefined();
    expect(rows()).toEqual(senders(1, 105));
    expect(document.activeElement).toBe(inputs()[99]);
  });

  it('hands its focus to Add Sender when the last page has nothing left in it', async () => {
    list = list.slice(0, 101);
    await open();
    await press();
    list = list.slice(0, 100);
    await release(PAGE_QUERY);

    expect(rows()).toHaveLength(100);
    expect(document.activeElement).toBe(button('Add Sender'));
  });

  it.each([105, 205])('leaves the cursor in the row it went to meanwhile (%i senders)', async count => {
    list = list.slice(0, count);
    await open();
    await press();
    act(() => inputs()[3]?.focus());
    await release(PAGE_QUERY);

    expect(rows().length).toBeGreaterThan(100);
    expect(document.activeElement).toBe(inputs()[3]);
  });
});

describe('a sender blocked on a page not loaded yet', () => {
  it('is refused on its row, and unblocks nothing', async () => {
    await open();
    type(0, 'spam-150.test');
    await addSender('spam-151.test');

    await click('Save Mailbox');

    expect(sent()).toEqual(['add spam-150.test', 'add spam-151.test']);
    expect(list).toHaveLength(205);
    expect(container.textContent?.match(/This sender is already in the Block list\./g)).toHaveLength(2);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('stays blocked when its page loads and the refused row is dropped', async () => {
    await open();
    await addSender('spam-150.test');
    await click('Save Mailbox');

    await click('Load More');
    expect(container.textContent).toContain('This sender is already in the Block list.');
    trash(100);
    await click('Save Mailbox');

    expect(sent()).toEqual(['add spam-150.test']);
    expect(list).toHaveLength(205);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });
});

it('loads the next page after a save as if nothing was saved: no row back, none twice, none skipped', async () => {
  await open();
  await click('Load More');
  // The last entry read is the one the next page is asked after.
  trash(199);
  type(0, 'edited.test');
  await addSender('new.test');
  // Refused: the page stays open after the save.
  await addSender('spam-202.test');
  await click('Save Mailbox');
  const saved = ['edited.test', ...senders(1, 199), 'new.test', 'spam-202.test'];
  expect(rows()).toEqual(saved);
  const changes = ['add edited.test', 'add new.test', 'add spam-202.test', 'remove e5000', 'remove e4801'];
  expect(sent()).toEqual(changes);

  await click('Load More');
  expect(rows()).toEqual([...saved, ...senders(200, 205)]);

  trash(saved.length - 1);
  await click('Save Mailbox');
  expect(sent()).toEqual(changes);
  expect(list).toHaveLength(205);
  expect(router.replace).toHaveBeenCalledTimes(1);
});

it('shows the locked form, with no more to load, for a mailbox on its way to the setup page', async () => {
  setUpAt = null;
  await open();
  expect(router.replace).toHaveBeenCalledWith('/settings/email-to-ticket/new?id=mailbox-1');
  expect(button('Save Mailbox')?.disabled).toBe(true);
  expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  expect(rows()).toEqual([]);
  expect(button('Load More')).toBeUndefined();
});
