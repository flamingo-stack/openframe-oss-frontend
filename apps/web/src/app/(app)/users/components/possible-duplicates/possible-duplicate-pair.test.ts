/**
 * A possible duplicate as the page reads it (CONTRACT.md 0.12 §1; Figma "IAM" 2.1, 2.2): what the two profiles share,
 * who they are, and the banner's words.
 */

import { describe, expect, it, vi } from 'vitest';
import type { possibleDuplicatePair_pair$key } from '@/__generated__/possibleDuplicatePair_pair.graphql';

vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));

import { DuplicateReason, LinkedAccountState, LinkedSystem } from '@/generated/schema-enums';
import { formatCount } from '@/lib/format-number';
import { asInstant } from '@/lib/graphql-scalars';
import { duplicatesCountText, duplicatesDirectory, toDuplicatePair, whatMatches } from './possible-duplicate-pair';

describe('whatMatches', () => {
  it('names what the two share as one phrase, address first, whatever order the API gives', () => {
    expect(whatMatches([DuplicateReason.ADDRESS_MATCH])).toBe('Address');
    expect(whatMatches([DuplicateReason.PHONE_MATCH, DuplicateReason.NAME_MATCH])).toBe('Name and phone');
    expect(whatMatches([DuplicateReason.PHONE_MATCH, DuplicateReason.NAME_MATCH, DuplicateReason.ADDRESS_MATCH])).toBe(
      'Address, name and phone',
    );
  });

  it('keeps a key this build does not know, and is empty for none', () => {
    expect(whatMatches(['DEVICE_MATCH', DuplicateReason.NAME_MATCH])).toBe('Name and DEVICE_MATCH');
    expect(whatMatches([])).toBe('');
  });
});

describe('toDuplicatePair', () => {
  it('reads both profiles, what matches and when the pair was found', () => {
    const foundAt = asInstant('2026-12-20T10:00:00Z');
    const pair = toDuplicatePair({
      id: 'dup-1',
      reasons: ['ADDRESS_MATCH'],
      createdAt: foundAt,
      syncedProfile: {
        id: 'p-1',
        displayName: 'Dana Reyes',
        email: 'dana@northwind.test',
        linkedAccounts: [{ system: LinkedSystem.GOOGLE_WORKSPACE, state: LinkedAccountState.ACTIVE }],
      },
      handMadeProfile: { id: 'p-2', displayName: 'D. Reyes', email: null },
    } as unknown as possibleDuplicatePair_pair$key);
    expect(pair).toEqual({
      id: 'dup-1',
      synced: { id: 'p-1', name: 'Dana Reyes', email: 'dana@northwind.test' },
      directory: 'Google Workspace',
      handMade: { id: 'p-2', name: 'D. Reyes', email: null },
      matches: 'Address',
      foundAt,
    });
  });
});

describe('duplicatesCountText', () => {
  it('counts the pairs at the customer, and leaves the customer out while its name is read', () => {
    expect(duplicatesCountText(1, 'Northwind Logistics')).toBe('1 possible duplicate at Northwind Logistics');
    expect(duplicatesCountText(1200, 'Northwind Logistics')).toBe(
      `${formatCount(1200)} possible duplicates at Northwind Logistics`,
    );
    expect(duplicatesCountText(2, undefined)).toBe('2 possible duplicates');
  });
});

describe('duplicatesDirectory', () => {
  it('names the directory only when it is one for every pair', () => {
    expect(duplicatesDirectory([['Microsoft 365'], ['Microsoft 365']], true)).toBe('Microsoft 365');
    expect(duplicatesDirectory([['Microsoft 365'], ['Google Workspace']], true)).toBe('a directory');
    expect(duplicatesDirectory([[], []], true)).toBe('a directory');
  });

  it('claims nothing about pairs it did not read', () => {
    expect(duplicatesDirectory([['Microsoft 365']], false)).toBe('a directory');
  });
});
