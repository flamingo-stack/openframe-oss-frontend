/**
 * Logs › Access changes (F85): one line per change, with its actor. The action reads as today's log names it, the
 * actor is the technician by name or the sync / the move from the customer record, and the details say what the
 * action's keys carry (CONTRACT.md 0.12 §5).
 */

import { describe, expect, it, vi } from 'vitest';
import type { accessChangeRow_change$key } from '@/__generated__/accessChangeRow_change.graphql';

// The `graphql` tag needs the Relay transform; an @inline read hands back the record it was given.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));

import {
  accessChangeActionLabel,
  accessChangeActorLabel,
  accessChangeDetails,
  accessChangeTime,
  toAccessChangeRow,
} from './access-change-row';

const kv = (pairs: Record<string, string>) => Object.entries(pairs).map(([key, value]) => ({ key, value }));

function change(overrides: Record<string, unknown> = {}): accessChangeRow_change$key {
  return {
    id: 'ac-1',
    at: '2026-12-10T09:30:00Z',
    action: 'DIRECTORY_ACCOUNT_UNLINKED',
    actorType: 'TECHNICIAN',
    actor: { firstName: 'Kai', lastName: 'Novak', email: 'kai@msp.example' },
    person: { id: 'p-7' },
    personName: 'Priya Shah',
    customers: [{ name: 'Acme' }, { name: 'Globex' }],
    details: kv({ system: 'MICROSOFT_365', signInName: 'priya@acme.example', reason: 'HAND' }),
    ...overrides,
  } as unknown as accessChangeRow_change$key;
}

describe('toAccessChangeRow', () => {
  it('reads one change as a line: time, action, actor, person, customers and details', () => {
    const row = toAccessChangeRow(change());
    expect(row).toEqual({
      id: 'ac-1',
      at: '2026-12-10T09:30:00Z',
      actionLabel: 'Account unlinked',
      actorLabel: 'Kai Novak',
      personName: 'Priya Shah',
      personHref: '/users/details?id=p-7',
      customers: ['Acme', 'Globex'],
      details: 'Microsoft 365 · priya@acme.example (by a technician)',
    });
    expect(accessChangeTime(row)?.toISOString()).toBe('2026-12-10T09:30:00.000Z');
  });

  it('keeps the name of a person who is gone, with nothing to open', () => {
    const row = toAccessChangeRow(change({ action: 'CONTACT_REMOVED', person: null, details: [] }));
    expect(row.personName).toBe('Priya Shah');
    expect(row.personHref).toBeNull();
    expect(row.details).toBeNull();
  });

  it('reads a device change with no person: the name is empty and the device is in the details (t6)', () => {
    const row = toAccessChangeRow(
      change({
        action: 'DEVICE_SHARED_SET',
        person: null,
        personName: null,
        details: kv({ machineId: 'm-1', deviceName: 'NW-SCAN-01', previousUse: 'UNASSIGNED' }),
      }),
    );
    expect(row.actionLabel).toBe('Device marked shared');
    expect(row.personName).toBeNull();
    expect(row.personHref).toBeNull();
    expect(row.details).toBe('NW-SCAN-01 (nobody had decided)');
  });
});

describe('accessChangeActionLabel', () => {
  it("names each action as today's log does, and the moves to Users and Left out as the Users list does", () => {
    expect(accessChangeActionLabel('PROFILE_CREATED')).toBe('Profile created');
    expect(accessChangeActionLabel('DIRECTORY_ACCOUNT_LINKED')).toBe('Account linked');
    expect(accessChangeActionLabel('ACCOUNT_MARKED_AS_PERSON')).toBe('Account moved to Users');
    expect(accessChangeActionLabel('PROFILE_MARKED_NOT_A_PERSON')).toBe('Account moved to Left out');
    expect(accessChangeActionLabel('POSSIBLE_DUPLICATE_DISMISSED')).toBe('Possible duplicate dismissed');
    expect(accessChangeActionLabel('PROFILES_JOINED')).toBe('Profiles joined');
    expect(accessChangeActionLabel('DEVICE_PRIMARY_USER_SET')).toBe('Primary user set');
    expect(accessChangeActionLabel('DEVICE_PRIMARY_USER_CLEARED')).toBe('Primary user cleared');
    expect(accessChangeActionLabel('DEVICE_SPARE_SET')).toBe('Device marked spare');
    expect(accessChangeActionLabel('DEVICE_SHARED_SET')).toBe('Device marked shared');
  });

  it('shows an action this build does not know as its code', () => {
    expect(accessChangeActionLabel('PROFILES_SPLIT')).toBe('PROFILES_SPLIT');
  });
});

describe('accessChangeActorLabel', () => {
  it('names the technician, or their address when the name is empty', () => {
    expect(accessChangeActorLabel('TECHNICIAN', { firstName: 'Kai', lastName: null, email: 'k@x' })).toBe('Kai');
    expect(accessChangeActorLabel('TECHNICIAN', { firstName: null, lastName: null, email: 'k@x' })).toBe('k@x');
  });

  it('names the sync and the move from the customer record, which have no person', () => {
    expect(accessChangeActorLabel('SYNC', null)).toBe('Directory sync');
    expect(accessChangeActorLabel('MIGRATION', null)).toBe('Moved from the customer record');
  });
});

describe('accessChangeDetails', () => {
  it('says how a link was made', () => {
    const account = { system: 'GOOGLE_WORKSPACE', signInName: 'ann@globex.example' };
    expect(
      accessChangeDetails('DIRECTORY_ACCOUNT_LINKED', 'SYNC', kv({ ...account, evidence: 'VERIFIED_EMAIL' })),
    ).toBe('Google Workspace · ann@globex.example (verified address)');
    expect(accessChangeDetails('DIRECTORY_ACCOUNT_LINKED', 'SYNC', kv({ ...account, evidence: 'SYNC_CREATED' }))).toBe(
      'Google Workspace · ann@globex.example (created by the sync)',
    );
  });

  it('says why an account was unlinked: by a technician, or gone from the directory', () => {
    expect(accessChangeDetails('DIRECTORY_ACCOUNT_UNLINKED', 'SYNC', kv({ system: 'MICROSOFT_365' }))).toBe(
      'Microsoft 365 (account gone)',
    );
  });

  it('names the account a technician made a person', () => {
    expect(
      accessChangeDetails('ACCOUNT_MARKED_AS_PERSON', 'TECHNICIAN', kv({ system: 'MICROSOFT_365', signInName: 'a@b' })),
    ).toBe('Microsoft 365 · a@b');
  });

  it('names the changed fields of a profile', () => {
    expect(
      accessChangeDetails('PROFILE_UPDATED', 'TECHNICIAN', kv({ fields: 'displayName, jobTitle, organizationIds' })),
    ).toBe('Changed: name, title, customers');
  });

  it('names the other person of a pair kept apart, and the keys they agreed on', () => {
    expect(
      accessChangeDetails(
        'POSSIBLE_DUPLICATE_DISMISSED',
        'TECHNICIAN',
        kv({ otherProfileId: 'p-2', otherProfileName: 'Misha Nosan', reasons: 'PHONE_MATCH,NAME_MATCH' }),
      ),
    ).toBe('Not the same person as Misha Nosan (same name, same phone)');
  });

  it('names the profile a join folded into the person, and the hints the wizard matched them on', () => {
    expect(
      accessChangeDetails(
        'PROFILES_JOINED',
        'TECHNICIAN',
        kv({ foldedProfileId: 'p-2', foldedName: 'M. Nosan', reasons: 'SURNAME,PHONE' }),
      ),
    ).toBe('Joined with M. Nosan (same surname, same phone)');
    expect(accessChangeDetails('PROFILES_JOINED', 'TECHNICIAN', kv({}))).toBe('Joined with another profile');
  });

  it('says a contact was moved from the customer record, and nothing for one added by hand', () => {
    expect(accessChangeDetails('CONTACT_ADDED', 'MIGRATION', [])).toBe('Moved from the customer record');
    expect(accessChangeDetails('CONTACT_ADDED', 'TECHNICIAN', [])).toBeNull();
  });

  it('names the device a person was given, and the one they lost, which is a spare now (t6)', () => {
    const device = kv({ machineId: 'm-1', deviceName: 'NW-LT-0455' });
    expect(accessChangeDetails('DEVICE_PRIMARY_USER_SET', 'TECHNICIAN', device)).toBe('Device: NW-LT-0455');
    expect(accessChangeDetails('DEVICE_PRIMARY_USER_CLEARED', 'TECHNICIAN', device)).toBe('NW-LT-0455 is a spare now');
  });

  it('names the device marked spare or shared and what it was before, never as raw keys (t6)', () => {
    const was = (previousUse: string) => kv({ machineId: 'm-1', deviceName: 'NW-LT-0502', previousUse });
    expect(accessChangeDetails('DEVICE_SPARE_SET', 'TECHNICIAN', was('SHARED'))).toBe('NW-LT-0502 (was shared)');
    expect(accessChangeDetails('DEVICE_SHARED_SET', 'TECHNICIAN', was('SPARE'))).toBe('NW-LT-0502 (was spare)');
    expect(accessChangeDetails('DEVICE_SPARE_SET', 'TECHNICIAN', was('UNASSIGNED'))).toBe(
      'NW-LT-0502 (nobody had decided)',
    );
    // A previous use this build does not know, or none: the device alone, and its id when the name is missing.
    expect(accessChangeDetails('DEVICE_SPARE_SET', 'TECHNICIAN', was('RETIRED'))).toBe('NW-LT-0502');
    expect(accessChangeDetails('DEVICE_SHARED_SET', 'TECHNICIAN', kv({ machineId: 'm-9' }))).toBe('m-9');
  });

  it('lists every key of an action this build does not know', () => {
    expect(accessChangeDetails('PROFILES_SPLIT', 'TECHNICIAN', kv({ connectionId: 'c-1', externalKey: 'k' }))).toBe(
      'connectionId: c-1 · externalKey: k',
    );
  });
});
