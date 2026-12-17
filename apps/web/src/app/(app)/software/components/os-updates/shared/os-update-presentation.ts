import {
  DayOfWeek,
  OsProductType,
  OsUpdateClassification,
  OsUpdateIncidentSeverity,
  OsUpdateOnDeviceStatus,
  OsUpdateRebootBehavior,
  OsUpdateSeverity,
} from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { parseInstant } from '@/lib/graphql-scalars';

/** The TYPE column and the update page's Type (design 6489:155548). */
const CLASSIFICATION_LABEL = {
  [OsUpdateClassification.SECURITY]: 'Security',
  [OsUpdateClassification.QUALITY]: 'Quality',
  [OsUpdateClassification.PREVIEW]: 'Preview',
  [OsUpdateClassification.OS_VERSION]: 'OS Version',
  [OsUpdateClassification.DRIVER]: 'Driver',
  [OsUpdateClassification.OTHER]: 'Update',
} satisfies Record<OsUpdateClassification, string>;

export function classificationLabel(value: string | null | undefined): string | null {
  return value ? (presentationFor(CLASSIFICATION_LABEL, value) ?? value) : null;
}

type TagVariant = 'critical' | 'error' | 'warning' | 'grey' | 'success';

/** Microsoft's severity as a tag: the design draws CRITICAL in red, the rest as quieter tags. */
const SEVERITY_TAG = {
  [OsUpdateSeverity.CRITICAL]: { label: 'Critical', variant: 'critical' },
  [OsUpdateSeverity.IMPORTANT]: { label: 'Important', variant: 'warning' },
  [OsUpdateSeverity.MODERATE]: { label: 'Moderate', variant: 'grey' },
  [OsUpdateSeverity.LOW]: { label: 'Low', variant: 'grey' },
} satisfies Record<OsUpdateSeverity, { label: string; variant: TagVariant }>;

export function severityTag(value: string | null | undefined): { label: string; variant: TagVariant } | null {
  return value ? (presentationFor(SEVERITY_TAG, value) ?? { label: value, variant: 'grey' }) : null;
}

/** A device's status of one update (the update page's STATUS, the device page's UPDATES). */
const DEVICE_STATUS_TAG = {
  [OsUpdateOnDeviceStatus.NOT_INSTALLED]: { label: 'Not installed', variant: 'grey' },
  [OsUpdateOnDeviceStatus.INSTALLING]: { label: 'Installing', variant: 'warning' },
  [OsUpdateOnDeviceStatus.FAILED]: { label: 'Failed', variant: 'error' },
  [OsUpdateOnDeviceStatus.RESTART_PENDING]: { label: 'Restart pending', variant: 'warning' },
  [OsUpdateOnDeviceStatus.INSTALLED]: { label: 'Installed', variant: 'success' },
} satisfies Record<OsUpdateOnDeviceStatus, { label: string; variant: TagVariant }>;

export function deviceStatusTag(value: string): { label: string; variant: TagVariant } {
  return presentationFor(DEVICE_STATUS_TAG, value) ?? { label: value, variant: 'grey' };
}

const REBOOT_LABEL = {
  [OsUpdateRebootBehavior.ALWAYS]: 'Yes',
  [OsUpdateRebootBehavior.MAY_REQUIRE]: 'May be required',
  [OsUpdateRebootBehavior.NEVER]: 'No',
} satisfies Record<OsUpdateRebootBehavior, string>;

export function rebootLabel(value: string | null | undefined): string | null {
  return value ? (presentationFor(REBOOT_LABEL, value) ?? value) : null;
}

export const PRODUCT_TYPE_LABEL = {
  [OsProductType.WORKSTATION]: 'Workstations',
  [OsProductType.SERVER]: 'Servers',
} satisfies Record<OsProductType, string>;

export function productTypeLabel(value: string | null | undefined): string | null {
  return value ? (presentationFor(PRODUCT_TYPE_LABEL, value) ?? value) : null;
}

export const INCIDENT_SEVERITY_LABEL = {
  [OsUpdateIncidentSeverity.LOW]: 'Low',
  [OsUpdateIncidentSeverity.MEDIUM]: 'Medium',
  [OsUpdateIncidentSeverity.HIGH]: 'High',
  [OsUpdateIncidentSeverity.CRITICAL]: 'Critical',
} satisfies Record<OsUpdateIncidentSeverity, string>;

/** The week in the design's order, Monday first, with its short names. */
export const WEEK_DAYS = [
  { value: DayOfWeek.MONDAY, short: 'Mon' },
  { value: DayOfWeek.TUESDAY, short: 'Tue' },
  { value: DayOfWeek.WEDNESDAY, short: 'Wed' },
  { value: DayOfWeek.THURSDAY, short: 'Thu' },
  { value: DayOfWeek.FRIDAY, short: 'Fri' },
  { value: DayOfWeek.SATURDAY, short: 'Sat' },
  { value: DayOfWeek.SUNDAY, short: 'Sun' },
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days since an instant, as the AGE column words it ("9 days"); null when there is no date. */
export function ageInDays(instant: string | null | undefined, now: number): string | null {
  const date = instant ? parseInstant(instant) : null;
  if (!date) return null;
  const days = Math.max(0, Math.floor((now - date.getTime()) / DAY_MS));
  if (days === 0) return 'Today';
  return days === 1 ? '1 day' : `${days} days`;
}

/** "19 of 28, 1 failed": the devices that have the update of the devices it concerns. */
export function installedSummary(installed: number, pending: number, failed: number): string {
  const total = installed + pending;
  return failed > 0 ? `${installed} of ${total}, ${failed} failed` : `${installed} of ${total}`;
}

export function devicesCount(count: number): string {
  return count === 1 ? '1 device' : `${count} devices`;
}

/** "KB5094471", or null for an update that names no article. */
export function kbLabel(kbArticleIds: readonly string[]): string | null {
  const first = kbArticleIds[0];
  return first ? `KB${first.replace(/^KB/i, '')}` : null;
}

const HOUR_SECONDS = 3600;
const DAY_SECONDS = 24 * HOUR_SECONDS;

/** A policy's restart rule as its table words it. */
export function restartLabel(deadlineSeconds: number | null | undefined): string {
  if (deadlineSeconds == null) return 'When the user restarts';
  if (deadlineSeconds % DAY_SECONDS === 0) {
    const days = deadlineSeconds / DAY_SECONDS;
    return `Within ${days} ${days === 1 ? 'day' : 'days'}`;
  }
  const hours = Math.max(1, Math.round(deadlineSeconds / HOUR_SECONDS));
  return `Within ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

interface InstallWindowLike {
  readonly daysOfWeek: readonly string[];
  readonly fromTime: string;
  readonly toTime: string;
}

/** "Sun 01:00–05:00", "Any time", "2 days after release" — a policy's WHEN. */
export function whenLabel(window: InstallWindowLike | null | undefined, daysAfterRelease: number): string {
  const parts: string[] = [];
  if (window) {
    const days =
      window.daysOfWeek.length === WEEK_DAYS.length
        ? 'Every day'
        : WEEK_DAYS.filter(day => window.daysOfWeek.includes(day.value))
            .map(day => day.short)
            .join(', ');
    parts.push(`${days} ${window.fromTime}–${window.toTime}`);
  }
  if (daysAfterRelease > 0) {
    parts.push(`${daysAfterRelease} ${daysAfterRelease === 1 ? 'day' : 'days'} after release`);
  }
  return parts.length > 0 ? parts.join(', ') : 'Any time';
}

/** The reasons the agent names for a device it cannot manage, as a sentence part. */
const MANAGEABILITY_REASON = {
  WSUS: 'A Group Policy sends Windows updates to a WSUS server',
  GROUP_POLICY: 'A Group Policy manages Windows updates',
  MDM: 'An MDM manages Windows updates',
} as const satisfies Record<string, string>;

export function manageabilityReason(reason: string): string {
  return presentationFor(MANAGEABILITY_REASON, reason) ?? reason;
}

/** "11 24H2" → "Windows 11, version 24H2"; a server's year ("2025 24H2") → "Windows Server 2025". */
export function osVersionLabel(osVersion: string): string {
  const [major, release] = osVersion.trim().split(/\s+/, 2);
  if (!major) return osVersion;
  if (/^\d{4}$/.test(major)) return `Windows Server ${major}`;
  return release ? `Windows ${major}, version ${release}` : `Windows ${major}`;
}

/** Enterprise and Education editions keep their own (longer) end of support. */
export function isEnterpriseEdition(productName: string | null | undefined): boolean {
  return /enterprise|education/i.test(productName ?? '');
}

/** What a row names a device by once the device is gone (a row of an update or a version outlives it). */
export const DELETED_DEVICE_NAME = 'Deleted device';

/** The line beside a device's status tag on an update's page: why it failed, or that it is offline. Null = nothing. */
export function deviceStatusNote(
  status: string,
  lastInstallErrorCode: string | null | undefined,
  connectivity: string | null | undefined,
): string | null {
  if (status === OsUpdateOnDeviceStatus.FAILED) {
    if (lastInstallErrorCode === 'DEVICE_CLOCK_WRONG') return "Device's clock is wrong";
    return lastInstallErrorCode ? `Error ${lastInstallErrorCode}` : null;
  }
  return status !== OsUpdateOnDeviceStatus.INSTALLED && connectivity === 'OFFLINE' ? 'Offline' : null;
}
