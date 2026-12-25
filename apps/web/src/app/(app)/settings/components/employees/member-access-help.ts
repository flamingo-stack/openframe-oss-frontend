import type { AccessChoice, AccessOffer } from '../../utils/access-offer';

/**
 * What the picked role gives a person. `losesLimit`: they are limited to some customers now, which a role given while
 * customers cannot be picked would lift.
 */
export function memberRoleHelp(
  { role }: AccessChoice,
  offer: AccessOffer | null,
  losesLimit = false,
): string | undefined {
  if (!offer) return undefined;
  if (offer.roles.length === 0) return 'There is no role you can give.';
  if (!role) return undefined;
  const description = role.description?.trim();
  const customers = customersNote(role.locked, offer.picksCustomers, losesLimit);
  if (!description || !customers) return description || customers;
  // A description is written by hand, often with no full stop.
  return `${description}${/[.!?…]$/.test(description) ? '' : '.'} ${customers}`;
}

function customersNote(isLocked: boolean, picksCustomers: boolean, losesLimit: boolean): string | undefined {
  if (picksCustomers) return isLocked ? 'This role always has every customer.' : undefined;
  return losesLimit ? 'Customers cannot be picked in this workspace now: saving gives every customer.' : undefined;
}

/** What naming customers means for a person. */
export function memberCustomersHelp({ customers }: AccessChoice): string {
  return customers?.length === 0
    ? 'With no customers they can sign in but see no customer data until someone adds customers.'
    : 'A person limited to some customers cannot use Monitoring.';
}
