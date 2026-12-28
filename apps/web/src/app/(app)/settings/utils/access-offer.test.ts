import { describe, expect, it } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import type { GrantableAccess, GrantableRole } from '../hooks/use-grantable-access';
import { accessInput, accessOffer, chosenCustomers, sameChoice, withdrawnAccess } from './access-offer';
import { customersInWords, namesUnder } from './access-words';

const TECHNICIAN: GrantableRole = { id: 'TECHNICIAN', name: 'Technician', description: null, locked: false };
const ADMIN: GrantableRole = { id: 'ADMIN', name: 'Admin', description: null, locked: true };
const ACME = { value: 'org-acme', label: 'Acme' };
const GLOBEX = { value: 'org-globex', label: 'Globex' };
const INITECH = { value: 'org-initech', label: 'Initech' };

const every: GrantableAccess = { roles: [ADMIN, TECHNICIAN], everyCustomer: true, customers: [] };
const scoped: GrantableAccess = { roles: [ADMIN, TECHNICIAN], everyCustomer: false, customers: [ACME, GLOBEX] };

describe('what may be picked', () => {
  it.each([
    ['every customer, the scope on', every, true, [ADMIN, TECHNICIAN]],
    ['every customer, the scope off', every, false, [ADMIN, TECHNICIAN]],
    // A locked role always comes with every customer, which is more than they have.
    ['some customers: no locked role', scoped, true, [TECHNICIAN]],
    ['some customers, the scope off: a role would mean every customer', scoped, false, []],
    ['no customer to name with it', { ...scoped, customers: [] }, true, []],
  ])('%s', (_name, access, scopeOn, roles) => {
    expect(accessOffer(access, scopeOn)).toMatchObject({ roles, picksCustomers: scopeOn });
  });

  it('nothing picked is every customer, or all of their own for a person limited to some', () => {
    const choice = { role: TECHNICIAN, customers: null };
    expect(chosenCustomers(choice, accessOffer(every, true))).toBeNull();
    expect(chosenCustomers(choice, accessOffer(scoped, true))).toEqual([ACME, GLOBEX]);
  });
});

describe('what is sent', () => {
  const ids = (...customers: { value: string }[]) => ({
    all: false,
    ids: customers.map(({ value }) => toGlobalId('Organization', value)),
  });

  it.each([
    ['every customer names none', TECHNICIAN, null, accessOffer(every, true), undefined],
    ['some, by their global ids', TECHNICIAN, [GLOBEX, ACME], accessOffer(every, true), ids(GLOBEX, ACME)],
    ['none at all is said', TECHNICIAN, [], accessOffer(every, true), ids()],
    ['a locked role names none, whatever was picked before it', ADMIN, [ACME], accessOffer(every, true), undefined],
    ['the scope off names none', TECHNICIAN, [ACME], accessOffer(every, false), undefined],
    ['their own, for a person limited to some', TECHNICIAN, null, accessOffer(scoped, true), ids(ACME, GLOBEX)],
  ])('%s', (_name, role, customers, offer, expected) => {
    const input = accessInput(role, { role, customers }, offer);
    expect(input).toEqual(expected ? { roleId: role.id, customers: expected } : { roleId: role.id });
  });
});

describe('what was picked and may not be given', () => {
  it('a role', () => {
    const nightShift = { ...TECHNICIAN, id: 'role-7', name: 'Night shift' };
    expect(withdrawnAccess({ role: nightShift, customers: null }, accessOffer(every, true))).toEqual({
      role: 'You cannot give the role Night shift: pick another',
    });
  });

  it('a customer that is not theirs, by name', () => {
    const choice = { role: TECHNICIAN, customers: [ACME, INITECH] };
    expect(withdrawnAccess(choice, accessOffer(scoped, true))).toEqual({
      customers: 'Not among your customers: Initech',
    });
    expect(withdrawnAccess(choice, accessOffer(every, true))).toEqual({});
    expect(withdrawnAccess({ ...choice, customers: [ACME] }, accessOffer(scoped, true))).toEqual({});
  });
});

it.each([
  ['the same customers in another order', TECHNICIAN, [ACME, GLOBEX], TECHNICIAN, [GLOBEX, ACME], true],
  ['one more customer', TECHNICIAN, [ACME], TECHNICIAN, [ACME, GLOBEX], false],
  ['another customer', TECHNICIAN, [ACME], TECHNICIAN, [GLOBEX], false],
  ['every customer and none', TECHNICIAN, null, TECHNICIAN, [], false],
  ['every customer twice', TECHNICIAN, null, TECHNICIAN, null, true],
  ['another role', TECHNICIAN, null, ADMIN, null, false],
])('two choices that give the same: %s', (_name, role, customers, otherRole, otherCustomers, isSame) => {
  expect(sameChoice({ role, customers }, { role: otherRole, customers: otherCustomers })).toBe(isSame);
});

it.each([
  ['none', 0, [], 'No customers', undefined, 0],
  ['one, by name', 1, ['Acme'], 'Acme', undefined, 0],
  ['one whose name may not be read', 1, [], '1 customer', undefined, 1],
  ['several, in the order of their names', 3, ['Globex', 'Acme'], '3 customers', 'Acme, Globex', 1],
])('customers in words: %s', (_name, count, names, customers, under, unnamedCustomers) => {
  const words = customersInWords(count, names);
  expect(words).toMatchObject({ customers, unnamedCustomers });
  expect(namesUnder(words)).toBe(under);
});

it('none, in the words of a viewer who may not know of the others', () => {
  expect(customersInWords(0, [], 'None of your customers').customers).toBe('None of your customers');
  expect(customersInWords(2, [], 'None of your customers').customers).toBe('2 customers');
});
