/**
 * A possible duplicate as its card reads it (CONTRACT.md 0.12 §1): the keys that agree (address, name, phone), the
 * profile from the directory and the one made by hand, each with where it comes from.
 */

import { describe, expect, it, vi } from 'vitest';
import type { possibleDuplicatePair_pair$key } from '@/__generated__/possibleDuplicatePair_pair.graphql';

vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));

import { formatCount } from '@/lib/format-number';
import { asInstant } from '@/lib/graphql-scalars';
import { duplicateProfileOrigin, duplicatesCountLabel, toDuplicatePair } from './possible-duplicate-pair';

const synced = {
  id: 'p-1',
  displayName: 'Misha Nosan',
  jobTitle: 'Engineer',
  email: 'misha@contoso.example',
  createdBy: 'SYNC',
  createdAt: asInstant('2026-09-02T10:00:00Z'),
  linkedAccounts: [{ system: 'MICROSOFT_365', state: 'ACTIVE' }],
} as const;
const contact = {
  id: 'p-2',
  displayName: 'Misha Nosan',
  jobTitle: null,
  email: 'misha.vendor@example.com',
  createdBy: 'HAND',
  createdAt: asInstant('2026-12-01T10:00:00Z'),
  linkedAccounts: [],
} as const;

describe('toDuplicatePair', () => {
  it('reads the keys that agree, address first, and both profiles with a link to each', () => {
    const pair = toDuplicatePair({
      id: 'dup-1',
      reasons: ['PHONE_MATCH', 'NAME_MATCH'],
      syncedProfile: synced,
      handMadeProfile: contact,
    } as unknown as possibleDuplicatePair_pair$key);
    expect(pair.id).toBe('dup-1');
    expect(pair.reasons).toBe('Same name · Same phone');
    expect(pair.synced).toMatchObject({
      id: 'p-1',
      name: 'Misha Nosan',
      line: 'Engineer · misha@contoso.example',
      href: '/users/details?id=p-1',
    });
    expect(pair.synced.origin).toMatch(/^Synced from Microsoft 365 · /);
    expect(pair.handMade).toMatchObject({ line: 'misha.vendor@example.com', origin: 'Added by hand · Contact' });
  });

  it('opens Join in the Link accounts wizard, from the synced profile with the one made by hand', () => {
    const pair = toDuplicatePair({
      id: 'dup-1',
      reasons: ['NAME_MATCH'],
      syncedProfile: synced,
      handMadeProfile: contact,
    } as unknown as possibleDuplicatePair_pair$key);
    expect(pair.joinHref).toBe('/users/link?id=p-1&with=p-2');
  });

  it('names the address match', () => {
    const pair = toDuplicatePair({
      id: 'dup-2',
      reasons: ['ADDRESS_MATCH'],
      syncedProfile: synced,
      handMadeProfile: contact,
    } as unknown as possibleDuplicatePair_pair$key);
    expect(pair.reasons).toBe('Same email address');
  });
});

describe('duplicateProfileOrigin', () => {
  it('says a person whose every link was unlinked by hand is one', () => {
    expect(
      duplicateProfileOrigin({ ...synced, linkedAccounts: [{ system: 'MICROSOFT_365', state: 'UNLINKED' }] }),
    ).toBe('Accounts unlinked by hand');
  });

  it('says how a contact was made, in the words of the Link accounts wizard', () => {
    expect(duplicateProfileOrigin({ ...contact, createdBy: 'MIGRATION' })).toBe(
      'Moved from the customer record · Contact',
    );
    expect(duplicateProfileOrigin({ ...contact, createdBy: 'TECHNICIAN_DECISION' })).toBe(
      'Made from a Left out account · Contact',
    );
  });
});

describe('duplicatesCountLabel', () => {
  it('counts the pairs', () => {
    expect(duplicatesCountLabel(1)).toBe('1 pair of a profile from the directory and one made by hand');
    expect(duplicatesCountLabel(2)).toBe('2 pairs of a profile from the directory and one made by hand');
    expect(duplicatesCountLabel(1200)).toBe(
      `${formatCount(1200)} pairs of a profile from the directory and one made by hand`,
    );
  });
});
