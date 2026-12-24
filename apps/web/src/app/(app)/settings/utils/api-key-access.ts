import type { MeAccess, MeCustomers } from '@/lib/access';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { pluralize } from '@/lib/pluralize';
import { rawIdOfType } from '@/lib/relay-id';
import type { ApiKeyRecord, NewApiKey } from '../hooks/use-api-keys';
import type { CustomerOption, GrantableAccess, GrantableRole } from '../hooks/use-grantable-access';

export const EVERY_CUSTOMER = 'Every customer';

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
export interface KeyAccessView {
  role: string;
  /** "Every customer", the one customer's name, or how many there are. */
  customers: string;
  /** The customers by name, where there is a name to show. Empty for every customer. */
  customerNames: string[];
  /** How many more customers there are, whose names the person may not read. */
  unnamedCustomers: number;
  /** The key has no role of its own: it acts as its owner does, whatever they become. */
  followsOwner: boolean;
  /** A name this key needs is still read; until then the words above do without it. */
  isNaming: boolean;
}

function customersInWords(organizationIds: readonly string[], names: AccessNames['customers']) {
  const customerNames = organizationIds.flatMap(id => names.get(id) ?? []).sort((a, b) => a.localeCompare(b));
  const [only] = customerNames;
  const count = organizationIds.length;
  return {
    customers: count === 1 && only ? only : count === 0 ? 'No customers' : pluralize(count, 'customer'),
    customerNames,
    unnamedCustomers: count - customerNames.length,
  };
}

const ALL_CUSTOMERS = { customers: EVERY_CUSTOMER, customerNames: [], unnamedCustomers: 0 };

function ownCustomers(customers: MeCustomers | null | undefined, names: AccessNames['customers']) {
  if (!customers) return { customers: EMPTY_VALUE, customerNames: [], unnamedCustomers: 0 };
  if (customers.all) return ALL_CUSTOMERS;
  const ids = customers.items.map(({ id }) => rawIdOfType('Organization', id));
  return customersInWords(ids, names);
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
  const scope = every ? ALL_CUSTOMERS : customersInWords(customers.organizationIds ?? [], names.customers);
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

/** The role and customers picked for a new key. */
export interface KeyAccessChoice {
  /** null: none of its own, the key follows its owner. */
  role: GrantableRole | null;
  /** null: none picked, which is as many as the person may give: every customer, or all of their own. */
  customers: CustomerOption[] | null;
}

/** What a new key may be given: `GrantableAccess`, less what cannot be asked for. */
export interface KeyAccessOffer extends GrantableAccess {
  /** The customer scope is on: a key with a role of its own may name customers. */
  picksCustomers: boolean;
}

/**
 * A person limited to some customers has to name customers with a role, so they are offered none while the customer scope
 * is off (a role would mean every customer) or while they have no customer to name.
 */
export function keyAccessOffer(access: GrantableAccess, scopeOn: boolean): KeyAccessOffer {
  const canNameCustomers = scopeOn && access.customers.length > 0;
  return {
    ...access,
    roles: access.everyCustomer || canNameCustomers ? access.roles : [],
    picksCustomers: scopeOn,
  };
}

/** The customers this choice names, or null for every customer. */
export function chosenCustomers(choice: KeyAccessChoice, offer: KeyAccessOffer): CustomerOption[] | null {
  if (!choice.role || choice.role.locked || !offer.picksCustomers) return null;
  return choice.customers ?? (offer.everyCustomer ? null : offer.customers);
}

/** What was picked and may not be given any more, by field: the person's access changed under the form. */
export function withdrawnAccess(choice: KeyAccessChoice, offer: KeyAccessOffer): { role?: string; customers?: string } {
  const { role } = choice;
  if (role && !offer.roles.some(({ id }) => id === role.id)) {
    return { role: `You can no longer give the role ${role.name}: pick another` };
  }
  if (offer.everyCustomer) return {};
  const own = new Set(offer.customers.map(({ value }) => value));
  const gone = (chosenCustomers(choice, offer) ?? []).filter(({ value }) => !own.has(value));
  if (gone.length === 0) return {};
  return { customers: `No longer among your customers: ${gone.map(({ label }) => label).join(', ')}` };
}

/** Why this choice cannot be sent, by field; empty when it can. */
export function accessProblems(choice: KeyAccessChoice, offer: KeyAccessOffer): { role?: string; customers?: string } {
  const withdrawn = withdrawnAccess(choice, offer);
  if (withdrawn.role || withdrawn.customers) return withdrawn;
  return chosenCustomers(choice, offer)?.length === 0 ? { customers: 'Pick at least one customer' } : {};
}

/** The choice as the backend takes it. Neither key for one that follows its owner; no `customers` is every customer. */
export function accessRequest(
  choice: KeyAccessChoice,
  offer: KeyAccessOffer | null,
): Pick<NewApiKey, 'roleId' | 'customers'> {
  if (!choice.role) return {};
  const customers = offer && chosenCustomers(choice, offer);
  return {
    roleId: choice.role.id,
    ...(customers && { customers: { all: false, organizationIds: customers.map(({ value }) => value) } }),
  };
}
