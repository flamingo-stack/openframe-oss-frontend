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
import { pluralize } from '@/lib/pluralize';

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

/** Whether a skipped update stays off the device: one already on its way, installed or failed keeps its status. */
export function isSkippedOn(status: string, skipped: boolean): boolean {
  return skipped && status === OsUpdateOnDeviceStatus.NOT_INSTALLED;
}

/** A device's status of one update (the update page's STATUS, the device page's UPDATES). */
const DEVICE_STATUS_TAG = {
  [OsUpdateOnDeviceStatus.NOT_INSTALLED]: { label: 'Not installed', variant: 'grey' },
  [OsUpdateOnDeviceStatus.INSTALLING]: { label: 'Installing', variant: 'warning' },
  [OsUpdateOnDeviceStatus.FAILED]: { label: 'Failed', variant: 'error' },
  [OsUpdateOnDeviceStatus.RESTART_PENDING]: { label: 'Restart pending', variant: 'warning' },
  [OsUpdateOnDeviceStatus.INSTALLED]: { label: 'Installed', variant: 'success' },
} satisfies Record<OsUpdateOnDeviceStatus, { label: string; variant: TagVariant }>;

/** `skipped`: OpenFrame won't install the update, so a device without it is not waiting for one (design U2c). */
export function deviceStatusTag(value: string, skipped = false): { label: string; variant: TagVariant } {
  if (isSkippedOn(value, skipped)) return { label: 'Skipped', variant: 'grey' };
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

/** "None", a policy of no device type (`osProductType` null): the form's and the Type funnel's value, and its label. */
export const NO_PRODUCT_TYPE = 'NONE';
export const NO_PRODUCT_TYPE_LABEL = 'None';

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

/** "19 of 28, 1 failed": the devices that have the update of the devices it concerns. */
export function installedSummary(installed: number, pending: number, failed: number): string {
  const total = installed + pending;
  return failed > 0 ? `${installed} of ${total}, ${failed} failed` : `${installed} of ${total}`;
}

/** "KB5094471", or null for an update that names no article. */
export function kbLabel(kbArticleIds: readonly string[]): string | null {
  const first = kbArticleIds[0];
  return first ? `KB${first.replace(/^KB/i, '')}` : null;
}

const DURATION_UNITS = [
  { seconds: 86400, noun: 'day' },
  { seconds: 3600, noun: 'hour' },
  { seconds: 60, noun: 'minute' },
] as const;

/** "2 days", "36 hours", "90 minutes": a policy's duration in the largest unit that divides it evenly. */
export function durationLabel(seconds: number): string {
  const unit = DURATION_UNITS.find(item => seconds % item.seconds === 0);
  return unit ? pluralize(seconds / unit.seconds, unit.noun) : pluralize(seconds, 'second');
}

/** A policy's restart rule as its table words it. */
export function restartLabel(deadlineSeconds: number | null | undefined): string {
  if (deadlineSeconds == null) return 'When the user restarts';
  return `Within ${durationLabel(deadlineSeconds)}`;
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
    parts.push(`${pluralize(daysAfterRelease, 'day')} after release`);
  }
  return parts.length > 0 ? parts.join(', ') : 'Any time';
}

interface ManageabilityReason {
  /** Why, as a sentence without its period: the WHY column joins several. */
  why: string;
  /** What frees the device. */
  advice: string;
}

const TURN_OFF_IN_GROUP_POLICY = 'Turn this off in Group Policy, and OpenFrame can update the device.';

/**
 * The reasons a device cannot be managed (designs D1c, P1d): the agent's own, an open list, and AGENT_CANNOT_INSTALL,
 * the backend's for an agent too old to install OS updates.
 */
const MANAGEABILITY_REASON = {
  WSUS: {
    why: 'A Group Policy on this device sends Windows updates to a WSUS server',
    advice: TURN_OFF_IN_GROUP_POLICY,
  },
  GROUP_POLICY: {
    why: 'A Group Policy on this device manages Windows updates',
    advice: TURN_OFF_IN_GROUP_POLICY,
  },
  MDM: {
    why: 'Another MDM manages this device',
    advice: 'Remove the device from that MDM, and OpenFrame can update it.',
  },
  CONFIG_MGR: {
    why: 'Configuration Manager manages this device',
    advice: 'Uninstall the Configuration Manager client, and OpenFrame can update the device.',
  },
  UPDATE_SERVICE_DISABLED: {
    why: 'The Windows Update or Windows Modules Installer service is disabled',
    advice: 'Enable both services, and OpenFrame can update the device.',
  },
  WRITE_FILTER: {
    why: 'Unified Write Filter discards changes when the device restarts',
    advice: 'Turn the filter off, and OpenFrame can update the device.',
  },
  BITLOCKER_PRE_BOOT_INPUT: {
    why: 'BitLocker asks for a PIN, a password or a key at start',
    advice: "The device can't restart on its own after an update, so install its updates by hand.",
  },
  UNSUPPORTED_EDITION: {
    why: "OpenFrame doesn't support this Windows edition",
    advice: 'Install its updates by hand.',
  },
  UNSUPPORTED_VERSION: {
    why: "OpenFrame doesn't support this Windows version",
    advice: 'Upgrade the device to a newer version, and OpenFrame can update it.',
  },
  UNREADABLE: {
    why: "The agent couldn't read this device's update settings",
    advice: 'It checks them again with its next report.',
  },
  AGENT_CANNOT_INSTALL: {
    why: 'The agent needs an update',
    advice: 'It is too old to install OS updates: once it is updated, OpenFrame can update the device.',
  },
} as const satisfies Record<string, ManageabilityReason>;

/** A reason this build does not know ("SOME_REASON") is worded from its name, with the general advice. */
export function manageabilityReason(reason: string): ManageabilityReason {
  const known = presentationFor(MANAGEABILITY_REASON, reason);
  if (known) return known;
  const words = reason.toLowerCase().replaceAll('_', ' ');
  return {
    why: words.charAt(0).toUpperCase() + words.slice(1),
    advice: 'Once that is gone, OpenFrame starts updating the device by itself.',
  };
}

/** "11 24H2" → "Windows 11, version 24H2"; a server's year ("2025 24H2") → "Windows Server 2025". */
export function osVersionLabel(osVersion: string): string {
  const [major, release] = osVersion.trim().split(/\s+/, 2);
  if (!major) return osVersion;
  if (/^\d{4}$/.test(major)) return `Windows Server ${major}`;
  return release ? `Windows ${major}, version ${release}` : `Windows ${major}`;
}

/**
 * The editions a row names, from the products its devices reported (sorted by the API): the first and "+N" for the
 * rest ("Windows 11 Pro +2"). Null when none reported, as an update whose devices have not sent their OS yet.
 */
export function editionsLabel(productNames: readonly string[]): string | null {
  const [first] = productNames;
  if (!first) return null;
  return productNames.length > 1 ? `${first} +${productNames.length - 1}` : first;
}

/** Enterprise and Education editions keep their own (longer) end of support. */
export function isEnterpriseEdition(productName: string | null | undefined): boolean {
  return /enterprise|education/i.test(productName ?? '');
}

/** What a row names a device by once the device is gone (a row of an update or a version outlives it). */
export const DELETED_DEVICE_NAME = 'Deleted device';

interface DeviceStatusFacts {
  status: string;
  lastInstallErrorCode: string | null | undefined;
  /** Failed installs since the update last installed; 0 or 1 says no more than the Failed tag. */
  failedInstallCount: number;
  connectivity?: string | null;
}

/** "Failed twice", "Failed 3 times"; null while the update failed once. */
function repeatedFailure(count: number): string | null {
  if (count < 2) return null;
  return count === 2 ? 'Failed twice' : `Failed ${count} times`;
}

/** The line beside a device's status tag: how often and why it failed, or that it is offline. Null = nothing. */
export function deviceStatusNote({
  status,
  lastInstallErrorCode,
  failedInstallCount,
  connectivity,
}: DeviceStatusFacts): string | null {
  if (status === OsUpdateOnDeviceStatus.FAILED) {
    if (lastInstallErrorCode === 'DEVICE_CLOCK_WRONG') return "Device's clock is wrong";
    const error = lastInstallErrorCode ? `Error ${lastInstallErrorCode}` : null;
    return [repeatedFailure(failedInstallCount), error].filter(Boolean).join(' · ') || null;
  }
  return status !== OsUpdateOnDeviceStatus.INSTALLED && connectivity === 'OFFLINE' ? 'Offline' : null;
}
