import { graphql, readInlineData } from 'react-relay';
import type { personAccess_invitation$key } from '@/__generated__/personAccess_invitation.graphql';
import type { personAccess_user$key } from '@/__generated__/personAccess_user.graphql';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { ALL_CUSTOMERS, type CustomersInWords, customersInWords } from '../../utils/access-words';

const userAccessFragment = graphql`
  fragment personAccess_user on User @inline {
    role {
      name
    }
    customers {
      all
      items {
        name
      }
    }
  }
`;

const invitationAccessFragment = graphql`
  fragment personAccess_invitation on Invitation @inline {
    role {
      name
    }
    customers {
      all
      items {
        name
      }
    }
  }
`;

/** The role and customers someone has, or gets with an invitation, in words. */
export interface PersonAccess extends CustomersInWords {
  role: string;
}

/**
 * To a person limited to some customers (`viewer`) the backend names only those of them somebody else has, and leaves
 * out the rest without saying so: none is none of theirs, not none at all.
 */
function inWords(
  customers: { readonly all: boolean; readonly items: ReadonlyArray<{ readonly name: string }> },
  viewer: CustomerLimit,
): CustomersInWords {
  if (customers.all) return ALL_CUSTOMERS;
  return customersInWords(
    customers.items.length,
    customers.items.map(({ name }) => name),
    viewer === 'limited' ? 'None of your customers' : undefined,
  );
}

/** A person's; null when the signed-in person may not see it: the backend then answers neither. */
export function userAccess(ref: personAccess_user$key, viewer: CustomerLimit): PersonAccess | null {
  const { role, customers } = readInlineData(userAccessFragment, ref);
  if (!customers) return null;
  return { role: role?.name ?? 'No role', ...inWords(customers, viewer) };
}

/** An invitation's: its role may be deleted before anyone accepts. */
export function invitationAccess(ref: personAccess_invitation$key, viewer: CustomerLimit): PersonAccess {
  const { role, customers } = readInlineData(invitationAccessFragment, ref);
  return { role: role?.name ?? 'Deleted role', ...inWords(customers, viewer) };
}
