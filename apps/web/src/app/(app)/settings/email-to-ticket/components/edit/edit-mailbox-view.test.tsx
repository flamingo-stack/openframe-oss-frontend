'use no memo';

/**
 * Edit Mailbox over a Block list longer than one page (QA D12). The form opens once every page is read, and a save sends
 * only what changed. Over the real form and Relay store, and a server that keeps the list as the API does: newest first,
 * paged by entry id, one entry per sender.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import type { MailboxPageFrame } from '../shared/mailbox-page-frame';

const toast = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ replace: vi.fn() }));

/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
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

import { ContentErrorBoundary } from '@/app/components/shared';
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
let defaultOrganization: { __typename: string; id: string; [field: string]: unknown } | null;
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
          defaultOrganization,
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
        <ContentErrorBoundary message="Couldn't load this mailbox.">
          <EditMailboxView id="mailbox-1" />
        </ContentErrorBoundary>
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
  defaultOrganization = null;
  customers.limit = 'every';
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

describe('a person limited to some customers (RBAC customer scope)', () => {
  it('reads why a mailbox of every customer is not theirs to edit, instead of a form the backend refuses', async () => {
    customers.limit = 'limited';
    await open();
    expect(container.textContent).toContain('Needs access to every customer');
    expect(button('Save Mailbox')).toBeUndefined();
  });

  it('keeps the form locked until it is known whether they are limited', async () => {
    customers.limit = 'loading';
    await open();
    expect(button('Save Mailbox')?.disabled).toBe(true);
    expect(container.textContent).not.toContain('Needs access to every customer');
  });

  it('edits a mailbox of one of their customers', async () => {
    customers.limit = 'limited';
    defaultOrganization = {
      __typename: 'Organization',
      id: 'organization-1',
      organizationId: 'org-1',
      name: 'Acme',
      image: null,
    };
    await open();
    expect(container.textContent).not.toContain('Needs access to every customer');
    expect(button('Save Mailbox')?.disabled).toBe(false);
  });
});

describe('a Block list longer than one page', () => {
  it('opens once every page is read, locked until the last one lands', async () => {
    holding.add(PAGE_QUERY);
    await open();
    expect(button('Save Mailbox')?.disabled).toBe(true);
    expect(rows()).toEqual([]);

    await release(PAGE_QUERY);

    expect(requests.map(({ name, variables }) => [name, variables.after])).toEqual([
      ['editMailboxViewQuery', undefined],
      [PAGE_QUERY, 'e4901'],
      [PAGE_QUERY, 'e4801'],
    ]);
    expect(rows()).toEqual(senders(0, 205));
    expect(button('Save Mailbox')?.disabled).toBe(false);
  });

  it('reads no more when the first page is the whole list', async () => {
    list = list.slice(0, 100);
    await open();
    expect(requests.map(({ name }) => name)).toEqual(['editMailboxViewQuery']);
    expect(rows()).toHaveLength(100);
  });

  it('saves a change in the last page, and only the changes', async () => {
    await open();
    type(204, 'edited.test');
    trash(0);

    await click('Save Mailbox');

    expect(sent()).toEqual(['add edited.test', 'remove e5000', 'remove e4796']);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it('marks a new row that repeats a sender of a later page before anything is sent', async () => {
    await open();
    await addSender('spam-150.test');

    await click('Save Mailbox');

    expect(sent()).toEqual([]);
    expect(container.textContent).toContain('This sender is already in the Block list.');
  });

  it('fails the page when a page does not load, and Try Again reads the list again', async () => {
    failing.add(PAGE_QUERY);
    await open();
    expect(container.textContent).toContain("Couldn't load this mailbox.");

    failing.clear();
    await click('Try Again');
    expect(rows()).toEqual(senders(0, 205));
  });
});

it('shows the locked form for a mailbox on its way to the setup page', async () => {
  setUpAt = null;
  await open();
  expect(router.replace).toHaveBeenCalledWith('/settings/email-to-ticket/new?id=mailbox-1');
  expect(button('Save Mailbox')?.disabled).toBe(true);
  expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  expect(rows()).toEqual([]);
});
