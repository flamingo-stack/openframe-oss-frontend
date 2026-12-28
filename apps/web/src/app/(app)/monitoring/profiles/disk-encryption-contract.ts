import { diskEncryptionStateLabel } from '@/app/(app)/devices/mdm/utils/mdm-presentation';
import { DiskEncryptionState, MdmProfileSeverity, type MdmProfileStatus } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import { statusCountKey } from './profile-metrics';
import type { ProfileListItem } from './profile-row';

export const DISK_ENCRYPTION_NAME = 'Disk encryption';

export const DISK_ENCRYPTION_COPY = {
  added: 'Built in',
  whatItDoes: 'Turns BitLocker on for C: and stores the recovery key here.',
  // The incident is saas-tenant's built-in check `security-win-disk-not-encrypted`: its title and severity.
  whenADeviceFails: "Incident · High · Drive C: isn't encrypted",
  keepsKeys: 'If you remove a customer here, their devices stay encrypted and OpenFrame keeps the recovery keys.',
  customersIntro: 'BitLocker is required on every device in MDM of these customers.',
} as const;

/**
 * The states `windowsDiskEncryptionDevices` lists and filters by: every one but NOT_MANAGED. A PC of a customer added a
 * moment ago is NOT_REQUIRED until Fleet reports back.
 */
export const DISK_ENCRYPTION_DEVICE_STATES = [
  DiskEncryptionState.FAILED,
  DiskEncryptionState.PENDING,
  DiskEncryptionState.ENCRYPTING,
  DiskEncryptionState.VERIFYING,
  DiskEncryptionState.ENCRYPTED,
  DiskEncryptionState.NOT_REQUIRED,
] as const;

export const DISK_ENCRYPTION_STATE_FILTER_OPTIONS = DISK_ENCRYPTION_DEVICE_STATES.map(state => ({
  id: state,
  label: diskEncryptionStateLabel(state),
  value: state,
}));

/** The PC counts `windowsDiskEncryption` gives, null until OpenFrame reads the PCs' states. */
export interface DiskEncryptionCounts {
  organizationIds: readonly string[];
  encrypted: number | null | undefined;
  encrypting: number | null | undefined;
  verifying: number | null | undefined;
  pending: number | null | undefined;
  failed: number | null | undefined;
}

/** A row of the profiles list; the built-in one has its own page and no date it was added. */
export type ProfileListEntry =
  | (ProfileListItem & { builtIn?: undefined })
  | (Omit<ProfileListItem, 'createdAt'> & { createdAt: null; builtIn: true });

const BUILT_IN_ID = 'built-in:disk-encryption';

/**
 * Disk encryption as a row of the profiles list, its PCs counted as a profile's devices: an encrypted PC (key stored)
 * is verified, one encrypting or verifying is on its way, and a failed one failed.
 */
export function diskEncryptionListRow(counts: DiskEncryptionCounts): ProfileListEntry {
  return {
    id: BUILT_IN_ID,
    name: DISK_ENCRYPTION_NAME,
    organizationIds: counts.organizationIds,
    verified: counts.encrypted ?? 0,
    verifying: (counts.encrypting ?? 0) + (counts.verifying ?? 0),
    pending: counts.pending ?? 0,
    failed: counts.failed ?? 0,
    createdAt: null,
    incidentRule: { createIncident: true, severity: MdmProfileSeverity.HIGH },
    builtIn: true,
  };
}

/** Where a row of the profiles list opens. */
export function profileHref(row: ProfileListEntry): string {
  return row.builtIn ? routes.monitoring.diskEncryption : routes.monitoring.profile(row.id);
}

/**
 * Whether the list's search and filters let the built-in row through, as the server's would a profile: its name
 * holds the search, one of its customers is chosen, and it has a PC in one of the chosen statuses.
 */
export function admitsBuiltInRow(
  row: ProfileListEntry,
  query: { search: string; filter: { organizationIds: readonly string[]; statuses: readonly MdmProfileStatus[] } },
): boolean {
  const { search, filter } = query;
  if (search && !row.name.toLowerCase().includes(search.toLowerCase())) return false;
  if (filter.organizationIds.length && !filter.organizationIds.some(id => row.organizationIds.includes(id)))
    return false;
  return !filter.statuses.length || filter.statuses.some(status => row[statusCountKey[status]] > 0);
}
