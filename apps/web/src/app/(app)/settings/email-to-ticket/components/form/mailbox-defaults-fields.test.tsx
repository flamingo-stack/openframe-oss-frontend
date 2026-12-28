'use no memo';

/**
 * Default Customer of a mailbox (CU-17tkuw6b742), over the real gates: with none, the mailbox takes the emails of every
 * customer, so a person limited to some of them may pick another of theirs but has no way to clear it.
 */

import { act } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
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
const PEOPLE = vi.hoisted(() => [{ label: 'Ann Lee', value: 'ann' }]);
const CUSTOMERS = vi.hoisted(() => [
  { label: 'Acme', value: 'own' },
  { label: 'Globex', value: 'other-own' },
]);
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({ options: CUSTOMERS, isLoading: false }),
}));
vi.mock('@/app/(app)/tickets/hooks/use-assignee-options', () => ({
  useAssigneeOptions: () => ({ options: PEOPLE, isLoading: false, onSearchChange: () => undefined }),
}));
vi.mock('@/app/(app)/tickets/statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({ data: undefined, isLoading: false }),
}));

import { MailboxDefaultsFields } from './mailbox-defaults-fields';

function Form() {
  const form = useForm<MailboxSettingsFormData>({
    defaultValues: { defaultOrganizationId: 'own', defaultAssigneeId: 'ann' } as MailboxSettingsFormData,
  });
  const [customer, assignee] = useWatch({
    control: form.control,
    name: ['defaultOrganizationId', 'defaultAssigneeId'],
  });
  return (
    <>
      <MailboxDefaultsFields control={form.control} setValue={form.setValue} />
      <output>{JSON.stringify({ customer, assignee })}</output>
    </>
  );
}
const values = () => JSON.parse(document.querySelector('output')?.textContent ?? '{}');

const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 20))));
/** Opens the picker of a field, where its clear button is drawn. */
async function openPicker(index: number) {
  const input = document.querySelectorAll<HTMLInputElement>('input')[index];
  await act(async () => {
    input.focus();
    input.click();
  });
  await settle();
}
const clearButton = () => document.querySelector<HTMLButtonElement>('button[aria-label="Clear all"]');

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
    mount(<Form />);
    await openPicker(0);
    expect(clearButton()).toBeNull();
    const other = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(o =>
      o.textContent?.includes('Globex'),
    );
    await act(async () => other?.click());
    expect(values()).toEqual({ customer: 'other-own', assignee: 'ann' });
  });

  it('limited: the assignee is still theirs to clear', async () => {
    mount(<Form />);
    await openPicker(2);
    await act(async () => clearButton()?.click());
    expect(values()).toEqual({ customer: 'own', assignee: null });
  });

  it.each([
    ['with every customer', () => void (person.me = everythingBut())],
    ['limited, the customer scope off', () => answerFeatureFlags({ roles: true, 'roles-customer-scope': false })],
    ['not known yet whether limited', () => useFeatureFlagsStore.getState().reset()],
  ])('%s: can be cleared', async (_name, change) => {
    change();
    mount(<Form />);
    await openPicker(0);
    await act(async () => clearButton()?.click());
    expect(values()).toEqual({ customer: null, assignee: 'ann' });
  });
});
