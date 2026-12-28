import { graphql, readInlineData } from 'react-relay';
import type { personOption_person$key } from '@/__generated__/personOption_person.graphql';
import { rawIdOfType } from '@/lib/relay-id';
import type { PersonOption } from './requester-form';

const personOptionFragment = graphql`
  fragment personOption_person on Profile @inline {
    id
    displayName
    email
    directoryAccounts {
      id
    }
    customers {
      organizationId
      name
    }
  }
`;

/**
 * A person as the requester list offers them (Figma 8.6): the name over the address, "Contact, sam@okafor-freight.com"
 * for a person with no directory account. The value is the RAW profile id, as a ticket's `requesterPerson.profileId`
 * and a prefill hold it, so the picked person is recognised wherever they came from.
 */
export function toPersonOption(ref: personOption_person$key): PersonOption {
  const person = readInlineData(personOptionFragment, ref);
  const isContact = person.directoryAccounts.length === 0;
  return {
    value: rawIdOfType('Profile', person.id),
    label: person.displayName,
    description: [isContact && 'Contact', person.email].filter(Boolean).join(', ') || undefined,
    customers: person.customers.map(({ organizationId, name }) => ({ organizationId, name })),
  };
}
