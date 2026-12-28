import {
  BitLockerProtector,
  DiskEncryptionState,
  MdmActionUnavailableReason,
  MdmDeviceAction,
  MdmNotSupportedReason,
  MdmStatus,
} from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';

// Copy from Figma section 5582:182526. The device's state is read from `DeviceMdm.status`, the one value the backend
// derives from the enrollment state, the lock and the wipe, never from those three. LEAVING and REMOVED have no
// design: Windows removal leaves Phase 1 (oss-lib #3365), so they draw nothing and the menu never offers
// REMOVE_FROM_MDM or ADD_TO_MDM. No menu frame draws View Recovery Key: its label, place and captions are
// CU-17tkuw6hwwx's.

const LOCKED_CAPTION = "Commands can't reach a locked device.";
const WIPED_CAPTION = "Can't reach a wiped device.";
const NO_KEY_CAPTION = 'OpenFrame has no recovery key for this device.';
const WIPED_KEY_CAPTION = 'No longer available after a wipe.';

/**
 * The MDM card's value on the MDM tab, plain text. A lock or wipe that is only sent still reads Enrolled: its banner
 * carries it. Null where the tab has no card: the enrolling, enrollment-failed and not-supported empty states, and the
 * statuses with no design.
 */
const CARD_STATUS = {
  [MdmStatus.ENROLLED]: 'Enrolled',
  [MdmStatus.LOCK_PENDING]: 'Enrolled',
  [MdmStatus.WIPE_PENDING]: 'Enrolled',
  [MdmStatus.LOCKED]: 'Locked',
  [MdmStatus.WIPED]: 'Wiped',
  [MdmStatus.PENDING]: null,
  [MdmStatus.ENROLLMENT_FAILED]: null,
  [MdmStatus.NOT_SUPPORTED]: null,
  [MdmStatus.OTHER_MDM]: null,
  [MdmStatus.LEAVING]: null,
  [MdmStatus.REMOVED]: null,
} satisfies Record<MdmStatus, string | null>;

/** The value itself for a status this build does not know. */
export function mdmCardStatus(status: string): string | null {
  const known = presentationFor(CARD_STATUS, status);
  return known === undefined ? status : known;
}

/** What `DeviceMdm.actions` and the fields beside it give the menu and the device page around it. */
export interface MdmMenuSource {
  readonly status: string | null | undefined;
  readonly notSupportedReason: string | null | undefined;
  readonly otherMdmName?: string | null;
  readonly actions: ReadonlyArray<{
    readonly action: string;
    readonly available: boolean;
    readonly unavailableReason?: string | null;
  }>;
}

/** The actions whose dialog opens on the click. View Recovery Key's opens once the key is there. */
export type MdmDialogKind = typeof MdmDeviceAction.LOCK | typeof MdmDeviceAction.UNLOCK | typeof MdmDeviceAction.WIPE;

export interface MdmMenuItem {
  readonly action: MdmDialogKind | typeof MdmDeviceAction.VIEW_RECOVERY_KEY;
  readonly label: string;
  readonly disabled: boolean;
  /** Why it is greyed, under the label. Absent where the design draws no reason. */
  readonly description?: string;
}

const MENU_LABEL = {
  [MdmDeviceAction.LOCK]: 'Lock Device',
  [MdmDeviceAction.UNLOCK]: 'How to Unlock',
  [MdmDeviceAction.VIEW_RECOVERY_KEY]: 'View Recovery Key',
  [MdmDeviceAction.WIPE]: 'Wipe Device',
} satisfies Record<MdmMenuItem['action'], string>;

/**
 * ACTION_PENDING reads by what is pending and which item it greys. Wipe stays enabled under a pending lock in the
 * design, so that pair has no copy.
 */
function pendingCaption(action: MdmMenuItem['action'], status: string | null | undefined, deviceName: string) {
  if (status === MdmStatus.WIPE_PENDING) {
    return action === MdmDeviceAction.WIPE
      ? 'Already sent. It resets at its next check-in.'
      : `${deviceName} is about to be wiped.`;
  }
  if (status === MdmStatus.LOCK_PENDING && action === MdmDeviceAction.LOCK) {
    return `Already sent. ${deviceName} locks when it's online.`;
  }
  return undefined;
}

/**
 * NOT_IN_MDM has no copy: Windows Server reads its own, and Home, Other MDM and enrolling are not drawn. The frame
 * breaks NOT_ENCRYPTED's line after "BitLocker."; the lib's menu description collapses the break until it renders one.
 * For VIEW_RECOVERY_KEY the backend sends NOT_ENCRYPTED whenever OpenFrame holds no key, an encrypted PC included.
 */
const UNAVAILABLE_CAPTION = {
  [MdmActionUnavailableReason.NOT_ENCRYPTED]: action =>
    action === MdmDeviceAction.VIEW_RECOVERY_KEY
      ? NO_KEY_CAPTION
      : "Lock needs BitLocker.\nThis device isn't encrypted yet.",
  [MdmActionUnavailableReason.LOCKED]: () => LOCKED_CAPTION,
  [MdmActionUnavailableReason.WIPED]: action =>
    action === MdmDeviceAction.VIEW_RECOVERY_KEY ? WIPED_KEY_CAPTION : WIPED_CAPTION,
  [MdmActionUnavailableReason.ACTION_PENDING]: pendingCaption,
  [MdmActionUnavailableReason.NOT_IN_MDM]: () => undefined,
} satisfies Record<
  MdmActionUnavailableReason,
  (action: MdmMenuItem['action'], status: string | null | undefined, deviceName: string) => string | undefined
>;

function unavailableCaption(
  action: MdmMenuItem['action'],
  reason: string | null | undefined,
  { status, notSupportedReason }: MdmMenuSource,
  deviceName: string,
): string | undefined {
  if (status === MdmStatus.NOT_SUPPORTED && notSupportedReason === MdmNotSupportedReason.WINDOWS_SERVER) {
    return 'Not available on Windows Server.';
  }
  return presentationFor(UNAVAILABLE_CAPTION, reason)?.(action, status, deviceName);
}

/**
 * The device menu's MDM group: Lock Device, or How to Unlock in its place while unlocking is available, then View
 * Recovery Key, then Wipe Device. Remove and add are not menu items. Empty when `actions` has none of them (every
 * system but Windows), which leaves out the group and its separator.
 */
export function mdmMenuItems(source: MdmMenuSource, deviceName: string): MdmMenuItem[] {
  const entryFor = (action: MdmMenuItem['action']) => source.actions.find(entry => entry.action === action);
  const lockSlot = entryFor(MdmDeviceAction.UNLOCK)?.available ? MdmDeviceAction.UNLOCK : MdmDeviceAction.LOCK;
  return [lockSlot, MdmDeviceAction.VIEW_RECOVERY_KEY, MdmDeviceAction.WIPE].flatMap(action => {
    const entry = entryFor(action);
    if (!entry) return [];
    return [
      {
        action,
        label: MENU_LABEL[action],
        disabled: !entry.available,
        description: entry.available
          ? undefined
          : unavailableCaption(action, entry.unavailableReason, source, deviceName),
      },
    ];
  });
}

/**
 * Why the agent's commands (Remote Shell, Remote Control, Manage Files, Run Script, Reboot Device) are greyed: no
 * command reaches a PC on the BitLocker recovery screen or a wiped one. No contract field says so. Null while they
 * run; a lock or wipe that is only sent leaves them alone. Edit and Delete Device always stay.
 */
export function mdmCommandsBlockedReason(status: string | null | undefined): string | null {
  if (status === MdmStatus.LOCKED) return LOCKED_CAPTION;
  if (status === MdmStatus.WIPED) return WIPED_CAPTION;
  return null;
}

/** Whether the PC is in OpenFrame's MDM, which it then leaves when its agent uninstalls. A wiped PC already left it. */
const IN_MDM = {
  [MdmStatus.ENROLLED]: true,
  [MdmStatus.LOCK_PENDING]: true,
  [MdmStatus.LOCKED]: true,
  [MdmStatus.WIPE_PENDING]: true,
  [MdmStatus.WIPED]: false,
  [MdmStatus.PENDING]: false,
  [MdmStatus.ENROLLMENT_FAILED]: false,
  [MdmStatus.NOT_SUPPORTED]: false,
  [MdmStatus.OTHER_MDM]: false,
  [MdmStatus.LEAVING]: false,
  [MdmStatus.REMOVED]: false,
} satisfies Record<MdmStatus, boolean>;

export type DeviceDeletion = 'DELETE' | 'FORCE_DELETE';

/**
 * What the Delete Device and Force Delete confirmations add for a Windows PC (CU-17tkuw6gwrn), or null. Leaving MDM is
 * Delete Device's: Force Delete does not wait for the agent, which is what takes the PC out. Both drop the recovery
 * key, whatever the MDM status; VIEW_RECOVERY_KEY is available while OpenFrame holds one and the PC is not wiped. With
 * a wipe on its way nothing is promised about the PC's data or its drive.
 */
export function mdmDeletionWarning(
  { status, actions }: Pick<MdmMenuSource, 'status' | 'actions'>,
  deletion: DeviceDeletion,
): string | null {
  const leavesMdm = deletion === 'DELETE' && presentationFor(IN_MDM, status) === true;
  const canViewKey = actions.some(entry => entry.action === MdmDeviceAction.VIEW_RECOVERY_KEY && entry.available);
  const wipeSent = status === MdmStatus.WIPE_PENDING;

  const keyDeleted = 'BitLocker recovery key is deleted from OpenFrame.';
  const sentences: string[] = [];
  if (leavesMdm) sentences.push('The PC also leaves MDM.');
  if (leavesMdm && !wipeSent) {
    sentences.push(canViewKey ? `Its data isn't erased, but its ${keyDeleted}` : "Its data isn't erased.");
  } else if (canViewKey) {
    sentences.push(`Its ${keyDeleted}`);
  }
  if (canViewKey) sentences.push(wipeSent ? 'Save the key first.' : 'Save the key first: the drive stays encrypted.');
  return sentences.length > 0 ? sentences.join(' ') : null;
}

/** What both confirmations say instead when the PC's MDM state could not be read. */
export const MDM_UNREAD_DELETION_WARNING =
  "OpenFrame couldn't check whether it holds this PC's BitLocker recovery key. If it does, the key is deleted too.";

/** An empty state of the MDM tab. */
export interface MdmNotice {
  readonly title: string;
  readonly body: string;
}

/** Why OpenFrame does not enroll a device: the MDM tab's empty state, and the ⓘ of the Fleet card's MDM row. */
export interface MdmNotEnrolledNotice extends MdmNotice {
  /** Title and body in one text. Only Windows Server's is drawn (Figma 6158:253424). */
  readonly hint: string;
}

/** The hint runs on from the title in one sentence, so the body's first letter is lowered there. */
function windowsNotice(title: string, body: string): MdmNotEnrolledNotice {
  return { title, body, hint: `${title}: ${body.charAt(0).toLowerCase()}${body.slice(1)}` };
}

const NOT_SUPPORTED_NOTICE = {
  [MdmNotSupportedReason.WINDOWS_HOME]: windowsNotice(
    "Windows Home can't enroll in MDM",
    'Profiles, disk encryption, Lock and Wipe need Windows Pro, Enterprise or Education.',
  ),
  [MdmNotSupportedReason.WINDOWS_SERVER]: windowsNotice(
    "Windows Server can't enroll in MDM",
    "Profiles, disk encryption, Lock and Wipe aren't available.",
  ),
} satisfies Record<MdmNotSupportedReason, MdmNotEnrolledNotice>;

const MAC_OS_NOTICE: MdmNotice = {
  title: "macOS can't enroll in MDM yet",
  body: "Apple MDM comes later: profiles, disk encryption, Lock and Wipe aren't available on Macs.",
};
export const MAC_OS_MDM_NOTICE: MdmNotEnrolledNotice = {
  ...MAC_OS_NOTICE,
  hint: `${MAC_OS_NOTICE.title}. ${MAC_OS_NOTICE.body}`,
};

/**
 * Null for a Windows PC in MDM, and for a not-supported reason this build does not know. `otherMdmName` is set with
 * OTHER_MDM; the fallback only keeps the sentence whole.
 */
export function mdmNotice({
  status,
  notSupportedReason,
  otherMdmName,
}: {
  readonly status: string | null | undefined;
  readonly notSupportedReason: string | null | undefined;
  readonly otherMdmName?: string | null;
}): MdmNotEnrolledNotice | null {
  if (status === MdmStatus.OTHER_MDM) {
    const body = `${otherMdmName || 'Another MDM'} manages this device, so OpenFrame doesn't enroll it: profiles, Lock and Wipe aren't available.`;
    return { title: 'Another MDM manages this device', body, hint: body };
  }
  if (status === MdmStatus.NOT_SUPPORTED) return presentationFor(NOT_SUPPORTED_NOTICE, notSupportedReason) ?? null;
  return null;
}

/**
 * BitLocker's state on the system drive, in the backend's words (`DiskEncryptionState`): the Security tab's card and
 * the Disk encryption page read it from here. The design's VERIFIED is not a state: VERIFYING is.
 */
const DISK_ENCRYPTION_STATE_LABEL = {
  [DiskEncryptionState.ENCRYPTED]: 'Encrypted',
  [DiskEncryptionState.ENCRYPTING]: 'Encrypting',
  [DiskEncryptionState.VERIFYING]: 'Verifying',
  [DiskEncryptionState.PENDING]: 'Pending',
  [DiskEncryptionState.FAILED]: 'Failed',
  [DiskEncryptionState.NOT_REQUIRED]: 'Not required',
  [DiskEncryptionState.NOT_MANAGED]: 'Not managed',
} satisfies Record<DiskEncryptionState, string>;

/** The value itself for a state this build does not know. */
export function diskEncryptionStateLabel(state: string): string {
  return presentationFor(DISK_ENCRYPTION_STATE_LABEL, state) ?? state;
}

const PROTECTOR_LABEL = {
  [BitLockerProtector.TPM]: 'TPM',
  [BitLockerProtector.TPM_PIN]: 'TPM and PIN',
  [BitLockerProtector.TPM_STARTUP_KEY]: 'TPM and startup key',
  [BitLockerProtector.TPM_PIN_STARTUP_KEY]: 'TPM, PIN and startup key',
  [BitLockerProtector.STARTUP_KEY]: 'startup key',
  [BitLockerProtector.PASSWORD]: 'password',
  [BitLockerProtector.RECOVERY_PASSWORD]: 'recovery password',
} satisfies Record<BitLockerProtector, string>;

/** The drive's key protectors as the card writes them: "TPM + recovery password". Empty for none. */
export function bitLockerProtectorsLabel(protectors: readonly string[]): string {
  const text = protectors.map(protector => presentationFor(PROTECTOR_LABEL, protector) ?? protector).join(' + ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
