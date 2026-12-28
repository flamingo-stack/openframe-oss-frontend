import { graphql, readInlineData } from 'react-relay';
import type {
  devicePrimaryUserFields_machine$data,
  devicePrimaryUserFields_machine$key,
} from '@/__generated__/devicePrimaryUserFields_machine.graphql';
import { liveSystems } from '@/app/(app)/users/components/link-accounts/join-texts';
import { primaryUserSourceLabel, technicianName } from '@/app/(app)/users/utils/primary-user-presentation';
import { PrimaryUserSource } from '@/generated/schema-enums';
import type { Instant } from '@/lib/graphql-scalars';

/**
 * Who a device is for, as its page draws it. The page's query spreads it, and so do the answers of the three mutations
 * that change it, so the card and the header menu redraw from the store, without asking again.
 */
export const devicePrimaryUserFieldsFragment = graphql`
  fragment devicePrimaryUserFields_machine on Machine @inline {
    use
    primaryUser {
      source
      setAt
      setBy {
        firstName
        lastName
        email
      }
      person {
        id
        displayName
        linkedAccounts {
          id
          system
          state
        }
      }
    }
  }
`;

export interface DevicePrimaryUser {
  /** `MachineUse`; a plain string, as a newer backend can answer with a value this build does not know. */
  use: string;
  /** Null when nobody is the primary user, and when `use` says somebody is but the answer does not name them. */
  person: { id: string; name: string } | null;
  /** The technician, else the directory by its name ("Microsoft 365"), else where the choice came from. */
  addedBy: string | null;
  /** The directory gives no time. */
  addedOn: Instant | null;
}

/**
 * The directory that named the person, when it can be told: the API does not say which one it was, so only while they
 * have a live account in just one (it names a user through a live account only).
 */
function namingDirectory({
  linkedAccounts,
}: NonNullable<devicePrimaryUserFields_machine$data['primaryUser']>['person']) {
  // Unread when another operation put this person on the device and does not select the accounts (a ticket's device).
  const systems = liveSystems({ linkedAccounts: linkedAccounts ?? [] });
  return systems.length === 1 ? systems[0] : null;
}

export function readDevicePrimaryUser(ref: devicePrimaryUserFields_machine$key): DevicePrimaryUser {
  const { use, primaryUser } = readInlineData(devicePrimaryUserFieldsFragment, ref);
  if (!primaryUser) return { use, person: null, addedBy: null, addedOn: null };
  const { person, setBy, source, setAt } = primaryUser;
  const directory = source === PrimaryUserSource.DIRECTORY ? namingDirectory(person) : null;
  return {
    use,
    person: { id: person.id, name: person.displayName },
    addedBy: technicianName(setBy) ?? directory ?? primaryUserSourceLabel(source),
    addedOn: setAt ?? null,
  };
}
