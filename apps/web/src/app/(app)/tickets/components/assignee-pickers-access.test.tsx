'use no memo';

/**
 * Who a ticket's assignee pickers list, by View on Users and roles (RBAC, CU-17tkuw6b73x), over the real gates and a real
 * Relay environment. Without it the backend refuses the people reads: none is sent, and a picker, a form field and the
 * filter offer the one person they can name, the signed-in one, and say why nobody else is there.
 */

import type { BoardTicket } from '@flamingo-stack/openframe-frontend-core/components/features';
import { InfoSection } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import { asked, COLON_DECODING_ID, ME, mountWithPeople, settle } from '@/app/hooks/people-access.fixtures';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import type { useTempAttachments } from '../hooks/use-temp-attachments';
import type { CreateTicketFormData } from '../types/create-ticket.types';
import type { Ticket } from '../types/ticket.types';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
const reopened = vi.hoisted(() => ({ ticket: null as unknown }));
const confirmed = vi.hoisted(() => ({ takeOver: vi.fn(), reopen: vi.fn() }));
const assign = vi.hoisted(() => vi.fn());
vi.mock('../hooks/use-ticket-detail', () => ({ useTicketDetail: () => ({ ticket: reopened.ticket }) }));
vi.mock('../hooks/use-take-over-ticket', () => ({
  useTakeOverTicket: () => ({ isPending: false, mutate: confirmed.takeOver }),
}));
vi.mock('../hooks/use-reopen-ticket', () => ({
  useReopenTicket: () => ({ isPending: false, mutate: confirmed.reopen }),
}));
vi.mock('../hooks/use-assign-ticket', () => ({ useAssignTicket: () => ({ isPending: false, mutate: assign }) }));
vi.mock('../statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({ data: undefined, isLoading: false }),
}));
vi.mock('../hooks/use-ticket-options', () => ({
  useDeviceOptions: () => ({ options: [], isLoading: false }),
  useOrganizationOptions: () => ({ options: [], isLoading: false }),
}));
vi.mock('@/app/components/shared/lazy-markdown', () => ({ lazyMarkdownEditor: () => () => null }));
vi.mock('@/components/assignments', () => ({ AssignmentsField: () => null }));
vi.mock('./create-edit/ticket-tags-manager', () => ({ TicketTagsManager: () => null }));
vi.mock('../requester/requester-field', () => ({
  RequesterField: () => null,
  useRequesterPick: () => ({ afterCustomerChange: () => {} }),
}));
vi.mock('../requester/edit-requester-field', () => ({ EditRequesterField: () => null }));
vi.mock('../requester/requester-mismatch', () => ({ RequesterMismatch: () => null }));

import { usePeopleAccess } from '@/app/hooks/use-people-access';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useAssigneeOptions } from '../hooks/use-assignee-options';
import { AssigneeFilter } from './assignee-filter';
import { BoardAssigneePicker } from './board-assignee-picker';
import { TicketFormFields } from './create-edit/ticket-form-fields';
import { ReopenTicketModal } from './reopen-ticket-modal';
import { UnassignedTicketCell } from './table-assignee-cell';
import { TakeOverTicketModal } from './take-over-ticket-modal';
import { ticketAssigneeValue } from './ticket-assignee-value';

const REASON = 'Needs View on Users and roles';
const TRANSITIONS = [{ id: 's-tech', name: 'Tech Required', color: '#fff' }];
const TICKET = {
  id: 't-1',
  title: 'Printer down',
  ticketNumber: 7,
  assignedTo: 'u-ann',
  assignedName: 'Ann Lee',
  availableTransitions: TRANSITIONS,
};

const withoutPeople = () => void (person.me = everythingBut('USERS_AND_ROLES_VIEW', 'USERS_AND_ROLES_MANAGE'));
/** Who sees today's pickers. */
const LISTING: [string, () => void][] = [
  ['with the permission', () => {}],
  ['with roles off', () => (withoutPeople(), answerFeatureFlags({ roles: false }))],
];
/** The role is not known yet: no answer about the flag. */
const roleUnread = () => {
  withoutPeople();
  useFeatureFlagsStore.getState().reset();
};

beforeEach(() => {
  stubLayoutApis();
  Element.prototype.scrollIntoView ??= () => undefined;
  person.me = everythingBut();
  answerFeatureFlags({ roles: true });
  confirmed.takeOver.mockClear();
  confirmed.reopen.mockClear();
  assign.mockClear();
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

const text = () => document.body.textContent ?? '';
/** The rows of an open list, each with its avatar's initials: `SD` is the signed-in Sam Doe. */
const options = () =>
  [...document.querySelectorAll('[role="option"], [cmdk-item]')].map(option => option.textContent?.trim());
const press = async (target: HTMLElement | null | undefined) => {
  await act(async () => {
    target?.focus();
    target?.click();
  });
  await settle();
};
const type = async (input: HTMLInputElement | null, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle(400);
};
/** The reason of a disabled picker, as its tooltip says it when the box around it takes the focus. */
async function reasonOn(control: Element | null | undefined) {
  const box = control?.closest<HTMLElement>('span[tabindex="0"]');
  await act(async () => box?.focus());
  await settle(400);
  return document.querySelector('[role="tooltip"], [data-radix-popper-content-wrapper]')?.textContent ?? '';
}
const field = (label: string) => {
  const caption = [...document.querySelectorAll('label, span, p')].find(node => node.textContent === label);
  let around = caption?.parentElement;
  while (around && !around.querySelector('input')) around = around.parentElement;
  return around?.querySelector<HTMLInputElement>('input') ?? null;
};

interface Holder {
  id: string;
  name: string;
  deleted?: boolean;
}
const ANN: Holder = { id: 'u-ann', name: 'Ann Lee' };
const SELF: Holder = { id: ME.id, name: 'Sam Doe' };

function BoardCard({ holder }: { holder?: Holder }) {
  const manage = usePermissionRequirement('TICKETS_MANAGE');
  const people = usePeopleAccess();
  const ticket = { ...TICKET, assignees: holder ? [holder] : [] } as never as BoardTicket;
  return <BoardAssigneePicker ticket={ticket} requires={manage} people={people} />;
}
function TicketPageRow({ holder }: { holder?: Holder }) {
  const manage = usePermissionRequirement('TICKETS_MANAGE');
  const people = useAssigneeOptions();
  const value = ticketAssigneeValue(
    {
      currentAssignee: holder,
      options: people.options,
      onAssign: assigneeId => assign({ ticketId: 't-1', assigneeId }),
    },
    { manage, people },
  );
  return <InfoSection rows={[{ id: 'assigned', label: 'Assigned', value }]} />;
}
const TRIGGER = 'button[aria-label="Change assignee"], button[aria-label="Assign user"]';
const button = () => document.querySelector<HTMLButtonElement>(TRIGGER);
/** The rows of the open menu: what each says, and whether it can be picked. */
const rows = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
const row = (label: string) => rows().find(item => item.textContent?.startsWith(label));
/** Opens the menu as a mouse does: it opens on the press, not on the click. */
const openMenu = async () => {
  await act(async () => {
    button()?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
  });
  await settle();
};
const PICKERS = [
  ['board card', <BoardCard key="b" holder={ANN} />, 'Assigned to Ann Lee'],
  ['table row', <UnassignedTicketCell key="t" ticketId="t-1" interactive />, 'Unassigned'],
  ['ticket page', <TicketPageRow key="p" holder={ANN} />, 'Assigned to Ann Lee'],
] as const;

describe.each(PICKERS)('the picker of a %s', (_name, ui, holder) => {
  it('gives the ticket to oneself, and says who has it and why nobody else is there, without View on Users and roles', async () => {
    withoutPeople();
    await mountWithPeople(ui);
    expect(button()?.matches(':disabled')).toBe(false);
    const described = document.getElementById(button()?.getAttribute('aria-describedby') ?? '');
    expect(described?.textContent).toBe(`${holder}. ${REASON} to assign someone else`);
    await openMenu();
    expect(document.querySelector('[role="menu"]')?.textContent).toContain(holder);
    expect(row('Assign to someone else')?.textContent).toContain(REASON);
    expect(row('Assign to someone else')?.getAttribute('aria-disabled')).toBe('true');
    await press(row('Assign to someone else'));
    expect(assign).not.toHaveBeenCalled();
    await press(row('Assign to me'));
    expect(assign).toHaveBeenCalledExactlyOnceWith({ ticketId: 't-1', assigneeId: ME.id });
    expect(rows()).toEqual([]);
    expect(asked).toEqual([]);
  });

  it('is disabled with the Manage reason, and no menu, for someone who lacks both', async () => {
    person.me = everythingBut('USERS_AND_ROLES_VIEW', 'USERS_AND_ROLES_MANAGE', 'TICKETS_MANAGE');
    await mountWithPeople(ui);
    expect(button()?.matches(':disabled')).toBe(true);
    const reason = await reasonOn(button());
    expect(reason).toContain('Needs Manage on Tickets');
    expect(reason).not.toContain(REASON);
    await openMenu();
    expect(rows()).toEqual([]);
  });

  it.each(LISTING)('lists the people %s', async (_state, arrange) => {
    arrange();
    await mountWithPeople(ui);
    expect(asked).toContain('useAssigneeOptionsQuery');
    expect(button()?.matches(':disabled')).toBe(false);
    await press(button());
    expect(text()).toContain('Sam Doe');
  });

  it('asks for nobody and gives no reason while the role is being read', async () => {
    roleUnread();
    await mountWithPeople(ui);
    expect(asked).toEqual([]);
    expect(button()?.matches(':disabled')).toBe(false);
  });
});

describe.each([
  ['board card', BoardCard],
  ['ticket page', TicketPageRow],
])("one's own ticket on a %s", (_name, Picker) => {
  it('can be given back, and not taken again', async () => {
    withoutPeople();
    await mountWithPeople(<Picker holder={SELF} />);
    await openMenu();
    expect(row('Assign to me')).toBeUndefined();
    await press(row('Unassign me'));
    expect(assign).toHaveBeenCalledExactlyOnceWith({ ticketId: 't-1', assigneeId: null });
  });

  it('can be taken when nobody or a deleted person holds it', async () => {
    withoutPeople();
    await mountWithPeople(<Picker holder={{ ...ANN, deleted: true }} />);
    expect(document.querySelector('[aria-label="Deleted user: Ann Lee"]')).not.toBeNull();
    unmountAll();
    await mountWithPeople(<Picker />);
    await openMenu();
    expect(document.querySelector('[role="menu"]')?.textContent).toContain('Unassigned');
    await press(row('Assign to me'));
    expect(assign).toHaveBeenCalledExactlyOnceWith({ ticketId: 't-1', assigneeId: ME.id });
  });
});

it.each([
  ['View on Users and roles', withoutPeople],
  ['Manage on Tickets', () => void (person.me = everythingBut('TICKETS_MANAGE'))],
])("writes the assignee's name beside the picker of the ticket page without %s", async (_permission, arrange) => {
  arrange();
  await mountWithPeople(<TicketPageRow holder={ANN} />);
  expect(button()?.closest('fieldset, span[tabindex]')?.textContent ?? '').not.toContain('Ann Lee');
  expect([...document.querySelectorAll('span, p')].some(node => node.textContent === 'Ann Lee')).toBe(true);
});

describe('the Assignee filter', () => {
  function Filter({ ids }: { ids: string[] }) {
    const [value, setValue] = useState(ids);
    return (
      <>
        <AssigneeFilter value={value} onChange={setValue} />
        <output>{value.join(',')}</output>
      </>
    );
  }
  const value = () => document.querySelector('output')?.textContent;

  it('offers "Me" and "Unassigned", and says why when someone else is typed', async () => {
    withoutPeople();
    await mountWithPeople(<Filter ids={[]} />);
    await press(document.querySelector('input'));
    // No initials: the row wears the table's empty avatar.
    expect(options()).toEqual(['SDMe', 'Unassigned']);
    await type(document.querySelector('input'), 'Ann');
    expect(options()).toEqual([]);
    expect(text()).toContain(REASON);
    expect(text()).not.toContain('No options');
    await type(document.querySelector('input'), 'sam');
    expect(options()).toEqual(['SDMe']);
    await press(document.querySelector<HTMLElement>('[role="option"]'));
    expect(value()).toBe('u-me');
    expect(asked).toEqual([]);
  });

  it('narrows to "Unassigned" by typing, ticks it beside "Me", and keeps its name while the text hides the row', async () => {
    withoutPeople();
    await mountWithPeople(<Filter ids={['u-me']} />);
    const input = () => document.querySelector('input');
    await press(input());
    await type(input(), 'UNAS');
    expect(options()).toEqual(['Unassigned']);
    await press(document.querySelector<HTMLElement>('[role="option"]'));
    expect(value()).toBe('u-me,unassigned');
    await type(input(), 'sam');
    expect(options()).toEqual(['SDMe']);
    expect(text().replace('u-me,unassigned', '')).toContain('Unassigned');
    expect(text().replace('u-me,unassigned', '')).not.toContain('unassigned');
    expect(asked).toEqual([]);
  });

  it.each([...LISTING, ['while the role is being read', roleUnread] as const])(
    'names the "Unassigned" of a link %s, lets it be cleared, and does not offer it again',
    async (_state, arrange) => {
      arrange();
      await mountWithPeople(<Filter ids={['unassigned']} />);
      expect(text().replace('unassigned', '')).toContain('Unassigned');
      expect(asked).not.toContain('useUsersByIdQuery');
      await press(document.querySelector('input'));
      // A field whose role is still being read lists nothing yet.
      expect(options()[0]).toBe(arrange === roleUnread ? undefined : 'Unassigned');
      await press(document.querySelector<HTMLElement>('button[aria-label="Clear all"]'));
      expect(value()).toBe('');
      expect(options()).not.toContain('Unassigned');
    },
  );

  it('names the people a link filters by without their ids', async () => {
    withoutPeople();
    await mountWithPeople(<Filter ids={['u-me', 'u-ann']} />);
    expect(text()).toContain('Me');
    expect(text()).toContain('Hidden');
    expect(text().replace('u-me,u-ann', '')).not.toMatch(/u-/);
    // The own tag reads the same while the list has no row for it.
    await type(document.querySelector('input'), 'Ann');
    expect(text()).not.toContain('Sam Doe');
  });

  it('can still drop a stored person', async () => {
    withoutPeople();
    await mountWithPeople(<Filter ids={['u-ann']} />);
    await press(document.querySelector('input'));
    await press(document.querySelector<HTMLElement>('button[aria-label="Clear all"]'));
    expect(value()).toBe('');
  });

  it.each(LISTING)('lists the people %s', async (_state, arrange) => {
    arrange();
    await mountWithPeople(<Filter ids={[]} />);
    await press(document.querySelector('input'));
    expect(text()).toContain('Ann Lee');
    expect(text()).not.toContain('Unassigned');
    expect(text()).not.toContain(REASON);
  });

  it('asks for nobody and gives no reason while the role is being read', async () => {
    roleUnread();
    await mountWithPeople(<Filter ids={['u-ann']} />);
    await press(document.querySelector('input'));
    expect(text()).not.toMatch(/Hidden|No options|Needs View/);
    expect(asked).toEqual([]);
  });
});

describe('Assigned on the ticket form', () => {
  function Form({ ticket }: { ticket?: Partial<Ticket> }) {
    const form = useForm<CreateTicketFormData>({ defaultValues: { title: 'Printer', assignedTo: ticket?.assignedTo } });
    const assignedTo = useWatch({ control: form.control, name: 'assignedTo' });
    return (
      <>
        <TicketFormFields
          form={form}
          tempAttachments={{ files: [] } as unknown as ReturnType<typeof useTempAttachments>}
          isEditMode={!!ticket}
          ticketLoaded={!!ticket}
          ticket={ticket as Ticket}
        />
        <output>{assignedTo ?? 'nobody'}</output>
      </>
    );
  }
  const assigned = () => field('Assigned');
  const value = () => document.querySelector('output')?.textContent;

  it('New Ticket offers oneself, reads the own name once picked, and says why nobody else is there', async () => {
    withoutPeople();
    await mountWithPeople(<Form />);
    const described = document.getElementById(assigned()?.getAttribute('aria-describedby') ?? '');
    expect(described?.textContent).toBe(`${REASON} to assign someone else`);
    await press(assigned());
    expect(options()).toEqual(['SDAssign to me']);
    await type(assigned(), 'Ann');
    expect(options()).toEqual([]);
    expect(document.querySelector('[role="listbox"]')?.textContent).toBe(REASON);
    await type(assigned(), '');
    await press(document.querySelector<HTMLElement>('[role="option"]'));
    expect(value()).toBe(ME.id);
    expect(assigned()?.value).toBe('Sam Doe');
    expect(asked).toEqual([]);
  });

  it.each(['u-ann', COLON_DECODING_ID])(
    "Edit Ticket keeps the ticket's assignee %s by name, and can clear them",
    async id => {
      withoutPeople();
      await mountWithPeople(<Form ticket={{ id: 't-1', assignedTo: id, assignedName: 'Ann Lee' }} />);
      expect(assigned()?.value).toBe('Ann Lee');
      expect(value()).toBe(id);
      await press(assigned());
      expect(options()).toEqual(['SDAssign to me']);
      await press(document.querySelector<HTMLElement>('button[aria-label="Clear all"]'));
      expect(value()).toBe('nobody');
    },
  );

  it('never shows the id of an assignee the ticket does not name', async () => {
    withoutPeople();
    await mountWithPeople(<Form ticket={{ id: 't-1', assignedTo: 'u-ann' }} />);
    expect(assigned()?.value).toBe('Hidden');
  });

  it.each(LISTING)('lists the people %s', async (_state, arrange) => {
    arrange();
    await mountWithPeople(<Form />);
    await press(assigned());
    expect(text()).toContain('Ann Lee');
    expect(text()).not.toContain(REASON);
  });

  it("keeps the ticket's assignee and asks for nobody while the role is being read", async () => {
    roleUnread();
    await mountWithPeople(<Form ticket={{ id: 't-1', assignedTo: 'u-ann', assignedName: 'Ann Lee' }} />);
    expect(assigned()?.value).toBe('Ann Lee');
    await press(assigned());
    expect(text()).not.toMatch(/No options|Needs View/);
    expect(asked).toEqual([]);
  });
});

describe('Take Over and Reopen', () => {
  const noop = () => {};
  const confirm = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('button')].find(node => node.textContent === label);
  const takeOver = (ticket: object) => <TakeOverTicketModal target={{ ticket: ticket as never }} onClose={noop} />;
  const reopen = (ticket: object) => {
    reopened.ticket = ticket;
    return <ReopenTicketModal target={{ ticketId: 't-1' }} onClose={noop} />;
  };
  const UNASSIGNED = { ...TICKET, assignedTo: undefined, assignedName: undefined };

  it.each([
    ['Take Over', takeOver],
    ['Reopen', reopen],
  ])("%s lists the signed-in person and the ticket's assignee, and asks for nobody", async (_name, modal) => {
    withoutPeople();
    await mountWithPeople(modal(TICKET));
    expect(field('Assigned')?.value).toBe('Ann Lee');
    await press(field('Assigned'));
    expect(text()).toContain('Sam Doe');
    // A colleague's name, which only the people list could find.
    await type(field('Assigned'), 'Bob');
    expect(options()).toHaveLength(2);
    expect(text()).not.toContain('No options');
    expect(asked).toEqual([]);
  });

  it('Take Over keeps an assignee whose id also reads as base64, and sends that id', async () => {
    withoutPeople();
    await mountWithPeople(takeOver({ ...TICKET, assignedTo: COLON_DECODING_ID }));
    expect(field('Assigned')?.value).toBe('Ann Lee');
    await press(confirm('Take Over'));
    expect(confirmed.takeOver.mock.calls[0]?.[0]).toMatchObject({ assigneeId: COLON_DECODING_ID });
  });

  it('Take Over of an unassigned ticket is confirmed for the signed-in person', async () => {
    withoutPeople();
    await mountWithPeople(takeOver(UNASSIGNED));
    expect(field('Assigned')?.value).toBe('Sam Doe');
    await press(confirm('Take Over'));
    expect(confirmed.takeOver.mock.calls[0]?.[0]).toMatchObject({ ticketId: 't-1', assigneeId: ME.id });
  });

  it('Reopen of an unassigned ticket can be given to the signed-in person', async () => {
    withoutPeople();
    await mountWithPeople(reopen(UNASSIGNED));
    expect(confirm('Reopen Ticket')?.disabled).toBe(true);
    await press(field('Assigned'));
    await press(
      [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(o => o.textContent?.includes('Sam')),
    );
    await press(confirm('Reopen Ticket'));
    expect(confirmed.reopen.mock.calls[0]?.[0]).toMatchObject({ assigneeId: ME.id });
  });

  it.each(
    LISTING.flatMap(([state, arrange]) => [
      ['Take Over', state, arrange, takeOver] as const,
      ['Reopen', state, arrange, reopen] as const,
    ]),
  )('%s lists everyone %s', async (_name, _state, arrange, modal) => {
    arrange();
    await mountWithPeople(modal(UNASSIGNED));
    await press(field('Assigned'));
    expect(asked).toContain('useAssigneeOptionsQuery');
    expect(options().join()).toContain('Ann Lee');
  });

  it.each([
    ['Take Over', takeOver],
    ['Reopen', reopen],
  ])('%s asks for nobody while the role is being read', async (_name, modal) => {
    roleUnread();
    await mountWithPeople(modal(UNASSIGNED));
    await press(field('Assigned'));
    expect(text()).not.toContain('No options');
    expect(asked).toEqual([]);
  });
});
