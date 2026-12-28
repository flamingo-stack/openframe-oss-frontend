import { graphql, readInlineData } from 'react-relay';
import type { devicePrimaryUserFields_machine$key } from '@/__generated__/devicePrimaryUserFields_machine.graphql';
import { primaryUserSourceLabel, technicianName } from '@/app/(app)/users/utils/primary-user-presentation';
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
  }
`;

export interface DevicePrimaryUser {
  /** `MachineUse`; a plain string, as a newer backend can answer with a value this build does not know. */
  use: string;
  /** Null when nobody is the primary user, and when `use` says somebody is but the answer does not name them. */
  person: { id: string; name: string } | null;
  /** The technician, else where the choice came from ("From the directory"). */
  addedBy: string | null;
  /** The directory gives no time. */
  addedOn: Instant | null;
}

export function readDevicePrimaryUser(ref: devicePrimaryUserFields_machine$key): DevicePrimaryUser {
  const { use, primaryUser } = readInlineData(devicePrimaryUserFieldsFragment, ref);
  if (!primaryUser) return { use, person: null, addedBy: null, addedOn: null };
  const { person, setBy, source, setAt } = primaryUser;
  return {
    use,
    person: { id: person.id, name: person.displayName },
    addedBy: technicianName(setBy) ?? primaryUserSourceLabel(source),
    addedOn: setAt ?? null,
  };
}
