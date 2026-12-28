/**
 * Who an incident's assignee pickers list, by View on Users and roles (RBAC, CU-17tkuw6b73x), over the real gates and a
 * real Relay environment: without it no refused read is sent, the picker is disabled with the reason, and the assignee
 * the incident carries is still named beside it.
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
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});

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

describe.each([
  ['an incident', <IncidentAssignee key="i" incident={INCIDENT as never} />],
  ['an incident group', <IncidentGroupAssignee key="g" incident={INCIDENT as never} />],
])('the picker of %s', (_name, ui) => {
  it('is disabled with the reason beside the name, and asks for nobody, without View on Users and roles', async () => {
    withoutPeople();
    await mountWithPeople(ui);
    expect(picker()?.matches(':disabled')).toBe(true);
    expect(text()).toContain('Ann Lee');
    await readReason();
    expect(text()).toContain(REASON);
    expect(asked).toEqual([]);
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
