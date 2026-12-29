'use no memo';

/**
 * The defaults of a mailbox's tickets by who edits them, over the real gates and a real Relay environment.
 *
 * Default Customer (CU-17tkuw6b742): with none, the mailbox takes the emails of every customer, so a person limited to
 * some of them may pick another of theirs but has no way to clear it.
 *
 * Default Assignee (CU-17tkuw6b73x): without View on Users and roles the backend refuses the people reads, so none is
 * sent: the list has oneself alone and a line says why. The mailbox names its own assignee, who can still be cleared.
 */

import { act } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { mailboxDefaults_mailbox$key } from '@/__generated__/mailboxDefaults_mailbox.graphql';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import { asked, COLON_DECODING_ID, mountWithPeople } from '@/app/hooks/people-access.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { toGlobalId } from '@/lib/relay-id';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import type { MailboxSettingsFormData } from './mailbox-defaults';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
const CUSTOMERS = vi.hoisted(() => [
  { label: 'Acme', value: 'own' },
  { label: 'Globex', value: 'other-own' },
]);
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({ options: CUSTOMERS, isLoading: false }),
}));
vi.mock('@/app/(app)/tickets/statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({ data: undefined, isLoading: false }),
}));

import { toStoredDefaults } from './mailbox-defaults';
import { MailboxDefaultsFields } from './mailbox-defaults-fields';

const REASON = 'Needs View on Users and roles';

/** A saved mailbox as its query answers, with Ann Lee, known by this raw id, as the Default Assignee. */
function mailboxOf(assigneeId: string) {
  const user = {
    id: toGlobalId('User', assigneeId),
    firstName: 'Ann',
    lastName: 'Lee',
    email: 'ann@acme.test',
    status: 'ACTIVE',
    image: null,
  };
  const defaults = {
    defaultOrganization: { organizationId: 'own', name: 'Acme', image: null },
    defaultStatus: null,
    defaultAssignee: { __fragments: { userSummaryFields_user: user } },
  };
  return toStoredDefaults({
    __fragments: { mailboxDefaults_mailbox: defaults },
  } as unknown as mailboxDefaults_mailbox$key);
}

interface FormProps {
  /** The saved mailbox under edit; without one, a form that holds only ids. */
  mailbox?: ReturnType<typeof mailboxOf>;
  assigneeId?: string | null;
}
function Form({ mailbox, assigneeId = 'u-ann' }: FormProps) {
  const form = useForm<MailboxSettingsFormData>({
    defaultValues:
      mailbox?.values ??
      ({ defaultOrganizationId: 'own', defaultAssigneeId: assigneeId } satisfies Partial<MailboxSettingsFormData>),
  });
  const [customer, assignee] = useWatch({
    control: form.control,
    name: ['defaultOrganizationId', 'defaultAssigneeId'],
  });
  return (
    <>
      <section>
        <MailboxDefaultsFields control={form.control} setValue={form.setValue} stored={mailbox?.options} />
      </section>
      <output>{JSON.stringify({ customer, assignee })}</output>
    </>
  );
}
const values = () => JSON.parse(document.querySelector('output')?.textContent ?? '{}');

const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 20))));
const CUSTOMER = 0;
const ASSIGNEE = 2;
const field = (index: number) => document.querySelectorAll<HTMLInputElement>('input')[index];
/** Opens the picker of a field, where its clear button is drawn. */
async function openPicker(index: number) {
  await act(async () => {
    field(index).focus();
    field(index).click();
  });
  await settle();
}
const clearButton = () => document.querySelector<HTMLButtonElement>('button[aria-label="Clear all"]');
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const pick = (name: string) =>
  act(async () =>
    options()
      .find(option => option.textContent?.includes(name))
      ?.click(),
  );
const typeInto = async (input: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
};
/** What the page reads as, without the form's values this test prints beside it. */
const text = () => {
  const page = document.body.cloneNode(true) as HTMLElement;
  page.querySelector('output')?.remove();
  return page.textContent ?? '';
};

beforeEach(() => {
  stubLayoutApis();
  Element.prototype.scrollIntoView ??= () => undefined;
  person.me = limitedTo('own', 'other-own');
  answerFeatureFlags({ roles: true, 'roles-customer-scope': true });
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

describe('Default Customer', () => {
  it('limited: another of their customers can be picked, none cannot', async () => {
    await mountWithPeople(<Form />);
    await openPicker(CUSTOMER);
    expect(clearButton()).toBeNull();
    await pick('Globex');
    expect(values()).toEqual({ customer: 'other-own', assignee: 'u-ann' });
  });

  it('limited: the assignee is still theirs to clear', async () => {
    await mountWithPeople(<Form />);
    await openPicker(ASSIGNEE);
    await act(async () => clearButton()?.click());
    expect(values()).toEqual({ customer: 'own', assignee: null });
  });

  it.each([
    ['with every customer', () => void (person.me = everythingBut())],
    ['limited, the customer scope off', () => answerFeatureFlags({ roles: true, 'roles-customer-scope': false })],
    ['not known yet whether limited', () => useFeatureFlagsStore.getState().reset()],
  ])('%s: can be cleared', async (_name, change) => {
    change();
    await mountWithPeople(<Form />);
    await openPicker(CUSTOMER);
    await act(async () => clearButton()?.click());
    expect(values()).toEqual({ customer: null, assignee: 'u-ann' });
  });
});

describe('Default Assignee', () => {
  const withoutPeople = () => void (person.me = everythingBut('USERS_AND_ROLES_VIEW', 'USERS_AND_ROLES_MANAGE'));
  /** The field's box: the avatar's initials. The name is the input's value. */
  const avatar = () => field(ASSIGNEE).closest('div.border')?.textContent;

  describe('without View on Users and roles', () => {
    beforeEach(withoutPeople);

    it('can be set to oneself, says why nobody else is there, and asks for nobody', async () => {
      await mountWithPeople(<Form assigneeId={null} />);
      const described = document.getElementById(field(ASSIGNEE).getAttribute('aria-describedby') ?? '');
      expect(described?.textContent).toBe(`${REASON} to assign someone else`);
      await openPicker(ASSIGNEE);
      expect(options().map(option => option.textContent)).toEqual(['SDAssign to me']);
      await pick('Assign to me');
      expect(values()).toEqual({ customer: 'own', assignee: 'u-me' });
      expect(field(ASSIGNEE).value).toBe('Sam Doe');
      expect(avatar()).toBe('SD');
      expect(asked).toEqual([]);
    });

    it('gives the reason in the list when someone else is typed', async () => {
      await mountWithPeople(<Form assigneeId={null} />);
      await openPicker(ASSIGNEE);
      await typeInto(field(ASSIGNEE), 'Ann');
      expect(options()).toEqual([]);
      expect(document.querySelector('[role="listbox"]')?.textContent).toBe(REASON);
    });

    it.each(['u-ann', COLON_DECODING_ID])("names the mailbox's assignee %s, and can clear them", async id => {
      await mountWithPeople(<Form mailbox={mailboxOf(id)} />);
      expect(field(ASSIGNEE).value).toBe('Ann Lee');
      expect(avatar()).toBe('AL');
      expect(values()).toEqual({ customer: 'own', assignee: id });
      await openPicker(ASSIGNEE);
      expect(options().map(option => option.textContent)).toEqual(['SDAssign to me']);
      await act(async () => clearButton()?.click());
      expect(values()).toEqual({ customer: 'own', assignee: null });
      expect(field(ASSIGNEE).value).toBe('');
      expect(avatar()).toBe('');
      expect(asked).toEqual([]);
    });

    it('never shows the id of a person the mailbox does not name', async () => {
      await mountWithPeople(<Form />);
      expect(field(ASSIGNEE).value).toBe('Hidden');
      expect(avatar()).toBe('H');
      expect(text()).not.toContain('u-ann');
    });
  });

  it.each([
    ['with the permission', () => void (person.me = everythingBut())],
    ['with roles off', () => (withoutPeople(), answerFeatureFlags({ roles: false }))],
  ])('lists and picks people %s', async (_state, arrange) => {
    arrange();
    await mountWithPeople(<Form mailbox={mailboxOf('u-ann')} />);
    expect(asked).toContain('useAssigneeOptionsQuery');
    expect(field(ASSIGNEE).value).toBe('Ann Lee');
    await openPicker(ASSIGNEE);
    expect(options()).toHaveLength(2);
    expect(text()).not.toContain(REASON);
    await pick('Sam Doe');
    expect(values()).toEqual({ customer: 'own', assignee: 'u-me' });
    expect(field(ASSIGNEE).value).toBe('Sam Doe');
    expect(avatar()).toBe('SD');
  });
});
