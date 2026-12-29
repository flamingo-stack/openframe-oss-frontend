'use client';

import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import type { AccessChoice, AccessOffer } from '../utils/access-offer';
import { ownKeyRoleName } from '../utils/api-key-access';
import { GrantableAccessFields, type GrantableAccessFieldsProps } from './grantable-access-fields';

/** What the picked role means for the key, or why there is none to pick. */
function roleHelp(choice: AccessChoice, offer: AccessOffer | null, isOwner: boolean): string {
  if (choice.role) return 'The key keeps this role. It is disabled if your own access falls below it.';
  const follows = isOwner
    ? "The key follows your role and customers as they change. An Owner's key acts as Admin."
    : 'The key follows your role and customers as they change.';
  if (!offer || offer.roles.length > 0) return follows;
  return offer.everyCustomer
    ? `${follows} There is no other role you can give.`
    : `${follows} Your access is limited to some customers, and there is no other role you can give with them.`;
}

/**
 * The role and customers of a new key. Until the person names a role the key follows them, so a key can be created while
 * the roles are still read, and when reading them failed.
 */
export function ApiKeyAccessFields(props: Omit<GrantableAccessFieldsProps, 'noRole' | 'roleHelp' | 'customersHelp'>) {
  const { me } = useAuthSession();
  const ownRole = ownKeyRoleName(me);
  return (
    <GrantableAccessFields
      {...props}
      noRole={{ label: ownRole ? `Same as your role (${ownRole})` : 'Same as your role' }}
      roleHelp={roleHelp(props.choice, props.offer, me?.role?.id === 'OWNER')}
      customersHelp="A key limited to some customers cannot use Monitoring."
    />
  );
}
