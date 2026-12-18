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
});

describe('accessChangeActionLabel', () => {
  it("names each action as today's log does", () => {
    expect(accessChangeActionLabel('PROFILE_CREATED')).toBe('Profile created');
    expect(accessChangeActionLabel('DIRECTORY_ACCOUNT_LINKED')).toBe('Account linked');
    expect(accessChangeActionLabel('ACCOUNT_MARKED_AS_PERSON')).toBe('Account marked as a person');
    expect(accessChangeActionLabel('PROFILE_MARKED_NOT_A_PERSON')).toBe('Profile marked not a person');
    expect(accessChangeActionLabel('POSSIBLE_DUPLICATE_DISMISSED')).toBe('Possible duplicate dismissed');
    expect(accessChangeActionLabel('PROFILES_JOINED')).toBe('Profiles joined');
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
    ).toBe('Joined with M. Nosan (same surname, same phone number)');
    expect(accessChangeDetails('PROFILES_JOINED', 'TECHNICIAN', kv({}))).toBe('Joined with another profile');
  });

  it('says a contact was moved from the customer record, and nothing for one added by hand', () => {
    expect(accessChangeDetails('CONTACT_ADDED', 'MIGRATION', [])).toBe('Moved from the customer record');
    expect(accessChangeDetails('CONTACT_ADDED', 'TECHNICIAN', [])).toBeNull();
  });

  it('lists every key of an action this build does not know', () => {
    expect(accessChangeDetails('PROFILES_SPLIT', 'TECHNICIAN', kv({ connectionId: 'c-1', externalKey: 'k' }))).toBe(
      'connectionId: c-1 · externalKey: k',
    );
  });
});
