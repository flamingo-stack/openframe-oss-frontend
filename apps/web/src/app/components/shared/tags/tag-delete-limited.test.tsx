/**
 * Deleting a tag takes it off every customer's tickets, articles or scripts (CU-17tkuw6b742), so a person limited to
 * some customers is drawn no delete button in the tag pickers: the lib's have no place for a reason on it. They still
 * create a tag and assign one. Over the real gates, session, flags and lib pickers.
 */

import { act, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { TagEntityType } from '@/generated/schema-enums';

const TAGS = vi.hoisted(() => [
  { id: 'tag-1', key: 'printer' },
  { id: 'tag-2', key: 'vpn' },
]);
const person = vi.hoisted((): TestPerson => ({ me: null }));
const picked = vi.hoisted(() => vi.fn());
const commits = vi.hoisted(() => vi.fn());
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
// A mutation is only noted, by its name.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<object>()),
  graphql: (strings: TemplateStringsArray) => /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1],
  useLazyLoadQuery: () => ({ tagsByEntityType: TAGS }),
  useMutation: (name: string) => [(config: { variables: unknown }) => commits(name, config.variables), false],
}));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-tags', () => ({
  useTicketTags: () => ({ data: TAGS, refetch: () => Promise.resolve() }),
}));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-detail-mutations', () => ({
  useSetTicketTags: () => ({ mutate: picked, isPending: false }),
}));

import { TicketTagsManager } from '@/app/(app)/tickets/components/create-edit/ticket-tags-manager';
import { TicketTagsSection } from '@/app/(app)/tickets/components/ticket-tags-section';
import { EntityTagPicker } from './entity-tag-picker';

const FLAGS = { roles: true, 'roles-customer-scope': true };
const CREATE = 'useTagMutations_CreateTagMutation';
const DELETE = 'useTagMutations_DeleteTagMutation';

const PICKERS: { name: string; picker: ReactElement }[] = [
  {
    name: 'the ticket page',
    picker: <TicketTagsSection ticketId="ticket-1" tags={[]} requires={{ met: true, reason: '' }} />,
  },
  { name: 'the ticket form', picker: <TicketTagsManager selectedIds={[]} onChange={picked} /> },
  {
    name: 'an article and a script',
    picker: (
      <EntityTagPicker
        entityType={TagEntityType.SCRIPT}
        selectedIds={[]}
        onChange={picked}
        deletable
        entityLabel="script"
      />
    ),
  },
];

const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const deleteButtons = () => [...document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Delete "]')];
const input = () => document.querySelector<HTMLInputElement>('input');

/** Opens the picker: the ticket page's by its Add Tags button, the forms' by their field. */
async function open(picker: ReactElement) {
  mount(picker);
  const trigger = [...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Add Tags');
  if (trigger) act(() => trigger.click());
  else {
    act(() => input()?.focus());
    act(() => input()?.click());
  }
  await vi.waitFor(() => act(async () => expect(options()).toHaveLength(TAGS.length)));
}
async function type(text: string) {
  const field = input();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text);
    field?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  });
}

beforeEach(() => {
  stubLayoutApis();
  Element.prototype.scrollIntoView ??= () => undefined;
  picked.mockReset();
  commits.mockReset();
  person.me = limitedTo('own');
  answerFeatureFlags(FLAGS);
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

describe.each(PICKERS)('the tags of $name', ({ picker }) => {
  it('limited: no tag has a delete button, and one is still assigned', async () => {
    await open(picker);
    expect(deleteButtons()).toEqual([]);
    act(() => options()[0].click());
    expect(picked).toHaveBeenCalledExactlyOnceWith(['tag-1']);
  });

  it('limited: a new tag is still created', async () => {
    await open(picker);
    await type('new tag');
    expect(commits.mock.calls.map(([name]) => name)).toEqual([CREATE]);
  });

  it.each([
    ['with every customer', () => void (person.me = { ...everythingBut(), customers: { all: true, items: [] } })],
    ['limited, the customer scope off', () => answerFeatureFlags({ ...FLAGS, 'roles-customer-scope': false })],
    ['limited, roles off', () => answerFeatureFlags({ ...FLAGS, roles: false })],
  ])('%s: a tag is deleted, once confirmed', async (_name, change) => {
    change();
    await open(picker);
    expect(deleteButtons()).toHaveLength(TAGS.length);
    act(() => deleteButtons()[0].click());
    const confirm = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(button =>
      /delete/i.test(button.textContent ?? ''),
    );
    act(() => confirm?.click());
    expect(commits).toHaveBeenCalledExactlyOnceWith(DELETE, { id: 'tag-1' });
  });
});
