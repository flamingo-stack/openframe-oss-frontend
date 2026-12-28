/** Who kept a pair as two first (17tkuw6hqk3; Figma "IAM 20261225" 10.1), from the synced profile's access changes. */

import { describe, expect, it, vi } from 'vitest';
import type { readDuplicateDecisionQuery$data } from '@/__generated__/readDuplicateDecisionQuery.graphql';

vi.mock('react-relay', () => ({ graphql: () => ({}), fetchQuery: vi.fn() }));

import { duplicateDecisionText } from './read-duplicate-decision';

const KAI = { firstName: 'Kai', lastName: 'Novak', email: 'kai@msp.test' };
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000 - 1000).toISOString();

const row = (action: string, otherProfileId: string, minutes: number, actor: object | null = KAI) => ({
  node: { action, at: minutesAgo(minutes), actor, details: [{ key: 'otherProfileId', value: otherProfileId }] },
});
const changes = (...edges: ReturnType<typeof row>[]) =>
  ({ accessChanges: { edges } }) as unknown as readDuplicateDecisionQuery$data;

describe('duplicateDecisionText', () => {
  it('names who dismissed this very pair, and when', () => {
    const data = changes(
      row('PROFILE_UPDATED', 'p-hand', 0),
      row('POSSIBLE_DUPLICATE_DISMISSED', 'p-another', 1, { ...KAI, firstName: 'Ana' }),
      row('POSSIBLE_DUPLICATE_DISMISSED', 'p-hand', 5),
    );
    expect(duplicateDecisionText(data, 'p-hand')).toBe('Kai Novak decided 5m ago that these are two different people.');
  });

  it('reads as one sentence for a decision of this minute', () => {
    expect(duplicateDecisionText(changes(row('POSSIBLE_DUPLICATE_DISMISSED', 'p-hand', 0)), 'p-hand')).toBe(
      'Kai Novak decided just now that these are two different people.',
    );
  });

  it('names a technician with no name by address, and one who is gone as someone', () => {
    const by = (actor: object | null) =>
      duplicateDecisionText(changes(row('POSSIBLE_DUPLICATE_DISMISSED', 'p-hand', 2, actor)), 'p-hand');
    expect(by({ firstName: null, lastName: null, email: 'kai@msp.test' })).toMatch(/^kai@msp\.test decided 2m ago/);
    expect(by(null)).toMatch(/^Someone decided 2m ago/);
  });

  it('is absent when no row says it: the pair was joined instead', () => {
    expect(duplicateDecisionText(changes(row('PROFILES_JOINED', 'p-hand', 1)), 'p-hand')).toBeNull();
    expect(duplicateDecisionText(changes(), 'p-hand')).toBeNull();
  });
});
