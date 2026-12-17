import { DISK_ENCRYPTION_NAME } from '@/app/(app)/monitoring/profiles/disk-encryption-contract';
import { DiskEncryptionState, MdmStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate, formatDateTime } from '@/lib/format-date';
import type { Instant } from '@/lib/graphql-scalars';
import { bitLockerProtectorsLabel, diskEncryptionStateLabel } from './mdm-presentation';

// The Security tab's Disk Encryption card for a Windows PC in MDM (Figma 6158:251244, 251289, 253144, 257239,
// 257284), built from `DeviceMdm.diskEncryption`. Which rows a state shows follows the frames; the state's name is the
// backend's (`diskEncryptionStateLabel`).

export type DiskEncryptionTone = 'success' | 'error' | 'neutral';

export interface DiskEncryptionCardRow {
  readonly label: string;
  readonly value: string;
  /** The Status row's colour and mark; every other row is neutral. */
  readonly tone?: DiskEncryptionTone;
  /** The value is the action that shows the recovery key, or leads to the Disk encryption page. */
  readonly action?: 'reveal-key' | 'open-disk-encryption';
}

export interface DiskEncryptionCard {
  /** Above the card, without a close button. */
  readonly alert: {
    readonly variant: 'error' | 'neutral';
    readonly title: string;
    readonly description?: string;
  } | null;
  /** Under the card's title. */
  readonly description: string | null;
  readonly rows: readonly DiskEncryptionCardRow[];
}

export interface DiskEncryptionCardSource {
  /** `DeviceMdm.status`: a wiped PC keeps what it last reported, as an old key. */
  readonly status: string | null | undefined;
  readonly wipedAt: Instant | null | undefined;
  /** `VIEW_RECOVERY_KEY` is available: OpenFrame holds a key and the PC is not wiped. */
  readonly canViewKey: boolean;
  readonly encryption: {
    readonly state: string;
    readonly bitLockerOn: boolean | null | undefined;
    readonly error: string | null | undefined;
    readonly drive: string | null | undefined;
    readonly protectors: readonly string[];
    readonly keyProtectorId: string | null | undefined;
    readonly recoveryKeyStored: boolean;
    readonly recoveryKeyStoredAt: Instant | null | undefined;
    readonly recoveryKeyLastViewedAt: Instant | null | undefined;
    readonly recoveryKeyLastViewedBy: string | null | undefined;
  } | null;
}

export const DISK_ENCRYPTION_ROW = {
  status: 'Status',
  drive: 'Drive',
  protectors: 'Protectors',
  keyId: 'Key ID',
  stored: 'Stored',
  requiredBy: 'Required by',
  lastViewed: 'Last viewed',
  recoveryKey: 'Recovery key',
} as const;

/** OpenFrame encrypts the system drive only, and names it C: (`RecoveryKey.drive`). */
const SYSTEM_DRIVE = 'C:';

function statusRow(
  { state, bitLockerOn }: NonNullable<DiskEncryptionCardSource['encryption']>,
  wiped: boolean,
): DiskEncryptionCardRow {
  const row = (value: string, tone: DiskEncryptionTone) => ({ label: DISK_ENCRYPTION_ROW.status, value, tone });
  if (wiped) return row('Not reported since the wipe', 'neutral');
  // OpenFrame does not touch BitLocker on these PCs: the row says whether the drive is encrypted, as the PC reports it.
  if (state === DiskEncryptionState.NOT_REQUIRED) {
    if (bitLockerOn == null) return row(EMPTY_VALUE, 'neutral');
    return bitLockerOn ? row('Encrypted', 'success') : row('Not encrypted', 'error');
  }
  if (state === DiskEncryptionState.ENCRYPTED) return row(diskEncryptionStateLabel(state), 'success');
  if (state === DiskEncryptionState.FAILED) return row(diskEncryptionStateLabel(state), 'error');
  return row(diskEncryptionStateLabel(state), 'neutral');
}

function lastViewed(at: Instant | null | undefined, by: string | null | undefined): string {
  return [by, at ? formatDateTime(at) : null].filter(Boolean).join(' · ') || EMPTY_VALUE;
}

/**
 * The card, or null where it does not apply and the Security tab keeps the encryption row the device reports itself:
 * no MDM record, or a PC MDM does not manage (`NOT_MANAGED`) unless it was wiped.
 */
export function diskEncryptionCard(
  source: DiskEncryptionCardSource,
  { deviceName, organization }: { deviceName: string; organization: string | null | undefined },
): DiskEncryptionCard | null {
  const encryption = source.encryption;
  if (!encryption) return null;
  const wiped = source.status === MdmStatus.WIPED;
  if (encryption.state === DiskEncryptionState.NOT_MANAGED && !wiped) return null;

  const { state, recoveryKeyStored } = encryption;
  const notRequired = state === DiskEncryptionState.NOT_REQUIRED;
  // A wiped PC MDM no longer manages was required only if OpenFrame holds a key it escrowed.
  const required = !notRequired && (state !== DiskEncryptionState.NOT_MANAGED || recoveryKeyStored);
  const keyExpected = !wiped && (state === DiskEncryptionState.ENCRYPTED || state === DiskEncryptionState.VERIFYING);
  const keyRows = recoveryKeyStored || keyExpected;

  const rows: DiskEncryptionCardRow[] = [
    statusRow(encryption, wiped),
    { label: DISK_ENCRYPTION_ROW.drive, value: `${encryption.drive || SYSTEM_DRIVE} (system drive only)` },
  ];
  if (keyRows) {
    if (encryption.protectors.length > 0) {
      rows.push({ label: DISK_ENCRYPTION_ROW.protectors, value: bitLockerProtectorsLabel(encryption.protectors) });
    }
    rows.push({ label: DISK_ENCRYPTION_ROW.keyId, value: encryption.keyProtectorId || EMPTY_VALUE });
    const storedAt = formatDateTime(encryption.recoveryKeyStoredAt);
    rows.push({
      label: DISK_ENCRYPTION_ROW.stored,
      value: !recoveryKeyStored
        ? 'Not received yet'
        : wiped && encryption.recoveryKeyStoredAt
          ? `${storedAt} · old key`
          : storedAt,
    });
  }
  rows.push(
    required
      ? { label: DISK_ENCRYPTION_ROW.requiredBy, value: DISK_ENCRYPTION_NAME, action: 'open-disk-encryption' }
      : { label: DISK_ENCRYPTION_ROW.requiredBy, value: EMPTY_VALUE },
  );
  if (recoveryKeyStored) {
    rows.push({
      label: DISK_ENCRYPTION_ROW.lastViewed,
      value: lastViewed(encryption.recoveryKeyLastViewedAt, encryption.recoveryKeyLastViewedBy),
    });
  }
  // The backend refuses the key of a wiped PC, so the frame's Show after a wipe is not drawn.
  if (source.canViewKey) {
    rows.push({ label: DISK_ENCRYPTION_ROW.recoveryKey, value: 'Show', action: 'reveal-key' });
  }

  let description: string | null = null;
  if (keyExpected && !recoveryKeyStored) {
    description = "OpenFrame doesn't have this device's recovery key yet. The device sends it at its next check-in.";
  } else if (notRequired && !wiped) {
    description = `${organization || 'This customer'} isn't in ${DISK_ENCRYPTION_NAME}, so OpenFrame doesn't turn BitLocker on for its devices.`;
  }

  let alert: DiskEncryptionCard['alert'] = null;
  if (wiped && recoveryKeyStored) {
    alert = {
      variant: 'neutral',
      title: source.wipedAt
        ? `Old key · ${deviceName} was wiped on ${formatDate(source.wipedAt)}`
        : `Old key · ${deviceName} was wiped`,
      description: 'This key no longer opens its drive. It stays here for the record.',
    };
  } else if (!wiped && state === DiskEncryptionState.FAILED) {
    alert = { variant: 'error', title: "BitLocker couldn't start", description: encryption.error || undefined };
  }

  return { alert, description, rows };
}
