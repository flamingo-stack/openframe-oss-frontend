/**
 * Who an incident's assignee pickers list, by View on Users and roles (RBAC, CU-17tkuw6b73x), over the real gates and a
 * real Relay environment: without it no refused read is sent, the assignee the incident carries is still named beside
 * the picker, and the picker gives the incident to oneself and says why nobody else is there.
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import { asked, mountWithPeople, settle } from '@/app/hooks/people-access.fixtures';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
const sent = vi.hoisted(() => vi.fn());
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return {
    ...(await withArtifacts(await importOriginal<object>())),
    useMutation: () => [sent, false],
  };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast }),
}));

import { IncidentAssignee } from './components/incident-assignee';
import { IncidentGroupAssignee } from './groups/incident-group-assignee';

const REASON = 'Needs View on Users and roles';
const withoutPeople = () => void (person.me = everythingBut('USERS_AND_ROLES_VIEW', 'USERS_AND_ROLES_MANAGE'));
const INCIDENT = { id: 'i-1', title: 'Disk full', assignee: { id: 'u-ann', name: 'Ann Lee', deleted: false } };

beforeEach(() => {
  stubLayoutApis();
  Element.prototype.scrollIntoView ??= () => undefined;
  person.me = everythingBut();
  answerFeatureFlags({ roles: true });
  sent.mockClear();
  toast.mockClear();
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

const text = () => document.body.textContent ?? '';
const picker = () => document.querySelector<HTMLButtonElement>('button[aria-label="Change assignee"]');
async function readReason() {
  await act(async () => picker()?.closest<HTMLElement>('span[tabindex="0"]')?.focus());
  await settle(400);
}

/** Opens the menu as a mouse does: it opens on the press, not on the click. */
const openMenu = async () => {
  await act(async () => {
    picker()?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
  });
  await settle();
};
const row = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent?.startsWith(label));
const press = async (target: HTMLElement | null | undefined) => {
  await act(async () => target?.click());
  await settle();
};

describe.each([
  ['an incident', IncidentAssignee, 'assignInsight'],
  ['an incident group', IncidentGroupAssignee, 'assignInsightGroup'],
])('the picker of %s', (_name, Picker, mutation) => {
  const ui = <Picker incident={INCIDENT as never} />;

  it('gives it to oneself by name, and asks for nobody, without View on Users and roles', async () => {
    withoutPeople();
    await mountWithPeople(ui);
    expect(text()).toContain('Ann Lee');
    await openMenu();
    expect(row('Assign to someone else')?.textContent).toContain(REASON);
    expect(row('Assign to someone else')?.getAttribute('aria-disabled')).toBe('true');
    await press(row('Assign to me'));
    const { variables, onCompleted } = sent.mock.calls[0][0];
    expect(variables.input).toEqual({ id: 'i-1', assigneeId: 'u-me' });
    act(() => onCompleted({ [mutation]: { id: 'i-1' } }, null));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: '"Disk full" is now with Sam Doe.' }));
    expect(asked).toEqual([]);
  });

  it("gives one's own back", async () => {
    withoutPeople();
    await mountWithPeople(<Picker incident={{ ...INCIDENT, assignee: { id: 'u-me', name: 'Sam Doe' } } as never} />);
    await openMenu();
    expect(row('Assign to me')).toBeUndefined();
    await press(row('Unassign me'));
    expect(sent.mock.calls[0][0].variables.input).toEqual({ id: 'i-1' });
  });

  it('opens nothing while the incident is being read', async () => {
    withoutPeople();
    await mountWithPeople(<Picker />);
    await openMenu();
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(document.querySelector('fieldset[disabled]')).toBeNull();
  });

  it('gives the Manage reason first to someone who lacks both', async () => {
    person.me = everythingBut('USERS_AND_ROLES_VIEW', 'USERS_AND_ROLES_MANAGE', 'INCIDENTS_MANAGE');
    await mountWithPeople(ui);
    await readReason();
    expect(text()).toContain('Needs Manage on Incidents');
    expect(text()).not.toContain(REASON);
  });

  it('asks for nobody and gives no reason while the role is being read', async () => {
    withoutPeople();
    useFeatureFlagsStore.getState().reset();
    await mountWithPeople(ui);
    expect(asked).toEqual([]);
    expect(picker()?.matches(':disabled')).toBe(false);
  });

  it.each([
    ['with the permission', () => {}],
    ['with roles off', () => (withoutPeople(), answerFeatureFlags({ roles: false }))],
  ])('lists the people %s', async (_state, arrange) => {
    arrange();
    await mountWithPeople(ui);
    expect(asked).toContain('useAssigneeOptionsQuery');
    await act(async () => picker()?.click());
    await settle();
    expect(text()).toContain('Sam Doe');
  });
});
