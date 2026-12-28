import type { AccessArea, AccessAreaGroup, AccessLevel } from '@/generated/schema-enums';
import { areaLabel, levelLabel } from '@/lib/access';
import { presentationFor } from '@/lib/exhaustive-map';
import type { LevelDependency, MovedLevel } from './level-rules';

/**
 * The words of the role editor, from the approved prototype (design doc 55). What a level allows is kept here and
 * nowhere else: the backend's catalogue names the areas and levels, not what they mean.
 */

const NO_ACCESS = 'No access';

/** What a level allows on an area. None is "No access" everywhere; Unattended access has no View, the Audit log no Manage. */
const LEVEL_WORDS = {
  DEVICES: {
    VIEW: 'See devices, health and installed software',
    MANAGE: 'Reboot, run actions, remove devices; create, rename and delete tags',
  },
  REMOTE_SESSIONS: {
    VIEW: 'See the session list and recordings',
    MANAGE:
      'Start attended sessions; keep, release and delete recordings. For now only Owner and Admin can start sessions',
  },
  UNATTENDED_ACCESS: { MANAGE: 'Start a session with nobody at the device. For now only Owner and Admin can' },
  SOFTWARE: {
    VIEW: 'See inventory, versions and vulnerabilities on devices in scope',
    MANAGE: 'Install, update and adopt software; bundles and software schedules; patching',
  },
  INCIDENTS: {
    VIEW: 'See incidents for customers in scope',
    MANAGE: 'Acknowledge, snooze, resolve, assign and add notes',
  },
  SCRIPT_LIBRARY: { VIEW: 'Read scripts', MANAGE: 'Write, edit and delete scripts' },
  SCRIPT_RUNS: {
    VIEW: 'See results of past runs and schedules',
    MANAGE: 'Run existing scripts on devices in scope; create and edit schedules',
  },
  MONITORING: {
    VIEW: 'See policy results and saved queries',
    MANAGE:
      'Create and edit policies and queries; run live queries on devices in scope. For now only Owner and Admin can',
  },
  TICKETS: {
    VIEW: 'See tickets and comments',
    MANAGE: 'Reply, assign, change status, delete; set up mailboxes and the block list',
  },
  TIME_ENTRIES: {
    VIEW: 'See time in scope',
    MANAGE: 'Add and edit your own entries; other people’s stay with Owner and Admin',
  },
  KNOWLEDGE_BASE: { VIEW: 'Read articles', MANAGE: 'Write and publish articles' },
  CUSTOMERS: {
    VIEW: 'See customers, contacts and their users, synced ones included',
    MANAGE: 'Add, edit and remove customers and their manually added users; notes, tags and phone on synced ones',
  },
  CLOUD_TENANTS: {
    VIEW: 'See a customer’s Google Workspace or Microsoft 365 connection and what only it has: licences, groups, org units, audit logs',
    MANAGE:
      'Connect, reconnect, edit and disconnect a customer’s cloud tenant; edit and suspend directory users, link devices',
  },
  USERS_AND_ROLES: {
    VIEW: 'See the team and the roles',
    MANAGE: 'Invite, remove, change roles and customers; edit roles, never above your own',
  },
  API_KEYS: {
    VIEW: 'Create and manage your own keys, within your role and customers',
    MANAGE: 'Create and manage your own keys only, as with View. Owner and Admin can also disable and delete every key',
  },
  SETTINGS: {
    VIEW: 'See SSO, guardrails, AI configuration, remote-access modes and integrated tools',
    MANAGE:
      'Change SSO, guardrails, AI configuration per tenant and per customer, remote-access modes and integrated tools',
  },
  AUDIT_LOG: { VIEW: 'Read the audit log, access events included, for customers in scope' },
  BILLING: { VIEW: 'See usage and invoices', MANAGE: 'Change plan and payment' },
  MINGO: {
    VIEW: 'Ask Mingo; it answers and reads within this role, never acts',
    MANAGE: 'Mingo acts for you, within this role; above it, Mingo says no',
  },
} satisfies Record<AccessArea, Partial<Record<AccessLevel, string>>>;

/** What `level` allows on `area`; undefined for an area or a level this build has no words for. */
export function whatLevelAllows(area: string, level: string): string | undefined {
  if (level === 'NONE') return NO_ACCESS;
  const words: Partial<Record<string, string>> | undefined = presentationFor(LEVEL_WORDS, area);
  return words?.[level];
}

const GROUP_LABELS = {
  DEVICES_AND_REMOTE: 'Devices and remote',
  AUTOMATION: 'Automation',
  SERVICE_DESK: 'Service desk',
  COMPANY: 'Company',
  MINGO: 'Mingo',
} satisfies Record<AccessAreaGroup, string>;

/** The section's title; for one added after this build, the backend's word. */
export function groupLabel(group: string): string {
  return presentationFor(GROUP_LABELS, group) ?? areaLabel(group);
}

/** "Monitoring at Manage needs Devices at View" */
export function dependencyInWords({ area, level, requiredArea, requiredLevel }: LevelDependency): string {
  return `${areaLabel(area)} at ${levelLabel(level)} needs ${areaLabel(requiredArea)} at ${levelLabel(requiredLevel)}`;
}

/** The toast on what a change of one level moved with it; null when it moved nothing. */
export function movedInWords(moved: readonly MovedLevel[]): { title: string; description: string } | null {
  const [first] = moved;
  if (!first) return null;
  const setTo = ({ area, level }: MovedLevel) => `${areaLabel(area)} set to ${levelLabel(level)}`;
  if (moved.length === 1) return { title: setTo(first), description: `${dependencyInWords(first.because)}.` };
  return { title: `${moved.length} more levels changed`, description: `${moved.map(setTo).join(', ')}.` };
}
