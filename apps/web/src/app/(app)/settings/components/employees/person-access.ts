import { graphql, readInlineData } from 'react-relay';
import type { personAccess_invitation$key } from '@/__generated__/personAccess_invitation.graphql';
import type { personAccess_user$key } from '@/__generated__/personAccess_user.graphql';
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

function inWords(customers: {
  readonly all: boolean;
  readonly items: ReadonlyArray<{ readonly name: string }>;
}): CustomersInWords {
  if (customers.all) return ALL_CUSTOMERS;
  return customersInWords(
    customers.items.length,
    customers.items.map(({ name }) => name),
  );
}

/** A person's; null when the signed-in person may not see it: the backend then answers neither. */
export function userAccess(ref: personAccess_user$key): PersonAccess | null {
  const { role, customers } = readInlineData(userAccessFragment, ref);
  if (!customers) return null;
  return { role: role?.name ?? 'No role', ...inWords(customers) };
}

/** An invitation's: its role may be deleted before anyone accepts. */
export function invitationAccess(ref: personAccess_invitation$key): PersonAccess {
  const { role, customers } = readInlineData(invitationAccessFragment, ref);
  return { role: role?.name ?? 'Deleted role', ...inWords(customers) };
}
