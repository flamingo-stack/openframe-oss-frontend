import { DeviceLockState, DeviceWipeState, MdmDeviceAction, MdmStatus } from '@/generated/schema-enums';
import type { Instant } from '@/lib/graphql-scalars';
import type { MdmNotice } from './mdm-presentation';

// Copy from Figma section 6158:250906 (frames 252979, 251110, 253064, 251194, 256750, 256978). A lock that failed has
// no frame: its banner follows Wipe failed.

/** The technician who sent the lock or wipe (`requestedByUser`); null once that user is gone. */
export interface MdmBannerTechnician {
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly email: string;
}

interface SentCommand {
  readonly state: string;
  readonly requestedAt: Instant;
  readonly failedAt: Instant | null;
  readonly error: string | null;
  readonly requestedBy: MdmBannerTechnician | null;
}

/** What `DeviceMdm` gives the MDM tab's banner. */
export interface MdmBannerSource {
  readonly status: string | null | undefined;
  readonly enrollmentError: string | null;
  /** The device menu's actions that can run now (`DeviceMdm.actions`). */
  readonly available: ReadonlySet<string>;
  readonly lock: (SentCommand & { readonly lockedAt: Instant | null }) | null;
  readonly wipe: (SentCommand & { readonly wipedAt: Instant | null }) | null;
}

/** What a banner's button opens: the device menu's How to Unlock, Lock or Wipe dialog, or Delete Device. */
export type MdmBannerAction =
  typeof MdmDeviceAction.UNLOCK | typeof MdmDeviceAction.LOCK | typeof MdmDeviceAction.WIPE | 'DELETE';

export interface MdmTabBanner {
  readonly variant: 'warning' | 'error' | 'neutral';
  readonly title: string;
  readonly description: string;
  readonly action: { readonly kind: MdmBannerAction; readonly label: string } | null;
}

export interface MdmBannerContext {
  readonly deviceName: string;
  /** Delete Device is offered on this device (it is not in the Trash). */
  readonly canDelete: boolean;
  /** An Instant as the banner writes it: "11/27/26 9:40 AM". */
  readonly formatTime: (at: Instant) => string;
}

function technicianName({ firstName, lastName, email }: MdmBannerTechnician): string {
  return [firstName, lastName].filter(Boolean).join(' ') || email;
}

/** "Locked · 11/27/26 9:40 AM by Kai Novak"; the time or the name left out when the backend has none. */
function bannerTitle(
  label: string,
  at: Instant | null,
  by: MdmBannerTechnician | null,
  formatTime: MdmBannerContext['formatTime'],
): string {
  return [[label, at && formatTime(at)].filter(Boolean).join(' · '), by && `by ${technicianName(by)}`]
    .filter(Boolean)
    .join(' ');
}

/** The PC's own reason after the sentence the design has for none; it comes as free text, so it is closed here. */
function withReason(sentence: string, reason: string | null): string {
  const text = reason?.trim();
  if (!text) return sentence;
  return `${sentence} ${/[.!?]$/.test(text) ? text : `${text}.`}`;
}

/**
 * The banner on top of the MDM tab, or null with nothing to say. A lock or wipe that is sent or in force is read from
 * `status`, where the backend lets it win over the enrollment state; a refused one stays on its lock or wipe until the
 * next is sent, and a refused wipe outranks a refused lock.
 */
export function mdmTabBanner(source: MdmBannerSource, context: MdmBannerContext): MdmTabBanner | null {
  const { status, lock, wipe, available } = source;
  const { deviceName, canDelete, formatTime } = context;
  const offer = (kind: MdmBannerAction, label: string) =>
    (kind === 'DELETE' ? canDelete : available.has(kind)) ? { kind, label } : null;

  if (status === MdmStatus.WIPED) {
    return {
      variant: 'neutral',
      title: bannerTitle('Wiped', wipe?.wipedAt ?? null, wipe?.requestedBy ?? null, formatTime),
      description: "The device accepted the wipe and reset itself. OpenFrame can't reach it anymore.",
      action: offer('DELETE', 'Delete Device'),
    };
  }
  if (status === MdmStatus.WIPE_PENDING) {
    return {
      variant: 'neutral',
      title: bannerTitle('Wipe sent', wipe?.requestedAt ?? null, wipe?.requestedBy ?? null, formatTime),
      description: `${deviceName} resets to factory settings at its next check-in. After that, OpenFrame can't reach it. If it loses power, the reset starts again.`,
      action: null,
    };
  }
  if (status === MdmStatus.LOCKED) {
    return {
      variant: 'warning',
      title: bannerTitle('Locked', lock?.lockedAt ?? null, lock?.requestedBy ?? null, formatTime),
      description: `Commands can't reach ${deviceName} until someone types its BitLocker recovery key.`,
      action: offer(MdmDeviceAction.UNLOCK, 'How to Unlock'),
    };
  }
  if (status === MdmStatus.LOCK_PENDING) {
    return {
      variant: 'neutral',
      title: bannerTitle('Lock sent', lock?.requestedAt ?? null, lock?.requestedBy ?? null, formatTime),
      description: `${deviceName} is offline. It locks with BitLocker the next time it's online.`,
      action: null,
    };
  }
  if (wipe?.state === DeviceWipeState.FAILED) {
    return {
      variant: 'error',
      title: bannerTitle('Wipe failed', wipe.failedAt, null, formatTime),
      description: withReason(`${deviceName} wasn't reset and still has its data.`, wipe.error),
      action: offer(MdmDeviceAction.WIPE, 'Try Again'),
    };
  }
  if (lock?.state === DeviceLockState.LOCK_FAILED) {
    return {
      variant: 'error',
      title: bannerTitle('Lock failed', lock.failedAt, null, formatTime),
      description: withReason(`${deviceName} wasn't locked.`, lock.error),
      action: offer(MdmDeviceAction.LOCK, 'Try Again'),
    };
  }
  return null;
}

/** The MDM tab's empty state on a PC whose enrollment failed, with the reason Windows gave when there is one. */
export function enrollmentFailedNotice(deviceName: string, enrollmentError: string | null): MdmNotice {
  const reason = enrollmentError?.trim().replace(/[.\s]+$/, '');
  return {
    title: 'MDM enrollment failed',
    body: `${deviceName} couldn't enroll${reason ? `: ${reason}` : ''}. Profiles, disk encryption, Lock and Wipe aren't available.`,
  };
}
