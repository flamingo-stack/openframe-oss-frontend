import { toGlobalId } from '@/lib/relay-id';
import type { CustomerOption, GrantableAccess, GrantableRole } from '../hooks/use-grantable-access';

/** The role and customers picked in a form: for a new key, an invitation or a person. */
export interface AccessChoice {
  /** null: no role picked. What that stands for is the form's to say (a key then follows its owner). */
  role: GrantableRole | null;
  /** null: none picked, which is as many as the person may give: every customer, or all of their own. */
  customers: CustomerOption[] | null;
}

/** What may be picked: `GrantableAccess`, less what cannot be asked for. */
export interface AccessOffer extends GrantableAccess {
  /** The customer scope is on: a role may come with some customers only. */
  picksCustomers: boolean;
}

/**
 * A person limited to some customers has to name customers with a role, so they are offered none while the customer scope
 * is off (a role would mean every customer) or while they have no customer to name. Nor are they offered a role that is
 * locked: it always comes with every customer.
 */
export function accessOffer(access: GrantableAccess, scopeOn: boolean): AccessOffer {
  const canNameCustomers = scopeOn && access.customers.length > 0;
  const roles = access.everyCustomer ? access.roles : access.roles.filter(({ locked }) => canNameCustomers && !locked);
  return { ...access, roles, picksCustomers: scopeOn };
}

/** Whether customers are picked with this role: a locked one always has every customer. */
export function takesCustomers(choice: AccessChoice, offer: AccessOffer): boolean {
  return choice.role !== null && !choice.role.locked && offer.picksCustomers;
}

/** The customers this choice names, or null for every customer. */
export function chosenCustomers(choice: AccessChoice, offer: AccessOffer): CustomerOption[] | null {
  if (!takesCustomers(choice, offer)) return null;
  return choice.customers ?? (offer.everyCustomer ? null : offer.customers);
}

/** What was picked and may not be given (any more), by field: the person's access can change under the form. */
export function withdrawnAccess(choice: AccessChoice, offer: AccessOffer): { role?: string; customers?: string } {
  const { role } = choice;
  if (role && !offer.roles.some(({ id }) => id === role.id)) {
    return { role: `You cannot give the role ${role.name}: pick another` };
  }
  if (offer.everyCustomer) return {};
  const own = new Set(offer.customers.map(({ value }) => value));
  const gone = (chosenCustomers(choice, offer) ?? []).filter(({ value }) => !own.has(value));
  if (gone.length === 0) return {};
  return { customers: `Not among your customers: ${gone.map(({ label }) => label).join(', ')}` };
}

/** Two choices that give the same: the order the customers were picked in does not count. */
export function sameChoice(a: AccessChoice, b: AccessChoice): boolean {
  if (a.role?.id !== b.role?.id) return false;
  if (!a.customers || !b.customers) return a.customers === b.customers;
  const picked = new Set(a.customers.map(({ value }) => value));
  return picked.size === b.customers.length && b.customers.every(({ value }) => picked.has(value));
}

/** The choice as GraphQL takes it for a person or an invitation; no `customers` is every customer. */
export function accessInput(
  role: GrantableRole,
  choice: AccessChoice,
  offer: AccessOffer,
): { roleId: string; customers?: { all: false; ids: string[] } } {
  const customers = chosenCustomers(choice, offer);
  return {
    roleId: role.id,
    ...(customers && {
      customers: { all: false, ids: customers.map(({ value }) => toGlobalId('Organization', value)) },
    }),
  };
}
