import { graphql, readInlineData } from 'react-relay';
import type {
  mdmDisplayState_machine$data,
  mdmDisplayState_machine$key,
} from '@/__generated__/mdmDisplayState_machine.graphql';
import { DeviceWipeState, MdmEnrollmentState, OsType } from '@/generated/schema-enums';
import { MdmDisplay } from './mdm-presentation';

/** What decides a device's MDM tag. Spread by every operation that draws one; `mdmDisplayStateOf` reads it. */
export const mdmDisplayStateFragment = graphql`
  fragment mdmDisplayState_machine on Machine @inline {
    osType
    mdm {
      state
      lock {
        state
      }
      wipe {
        state
      }
    }
  }
`;

export type MdmDisplayFields = Omit<mdmDisplayState_machine$data, ' $fragmentType'>;

/**
 * The tag a device shows, or null for a system with no MDM tag. Wiped comes before everything, then a pending wipe,
 * then a lock, then the enrollment state. Wiped keys on `state`, so a wipe left on a PC that came back cannot make it
 * read as wiped. A failed wipe has no tag: the device's banner says it.
 *
 * One of `MdmDisplay`, or a value this build does not know, from a newer backend.
 */
export function mdmDisplayState({ osType, mdm }: MdmDisplayFields): string | null {
  if (osType === OsType.MAC_OS) return MdmDisplay.APPLE_LATER;
  if (osType !== OsType.WINDOWS) return null;
  if (!mdm) return MdmDisplay.UNAVAILABLE;
  if (mdm.state === MdmEnrollmentState.WIPED) return MdmDisplay.WIPED;
  if (mdm.wipe?.state === DeviceWipeState.WIPE_PENDING) return MdmDisplay.WIPE_PENDING;
  return mdm.lock?.state ?? mdm.state;
}

export function mdmDisplayStateOf(ref: mdmDisplayState_machine$key): string | null {
  return mdmDisplayState(readInlineData(mdmDisplayStateFragment, ref));
}
