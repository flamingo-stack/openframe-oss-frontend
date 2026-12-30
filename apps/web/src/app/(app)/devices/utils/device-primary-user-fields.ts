import { graphql, readInlineData } from 'react-relay';
import type { devicePrimaryUserFields_machine$key } from '@/__generated__/devicePrimaryUserFields_machine.graphql';
import { primaryUserSourceLabel, technicianName } from '@/app/(app)/users/utils/primary-user-presentation';
import { linkedSystemName } from '@/app/(app)/users/utils/profile-presentation';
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
      }
    }
    directorySources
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

export function readDevicePrimaryUser(ref: devicePrimaryUserFields_machine$key): DevicePrimaryUser {
  const { use, primaryUser, directorySources } = readInlineData(devicePrimaryUserFieldsFragment, ref);
  if (!primaryUser) return { use, person: null, addedBy: null, addedOn: null };
  const { person, setBy, source, setAt } = primaryUser;
  // A directory's choice comes from the directories that know the device, so with one of them it is that one.
  const isNamedByOneDirectory = source === PrimaryUserSource.DIRECTORY && directorySources.length === 1;
  const directory = isNamedByOneDirectory ? linkedSystemName(directorySources[0]) : null;
  return {
    use,
    person: { id: person.id, name: person.displayName },
    addedBy: technicianName(setBy) ?? directory ?? primaryUserSourceLabel(source),
    addedOn: setAt ?? null,
  };
}
