import type { TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  DeviceLockState,
  DeviceWipeState,
  DiskEncryptionState,
  MdmDeviceAction,
  MdmDeviceEventType,
  MdmEnrollmentState,
  MdmProfileStatus,
} from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';

type TagVariant = NonNullable<TagProps['variant']>;

/**
 * What a device's MDM tag can say: its enrollment state, a lock or a pending wipe in its place, and two of the
 * frontend's own. APPLE_LATER is every Mac: Apple MDM is a later milestone. UNAVAILABLE is a Windows PC whose `mdm`
 * did not come: the contract gives every Windows PC one, so a null is a failed or unserved read, never "not managed".
 */
export const MdmDisplay = {
  ...MdmEnrollmentState,
  ...DeviceLockState,
  WIPE_PENDING: DeviceWipeState.WIPE_PENDING,
  APPLE_LATER: 'APPLE_LATER',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;
export type MdmDisplayKey = (typeof MdmDisplay)[keyof typeof MdmDisplay];

/** A tag, or plain text where `variant` is null. */
export interface MdmLabel {
  readonly label: string;
  readonly variant: TagVariant | null;
}

/**
 * A device's MDM state, in the Devices list and on its page. Figma (5368:167679) draws the states that need someone
 * as tags and the settled ones as plain text; the states it does not draw follow the same rule, in the prototype's
 * colours. MANAGED reads Enrolled, never Managed. NOT_IN_SCOPE and UNENROLLED have no design (UNENROLLED is the Apple
 * and Android removal), so they show nothing.
 */
const MDM_STATE = {
  [MdmDisplay.MANAGED]: { label: 'Enrolled', variant: null },
  [MdmDisplay.PENDING]: { label: 'Pending', variant: 'warning' },
  [MdmDisplay.LEAVING]: { label: 'Leaving', variant: 'warning' },
  [MdmDisplay.REMOVED]: { label: 'Removed', variant: null },
  [MdmDisplay.NOT_IN_SCOPE]: null,
  [MdmDisplay.NOT_SUPPORTED]: { label: 'Not supported', variant: null },
  [MdmDisplay.OTHER_MDM]: { label: 'Other MDM', variant: null },
  [MdmDisplay.UNENROLLED]: null,
  [MdmDisplay.WIPED]: { label: 'Wiped', variant: 'error' },
  [MdmDisplay.LOCK_PENDING]: { label: 'Lock pending', variant: 'warning' },
  [MdmDisplay.LOCKED]: { label: 'Locked', variant: 'error' },
  [MdmDisplay.UNLOCK_PENDING]: { label: 'Unlock pending', variant: 'warning' },
  [MdmDisplay.WIPE_PENDING]: { label: 'Wipe pending', variant: 'warning' },
  [MdmDisplay.APPLE_LATER]: { label: 'Not supported', variant: null },
  [MdmDisplay.UNAVAILABLE]: { label: 'MDM data unavailable', variant: null },
} satisfies Record<MdmDisplayKey, MdmLabel | null>;

/** For an `mdmDisplayState`: null when there is nothing to show, a grey tag with the value for one this build lacks. */
export function mdmStateLabel(display: string): MdmLabel | null {
  const known = presentationFor(MDM_STATE, display);
  return known === undefined ? { label: display, variant: 'grey' } : known;
}

/** BitLocker on the system drive. Tags on the Disk encryption page; the Security tab draws the label as text. */
const DISK_ENCRYPTION = {
  [DiskEncryptionState.ENCRYPTED]: { label: 'Encrypted', variant: 'success' },
  [DiskEncryptionState.ENCRYPTING]: { label: 'Encrypting', variant: 'warning' },
  [DiskEncryptionState.VERIFYING]: { label: 'Verifying', variant: 'warning' },
  [DiskEncryptionState.PENDING]: { label: 'Pending', variant: 'warning' },
  [DiskEncryptionState.FAILED]: { label: 'Failed', variant: 'error' },
  [DiskEncryptionState.NOT_REQUIRED]: { label: 'Not required', variant: 'grey' },
  [DiskEncryptionState.NOT_MANAGED]: { label: 'Not in MDM', variant: 'grey' },
} satisfies Record<DiskEncryptionState, { label: string; variant: TagVariant }>;

export function diskEncryptionTag(state: string): { label: string; variant: TagVariant } {
  return presentationFor(DISK_ENCRYPTION, state) ?? { label: state, variant: 'grey' };
}

/** A configuration profile on one PC: the MDM tab and the profile's page. */
const PROFILE_STATUS = {
  [MdmProfileStatus.VERIFIED]: { label: 'Verified', variant: 'success' },
  [MdmProfileStatus.VERIFYING]: { label: 'Verifying', variant: 'warning' },
  [MdmProfileStatus.PENDING]: { label: 'Pending', variant: 'warning' },
  [MdmProfileStatus.FAILED]: { label: 'Failed', variant: 'error' },
} satisfies Record<MdmProfileStatus, { label: string; variant: TagVariant }>;

export function mdmProfileStatusTag(status: string): { label: string; variant: TagVariant } {
  return presentationFor(PROFILE_STATUS, status) ?? { label: status, variant: 'grey' };
}

/**
 * A row of the MDM tab's History. Figma's wording where it draws the event, the prototype's otherwise, without the
 * prototype's explanations after " · ", which Figma drops from every event it draws. An event's `detail` (the BitLocker
 * error, a lock's message) is not part of it.
 */
const EVENTS = {
  [MdmDeviceEventType.ENROLLED]: 'Enrolled in MDM',
  [MdmDeviceEventType.UNENROLLED]: 'Unenrolled',
  [MdmDeviceEventType.REMOVED_FROM_MDM]: 'Removed from MDM',
  [MdmDeviceEventType.ADDED_TO_MDM]: 'Added back to MDM',
  [MdmDeviceEventType.RECOVERY_KEY_STORED]: 'BitLocker turned on, key stored',
  [MdmDeviceEventType.RECOVERY_KEY_VIEWED]: 'Recovery key viewed',
  [MdmDeviceEventType.ENCRYPTION_FAILED]: 'BitLocker failed',
  [MdmDeviceEventType.LOCK_SENT]: 'Lock sent',
  [MdmDeviceEventType.LOCKED]: 'Locked',
  [MdmDeviceEventType.UNLOCK_SENT]: 'Unlock sent',
  [MdmDeviceEventType.UNLOCKED]: 'Unlocked',
  [MdmDeviceEventType.WIPE_SENT]: 'Wipe sent',
  [MdmDeviceEventType.WIPED]: 'Wiped',
  [MdmDeviceEventType.WIPE_FAILED]: 'Wipe failed',
} satisfies Record<MdmDeviceEventType, string>;

/** The value itself for an event this build does not know. */
export function mdmEventLabel(type: string): string {
  return presentationFor(EVENTS, type) ?? type;
}

/** The device ⋯ menu, the banners and the Security tab. */
const ACTIONS = {
  [MdmDeviceAction.LOCK]: 'Lock Device',
  [MdmDeviceAction.UNLOCK]: 'Unlock Device',
  [MdmDeviceAction.WIPE]: 'Wipe Device',
  [MdmDeviceAction.REMOVE_FROM_MDM]: 'Remove from MDM',
  [MdmDeviceAction.ADD_TO_MDM]: 'Add to MDM',
  [MdmDeviceAction.VIEW_RECOVERY_KEY]: 'Show Recovery Key',
} satisfies Record<MdmDeviceAction, string>;

/** Undefined for an action this build cannot run, which the menu leaves out. */
export function mdmActionLabel(action: string): string | undefined {
  return presentationFor(ACTIONS, action);
}
