import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CustomerAccess,
  customerAccessChange,
  readSeenCustomers,
  writeSeenCustomers,
} from './customer-access-change';

const of = (...ids: string[]): CustomerAccess => new Set(ids);

describe('customerAccessChange', () => {
  it.each<[string, CustomerAccess, CustomerAccess, 'lost' | 'gained' | null]>([
    ['the same customers in a new set', of('a', 'b'), of('b', 'a'), null],
    ['every customer twice', 'every', 'every', null],
    ['one more', of('a'), of('a', 'b'), 'gained'],
    ['every customer now', of('a'), 'every', 'gained'],
    ['one less', of('a', 'b'), of('a'), 'lost'],
    ['one swapped for another', of('a'), of('b'), 'lost'],
    ['no longer every customer', 'every', of('a'), 'lost'],
    ['none left', of('a'), of(), 'lost'],
  ])('%s', (_name, before, after, change) => {
    expect(customerAccessChange(before, after)).toBe(change);
  });
});

describe('the customers of the last visit', () => {
  beforeEach(() => window.localStorage.clear());

  it('are read back as they were written, and forgotten for a person with every customer', () => {
    expect(readSeenCustomers()).toBeNull();
    writeSeenCustomers(of('a', 'b'));
    expect(readSeenCustomers()).toEqual(new Set(['a', 'b']));
    writeSeenCustomers('every');
    expect(readSeenCustomers()).toBeNull();
    expect(window.localStorage).toHaveLength(0);
  });

  it('read as a first visit when what is stored is not a list, or there is no storage', () => {
    window.localStorage.setItem('customer-scope-seen', '{broken');
    expect(readSeenCustomers()).toBeNull();
    window.localStorage.setItem('customer-scope-seen', '{"a":1}');
    expect(readSeenCustomers()).toBeNull();

    const blocked = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readSeenCustomers()).toBeNull();
    blocked.mockRestore();
  });
});
