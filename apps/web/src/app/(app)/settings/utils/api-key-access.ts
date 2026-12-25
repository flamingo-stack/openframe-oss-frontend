import type { MeAccess, MeCustomers } from '@/lib/access';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { rawIdOfType } from '@/lib/relay-id';
import type { ApiKeyRecord, NewApiKey } from '../hooks/use-api-keys';
import { type AccessChoice, type AccessOffer, chosenCustomers, withdrawnAccess } from './access-offer';
import { ALL_CUSTOMERS, type CustomersInWords, customersInWords } from './access-words';

/** The built-in roles as a key acts with them: an Owner's key acts as Admin, never as the Owner. */
const BUILT_IN_ROLE_NAMES: ReadonlyMap<string, string> = new Map([
  ['OWNER', 'Admin'],
  ['ADMIN', 'Admin'],
  ['TECHNICIAN', 'Technician'],
  ['READ_ONLY', 'Read-only'],
]);

export function isBuiltInRole(roleId: string): boolean {
  return BUILT_IN_ROLE_NAMES.has(roleId);
}

/** The role the signed-in person's keys act with when they follow it, or null without a role. */
export function ownKeyRoleName(me: MeAccess | null): string | null {
  if (!me?.role) return null;
  return BUILT_IN_ROLE_NAMES.get(me.role.id) ?? me.role.name;
}

/** The names the person may read, by the ids a key carries: custom role ids and raw organization ids. */
export interface AccessNames {
  roles: ReadonlyMap<string, string>;
  customers: ReadonlyMap<string, string>;
  /** Some of them are still read. */
  isLoading: boolean;
}

/** A key's role and customers, in words. */
export interface KeyAccessView extends CustomersInWords {
  role: string;
  /** The key has no role of its own: it acts as its owner does, whatever they become. */
  followsOwner: boolean;
  /** A name this key needs is still read; until then the words above do without it. */
  isNaming: boolean;
}

/** The customers a key names, by the names the person may read. */
function namedCustomers(organizationIds: readonly string[], names: AccessNames['customers']): CustomersInWords {
  return customersInWords(
    organizationIds.length,
    organizationIds.flatMap(id => names.get(id) ?? []),
  );
}

function ownCustomers(customers: MeCustomers | null | undefined, names: AccessNames['customers']): CustomersInWords {
  if (!customers) return { customers: EMPTY_VALUE, customerNames: [], unnamedCustomers: 0 };
  if (customers.all) return ALL_CUSTOMERS;
  const ids = customers.items.map(({ id }) => rawIdOfType('Organization', id));
  return namedCustomers(ids, names);
}

/**
 * What a key acts as. One with no role of its own follows its owner, the signed-in person (nobody sees another
 * person's keys). A name the person may not read is never replaced by an id.
 */
export function keyAccessView(
  { roleId, customers }: Pick<ApiKeyRecord, 'roleId' | 'customers'>,
  me: MeAccess | null,
  names: AccessNames,
): KeyAccessView {
  if (!roleId) {
    return {
      role: ownKeyRoleName(me) ?? EMPTY_VALUE,
      ...ownCustomers(me?.customers, names.customers),
      followsOwner: true,
      isNaming: false,
    };
  }
  const role = BUILT_IN_ROLE_NAMES.get(roleId) ?? names.roles.get(roleId);
  const every = !customers || customers.all;
  const scope = every ? ALL_CUSTOMERS : namedCustomers(customers.organizationIds ?? [], names.customers);
  return {
    role: role ?? 'Custom role',
    ...scope,
    followsOwner: false,
    isNaming: names.isLoading && (role === undefined || scope.unnamedCustomers > 0),
  };
}

/** The key's role, saying so when it is its owner's. */
export function keyRoleText({ role, followsOwner }: KeyAccessView): string {
  return followsOwner ? `${role} (follows yours)` : role;
}

/** Why a key cannot be created with this choice, by field; empty when it can. */
export function accessProblems(choice: AccessChoice, offer: AccessOffer): { role?: string; customers?: string } {
  const withdrawn = withdrawnAccess(choice, offer);
  if (withdrawn.role || withdrawn.customers) return withdrawn;
  return chosenCustomers(choice, offer)?.length === 0 ? { customers: 'Pick at least one customer' } : {};
}

/** The choice as the backend takes it. Neither key for one that follows its owner; no `customers` is every customer. */
export function accessRequest(
  choice: AccessChoice,
  offer: AccessOffer | null,
): Pick<NewApiKey, 'roleId' | 'customers'> {
  if (!choice.role) return {};
  const customers = offer && chosenCustomers(choice, offer);
  return {
    roleId: choice.role.id,
    ...(customers && { customers: { all: false, organizationIds: customers.map(({ value }) => value) } }),
  };
}
