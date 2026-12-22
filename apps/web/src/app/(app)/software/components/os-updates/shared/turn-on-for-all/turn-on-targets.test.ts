import { describe, expect, it, vi } from 'vitest';
import { nothingToAddNote, turnOnSummary } from './turn-on-targets';

vi.mock('react-relay', () => ({ graphql: () => null, readInlineData: (_fragment: unknown, ref: unknown) => ref }));

describe('Turn On for All with no device to add', () => {
  it('does not claim auto-update for a tenant with no policy', () => {
    expect(nothingToAddNote(false, false)).not.toContain('already has auto-update');
  });

  it('says new devices will join when only the setting is off', () => {
    expect(nothingToAddNote(true, true)).toContain('New devices will join');
    expect(turnOnSummary([])).toBe('New devices join a policy by themselves.');
  });

  it('says every device has it when there is nothing left to do', () => {
    expect(nothingToAddNote(true, false)).toBe('Every device OpenFrame can manage already has auto-update.');
  });
});
