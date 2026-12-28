'use no memo';

/**
 * People looked up by an id alone, over a real Relay environment. Payloads carry a raw user id, and about one ObjectId in
 * 13 also reads as base64 with a colon inside, as a global id does: such an id must be asked for and matched as it is.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileAddedValue } from '@/app/(app)/monitoring/profiles/profile-added-value';
import type { Profile } from '@/app/(app)/monitoring/profiles/profile-record';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { toGlobalId } from '@/lib/relay-id';
import { COLON_DECODING_ID, GONE_ID, mountWithPeople } from './people-access.fixtures';
import { useUserStatusMap } from './use-user-status-map';
import { useUsersById } from './use-users-by-id';

vi.mock('@/app/hooks/use-permission-gate', async () => (await import('./permission-gate.fixtures')).rolesOff());
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('./relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});

beforeEach(stubLayoutApis);
afterEach(unmountAll);

/** The names found for the ids, by the raw id each is kept under. */
function Names({ ids }: { ids: string[] }) {
  const { users } = useUsersById(ids);
  return [...users].map(([id, user]) => `${id}: ${user.name}`).join(', ');
}

function Mark({ id }: { id: string }) {
  return useUserStatusMap([id]).isUserDeleted(id) ? 'deleted' : 'active';
}

const text = () => document.body.textContent;

describe.each([
  ['a raw id', (id: string) => id],
  ['a global id', (id: string) => toGlobalId('User', id)],
])('%s', (_kind, sent) => {
  it.each([
    ['u-ann', 'Ann Lee'],
    [COLON_DECODING_ID, 'Kai Novak'],
  ])('finds the person %s', async (id, name) => {
    await mountWithPeople(<Names ids={[sent(id)]} />);
    expect(text()).toBe(`${id}: ${name}`);
  });

  it.each([
    [COLON_DECODING_ID, 'active'],
    [GONE_ID, 'deleted'],
  ])('reads whether %s is deleted', async (id, mark) => {
    await mountWithPeople(<Mark id={sent(id)} />);
    expect(text()).toBe(mark);
  });

  it("names a profile's author", async () => {
    const profile = { createdBy: sent(COLON_DECODING_ID), createdAt: '2026-11-23T10:00:00Z' } as Profile;
    await mountWithPeople(<ProfileAddedValue profile={profile} />);
    expect(text()).toContain('by Kai Novak');
    expect(document.querySelector('a')?.getAttribute('href')).toContain(COLON_DECODING_ID);
  });
});
