/**
 * The Default Assignee of the tickets a rule opens, for a person without View on Users and roles (RBAC,
 * CU-17tkuw6b73x), over the real gates and a real Relay environment. The rule carries only their id: the field and the
 * profile's page call them by the own name or "Hidden", never by the id and never "Unassigned", and ask for nobody.
 */

import { act, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import { asked, COLON_DECODING_ID, mountWithPeople, settle } from '@/app/hooks/people-access.fixtures';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { toGlobalId } from '@/lib/relay-id';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('@/app/(app)/tickets/statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({ data: { snapshot: [] }, isPending: false, isError: false }),
}));

import { ProfileMetadata } from './profile-metadata';
import type { Profile } from './profile-record';
import { ProfileTicketFields } from './profile-ticket-fields';

const REASON = 'Needs View on Users and roles';
const withoutPeople = () => void (person.me = everythingBut('USERS_AND_ROLES_VIEW', 'USERS_AND_ROLES_MANAGE'));
/** Who sees today's names and lists. */
const LISTING: [string, () => void][] = [
  ['with the permission', () => {}],
  ['with roles off', () => (withoutPeople(), answerFeatureFlags({ roles: false }))],
];
const ANN = toGlobalId('User', 'u-ann');
const SELF = toGlobalId('User', 'u-me');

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
const press = async (target: HTMLElement | null) => {
  await act(async () => {
    target?.focus();
    target?.click();
  });
  await settle();
};

describe('Default Assignee of a rule', () => {
  function Fields({ assigneeId, disabled }: { assigneeId: string | null; disabled?: boolean }) {
    const [rule, setRule] = useState({ ticketStatusId: null as string | null, ticketAssigneeId: assigneeId });
    return (
      <>
        <ProfileTicketFields rule={rule} onChange={setRule} disabled={disabled} />
        <output>{rule.ticketAssigneeId ?? 'nobody'}</output>
      </>
    );
  }
  const field = () => document.querySelector<HTMLInputElement>('input');
  const saved = () => document.querySelector('output')?.textContent;

  it.each([
    ['someone else', ANN, 'Hidden'],
    ['oneself', SELF, 'Sam Doe'],
  ])('names %s without the permission, keeps them, and can clear them', async (_who, id, name) => {
    withoutPeople();
    await mountWithPeople(<Fields assigneeId={id} />);
    expect(field()?.value).toBe(name);
    expect(saved()).toBe(id);
    await press(field());
    expect(text()).toContain(REASON);
    await press(document.querySelector<HTMLElement>('button[aria-label="Clear all"]'));
    expect(saved()).toBe('nobody');
    expect(asked).toEqual([]);
  });

  it('stays closed where its host disabled it', async () => {
    withoutPeople();
    await mountWithPeople(<Fields assigneeId={ANN} disabled />);
    expect(field()?.disabled).toBe(true);
    await press(field());
    expect(text()).not.toContain(REASON);
  });

  it('asks for nobody and gives no reason while the role is being read', async () => {
    withoutPeople();
    useFeatureFlagsStore.getState().reset();
    await mountWithPeople(<Fields assigneeId={ANN} />);
    await press(field());
    expect(text()).not.toMatch(/No options|Needs View/);
    expect(saved()).toBe(ANN);
    expect(asked).toEqual([]);
  });

  it.each(LISTING)('lists the people %s', async (_state, arrange) => {
    arrange();
    await mountWithPeople(<Fields assigneeId={ANN} />);
    expect(field()?.value).toBe('Ann Lee');
    await press(field());
    expect(text()).toContain('Sam Doe');
    expect(text()).not.toContain(REASON);
  });
});

describe("the profile page's Ticket line", () => {
  const profile = (ticketAssigneeId: string | null) =>
    ({
      createdBy: 'u-ann',
      createdAt: '2026-12-01T10:00:00Z',
      payload: '',
      locUris: [],
      incidentRule: {
        createIncident: true,
        createTicket: true,
        severity: 'MEDIUM',
        ticketStatusId: null,
        ticketAssigneeId,
      },
    }) as unknown as Profile;

  it.each([
    ['someone else', ANN, 'Hidden'],
    ['oneself', SELF, 'Sam Doe'],
  ])('names %s without the permission, not "Unassigned"', async (_who, id, name) => {
    withoutPeople();
    await mountWithPeople(<ProfileMetadata profile={profile(id)} />);
    expect(text()).toContain(`On · ${name}`);
    expect(text()).not.toContain('Unassigned');
    expect(asked).toEqual([]);
  });

  it('names an assignee whose raw id reads as a global id', async () => {
    await mountWithPeople(<ProfileMetadata profile={profile(COLON_DECODING_ID)} />);
    expect(text()).toContain('On · Kai Novak');
  });

  it('still says "Unassigned" about a rule with no assignee', async () => {
    withoutPeople();
    await mountWithPeople(<ProfileMetadata profile={profile(null)} />);
    expect(text()).toContain('On · Unassigned');
  });

  it('says nothing about the assignee until the role is read', async () => {
    withoutPeople();
    useFeatureFlagsStore.getState().reset();
    await mountWithPeople(<ProfileMetadata profile={profile(ANN)} />);
    expect(text()).not.toContain('Unassigned');
    expect(text()).not.toContain('Hidden');
    expect(asked).toEqual([]);
  });

  it.each(LISTING)('names the assignee and the author %s', async (_state, arrange) => {
    arrange();
    await mountWithPeople(<ProfileMetadata profile={profile(ANN)} />);
    expect(text()).toContain('On · Ann Lee');
    expect(text()).toContain('by Ann Lee');
  });
});
