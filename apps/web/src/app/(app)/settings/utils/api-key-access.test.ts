import { describe, expect, it } from 'vitest';
import type { MeAccess } from '@/lib/access';
import { toGlobalId } from '@/lib/relay-id';
import type { GrantableAccess, GrantableRole } from '../hooks/use-grantable-access';
import {
  accessProblems,
  accessRequest,
  chosenCustomers,
  keyAccessOffer,
  keyAccessView,
  ownKeyRoleName,
  withdrawnAccess,
} from './api-key-access';

const TECHNICIAN: GrantableRole = { id: 'TECHNICIAN', name: 'Technician', locked: false };
const ADMIN: GrantableRole = { id: 'ADMIN', name: 'Admin', locked: true };
const ACME = { value: 'org-acme', label: 'Acme' };
const GLOBEX = { value: 'org-globex', label: 'Globex' };

const every: GrantableAccess = { roles: [ADMIN, TECHNICIAN], everyCustomer: true, customers: [] };
const scoped: GrantableAccess = { roles: [TECHNICIAN], everyCustomer: false, customers: [ACME, GLOBEX] };

const person = (over: Partial<MeAccess>) => ({ permissions: [], ...over }) as unknown as MeAccess;
const role = (id: string, name: string) => ({ id, name }) as NonNullable<MeAccess['role']>;
const customersOf = (...options: { value: string; label: string }[]) => ({
  all: false,
  items: options.map(({ value, label }) => ({ id: toGlobalId('Organization', value), name: label })),
});
const names = (over: Partial<Parameters<typeof keyAccessView>[2]> = {}) => ({
  roles: new Map([['role-7', 'Night shift']]),
  customers: new Map([
    ['org-globex', 'Globex'],
    ['org-acme', 'Acme'],
  ]),
  isLoading: false,
  ...over,
});

describe("a key's access in words", () => {
  it('no role of its own: its owner’s, whose key acts as Admin when they are the Owner', () => {
    const owner = person({ role: role('OWNER', 'Owner'), customers: { all: true, items: [] } });
    expect(ownKeyRoleName(owner)).toBe('Admin');
    expect(keyAccessView({ roleId: null, customers: null }, owner, names())).toMatchObject({
      role: 'Admin',
      customers: 'Every customer',
      followsOwner: true,
    });
  });

  it('follows a person limited to some customers: theirs by name', () => {
    const me = person({ role: role('role-7', 'Night shift'), customers: customersOf(GLOBEX, ACME) });
    expect(keyAccessView({}, me, names())).toMatchObject({
      role: 'Night shift',
      customers: '2 customers',
      customerNames: ['Acme', 'Globex'],
      unnamedCustomers: 0,
    });
  });

  it.each([
    ['one', ['org-acme'], 'Acme', ['Acme'], 0],
    ['several, by name', ['org-globex', 'org-acme'], '2 customers', ['Acme', 'Globex'], 0],
    ['one with no readable name', ['org-gone'], '1 customer', [], 1],
    ['some with no readable name', ['org-gone', 'org-acme'], '2 customers', ['Acme'], 1],
  ])('a role with customers of its own: %s', (_name, organizationIds, customers, customerNames, unnamedCustomers) => {
    expect(keyAccessView({ roleId: 'TECHNICIAN', customers: { all: false, organizationIds } }, null, names())).toEqual({
      role: 'Technician',
      customers,
      customerNames,
      unnamedCustomers,
      followsOwner: false,
      isNaming: false,
    });
  });

  it('a role with no customers named, or all of them, is every customer', () => {
    for (const customers of [null, undefined, { all: true, organizationIds: [] }]) {
      expect(keyAccessView({ roleId: 'READ_ONLY', customers }, null, names())).toMatchObject({
        role: 'Read-only',
        customers: 'Every customer',
      });
    }
  });

  it('a custom role: its name, or "Custom role" when it may not be read, never its id', () => {
    expect(keyAccessView({ roleId: 'role-7' }, null, names()).role).toBe('Night shift');
    expect(keyAccessView({ roleId: 'role-9' }, null, names())).toMatchObject({ role: 'Custom role', isNaming: false });
  });

  it('is naming only while a name this key needs is read', () => {
    const loading = names({ isLoading: true });
    expect(keyAccessView({ roleId: 'role-9' }, null, loading).isNaming).toBe(true);
    expect(keyAccessView({ roleId: 'role-7' }, null, loading).isNaming).toBe(false);
    const gone = { roleId: 'TECHNICIAN', customers: { all: false, organizationIds: ['org-gone'] } };
    expect(keyAccessView(gone, null, loading).isNaming).toBe(true);
    expect(keyAccessView({ roleId: null }, person({}), loading).isNaming).toBe(false);
  });
});

describe('what a new key may be given', () => {
  it('a person limited to some customers gets no role to give where customers cannot be named with it', () => {
    expect(keyAccessOffer(scoped, true).roles).toEqual([TECHNICIAN]);
    expect(keyAccessOffer(scoped, false).roles).toEqual([]);
    expect(keyAccessOffer({ ...scoped, customers: [] }, true).roles).toEqual([]);
    expect(keyAccessOffer(every, false).roles).toEqual([ADMIN, TECHNICIAN]);
  });

  it('nothing picked is every customer, or all of their own for a person limited to some', () => {
    const choice = { role: TECHNICIAN, customers: null };
    expect(chosenCustomers(choice, keyAccessOffer(every, true))).toBeNull();
    expect(chosenCustomers(choice, keyAccessOffer(scoped, true))).toEqual([ACME, GLOBEX]);
  });
});

describe('what is sent', () => {
  const offer = keyAccessOffer(every, true);

  it.each([
    ['a key that follows its owner', { role: null, customers: [ACME] }, offer, {}],
    ['a role with every customer', { role: TECHNICIAN, customers: null }, offer, { roleId: 'TECHNICIAN' }],
    [
      'a role with some',
      { role: TECHNICIAN, customers: [ACME] },
      offer,
      { roleId: 'TECHNICIAN', customers: { all: false, organizationIds: ['org-acme'] } },
    ],
    ['Admin, whatever was picked before it', { role: ADMIN, customers: [ACME] }, offer, { roleId: 'ADMIN' }],
    [
      'the customer scope off',
      { role: TECHNICIAN, customers: [ACME] },
      keyAccessOffer(every, false),
      { roleId: 'TECHNICIAN' },
    ],
    [
      'a person limited to some customers, nothing changed',
      { role: TECHNICIAN, customers: null },
      keyAccessOffer(scoped, true),
      { roleId: 'TECHNICIAN', customers: { all: false, organizationIds: ['org-acme', 'org-globex'] } },
    ],
    ['nothing read yet', { role: null, customers: null }, null, {}],
  ])('%s', (_name, choice, given, request) => {
    expect(accessRequest(choice, given)).toEqual(request);
  });
});

describe('what stops it', () => {
  const offer = keyAccessOffer(every, true);

  it('selected customers with none picked', () => {
    expect(accessProblems({ role: TECHNICIAN, customers: [] }, offer)).toEqual({
      customers: 'Pick at least one customer',
    });
    expect(accessProblems({ role: TECHNICIAN, customers: null }, offer)).toEqual({});
    // Neither counts where no customers are asked for.
    expect(accessProblems({ role: null, customers: [] }, offer)).toEqual({});
    expect(accessProblems({ role: ADMIN, customers: [] }, offer)).toEqual({});
  });

  it('a role or a customer the person may no longer give', () => {
    const nightShift = { id: 'role-7', name: 'Night shift', locked: false };
    expect(withdrawnAccess({ role: nightShift, customers: null }, offer).role).toContain('Night shift');
    expect(accessProblems({ role: nightShift, customers: null }, offer).role).toContain('Night shift');

    const initech = { value: 'org-initech', label: 'Initech' };
    const now = keyAccessOffer(scoped, true);
    expect(accessProblems({ role: TECHNICIAN, customers: [ACME, initech] }, now)).toEqual({
      customers: 'No longer among your customers: Initech',
    });
    expect(accessProblems({ role: TECHNICIAN, customers: [ACME] }, now)).toEqual({});
  });
});
