import { graphql, readInlineData } from 'react-relay';
import type { deviceMdmMenuFields_machine$key } from '@/__generated__/deviceMdmMenuFields_machine.graphql';
import type { MdmMenuSource } from './mdm-presentation';

/**
 * What the device menu's MDM group and the device page around it read. The menu's query spreads it, and so do the Lock
 * and Wipe answers, so the menu greys the action that was just sent from the store, without asking again.
 */
export const deviceMdmMenuFieldsFragment = graphql`
  fragment deviceMdmMenuFields_machine on Machine @inline {
    mdm {
      status
      notSupportedReason
      otherMdmName
      actions {
        action
        available
        unavailableReason
      }
    }
  }
`;

/** Null for a device with no MDM record, or one only the MDM tab has filled, whose query asks for no actions. */
export function readDeviceMdmMenu(ref: deviceMdmMenuFields_machine$key): MdmMenuSource | null {
  const { mdm } = readInlineData(deviceMdmMenuFieldsFragment, ref);
  if (!mdm?.actions) return null;
  // Field by field, not `mdm` itself: relay/unused-fields counts a field as read only where this file names it.
  return {
    status: mdm.status,
    notSupportedReason: mdm.notSupportedReason,
    otherMdmName: mdm.otherMdmName,
    actions: mdm.actions.map(({ action, available, unavailableReason }) => ({ action, available, unavailableReason })),
  };
}
