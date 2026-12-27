import { describe, expect, it } from 'vitest';
import { heldReason, holdersInWords, inAList, whoHasTheRole } from './role-words';

const holders = (users: number, invitations = 0, apiKeys = 0) => ({ users, invitations, apiKeys });

describe('who holds a role', () => {
  it('names only the kinds there are', () => {
    expect(holdersInWords(holders(2, 1, 3))).toEqual(['2 people', '1 open invitation', '3 API keys']);
    expect(holdersInWords(holders(0, 2))).toEqual(['2 open invitations']);
    expect(holdersInWords(holders(0))).toEqual([]);
  });

  it('is a sentence', () => {
    expect(whoHasTheRole(holders(2, 1, 1))).toBe('2 people, 1 open invitation and 1 API key have this role');
    expect(whoHasTheRole(holders(1))).toBe('1 person has this role');
    expect(whoHasTheRole(holders(0))).toBe('Nobody has this role yet');
  });

  it('is why it cannot be deleted', () => {
    expect(heldReason(holders(1))).toBe('Held by 1 person. Change its role first.');
    expect(heldReason(holders(0, 0, 2))).toBe('Held by 2 API keys. Change their role first.');
    expect(heldReason(holders(0))).toBeUndefined();
  });

  it('lists with "and" before the last', () => {
    expect([inAList([]), inAList(['a']), inAList(['a', 'b']), inAList(['a', 'b', 'c'])]).toEqual([
      '',
      'a',
      'a and b',
      'a, b and c',
    ]);
  });
});
