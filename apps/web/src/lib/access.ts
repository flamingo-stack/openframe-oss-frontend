import type { AccessRefusal } from '@/generated/schema-enums';
import { presentationFor } from './exhaustive-map';
import { getRelayErrorCodes } from './handle-api-error';

/**
 * Roles and permissions (RBAC, CU-17tkuw6b73x): what `/api/me` says the signed-in person may do, and the words the UI
 * uses for it. The backend decides every request; this only lets the UI hide what the person may not see and disable
 * what they may not change, so nobody meets a button that answers 403.
 *
 * Gate on `permissions` only (`usePermissionGate`): never on `levels`, a role's name or the legacy `user.roles`.
 */

/** The areas a role sets a level on, as the backend's `AccessArea` names them, in the role editor's order. */
export const ACCESS_AREAS = [
  'DEVICES',
  'REMOTE_SESSIONS',
  'UNATTENDED_ACCESS',
  'SOFTWARE',
  'INCIDENTS',
  'SCRIPT_LIBRARY',
  'SCRIPT_RUNS',
  'MONITORING',
  'TICKETS',
  'TIME_ENTRIES',
  'KNOWLEDGE_BASE',
  'CUSTOMERS',
  'CLOUD_TENANTS',
  'USERS_AND_ROLES',
  'API_KEYS',
  'SETTINGS',
  'AUDIT_LOG',
  'BILLING',
  'MINGO',
] as const;

export type AccessArea = (typeof ACCESS_AREAS)[number];

/** NONE < VIEW < MANAGE. */
export type AccessLevel = 'NONE' | 'VIEW' | 'MANAGE';

/**
 * A permission the backend checks: `<AREA>_<LEVEL>`, plus the Owner's `OWNERSHIP_TRANSFER`. `/api/me` sends them
 * expanded: Manage includes View. Unattended access has Manage only.
 */
export type Permission =
  | `${Exclude<AccessArea, 'UNATTENDED_ACCESS'>}_${Exclude<AccessLevel, 'NONE'>}`
  | 'UNATTENDED_ACCESS_MANAGE'
  | 'OWNERSHIP_TRANSFER';

/** An area as the UI names it ("Needs Manage on Remote sessions"). */
const AREA_LABELS: Record<AccessArea, string> = {
  DEVICES: 'Devices',
  REMOTE_SESSIONS: 'Remote sessions',
  UNATTENDED_ACCESS: 'Unattended access',
  SOFTWARE: 'Software',
  INCIDENTS: 'Incidents',
  SCRIPT_LIBRARY: 'Script library',
  SCRIPT_RUNS: 'Script runs',
  MONITORING: 'Monitoring',
  TICKETS: 'Tickets',
  TIME_ENTRIES: 'Time entries',
  KNOWLEDGE_BASE: 'Knowledge base',
  CUSTOMERS: 'Customers',
  CLOUD_TENANTS: 'Cloud tenants',
  USERS_AND_ROLES: 'Users and roles',
  API_KEYS: 'API keys',
  SETTINGS: 'Settings',
  AUDIT_LOG: 'Audit log',
  BILLING: 'Billing',
  MINGO: 'Mingo',
};

const LEVEL_LABELS: Record<AccessLevel, string> = { NONE: 'None', VIEW: 'View', MANAGE: 'Manage' };

/** An area as the UI names it. One added after this build is named from the backend's word: "Backup jobs". */
export function areaLabel(area: string): string {
  return presentationFor(AREA_LABELS, area) ?? wordOfEnum(area);
}

/** "None", "View" or "Manage". */
export function levelLabel(level: string): string {
  return presentationFor(LEVEL_LABELS, level) ?? wordOfEnum(level);
}

/** `BACKUP_JOBS` → "Backup jobs". */
function wordOfEnum(value: string): string {
  const words = value.toLowerCase().replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** `DEVICES_MANAGE` → the area and the level; `null` for `OWNERSHIP_TRANSFER` or a string this build does not know. */
export function parsePermission(permission: string): { area: AccessArea; level: 'VIEW' | 'MANAGE' } | null {
  const match = /^([A-Z_]+)_(VIEW|MANAGE)$/.exec(permission);
  if (!match) return null;
  const area = match[1] as AccessArea;
  if (!ACCESS_AREAS.includes(area)) return null;
  return { area, level: match[2] as 'VIEW' | 'MANAGE' };
}

/**
 * The permission in the UI's words: "Manage on Devices", "View on Billing", "Ownership transfer". A string this build
 * does not know (an area added after it) is shown as the backend sent it, lower-cased, rather than not at all.
 */
export function permissionLabel(permission: string): string {
  if (permission === 'OWNERSHIP_TRANSFER') return 'Ownership transfer';
  const parsed = parsePermission(permission);
  if (!parsed) return permission.toLowerCase().replaceAll('_', ' ');
  return `${LEVEL_LABELS[parsed.level]} on ${AREA_LABELS[parsed.area]}`;
}

/** The reason on an action the person may not run: "Needs Manage on Devices" (the frontend spec's tooltip). */
export function needsPermissionReason(permission: Permission): string {
  return `Needs ${permissionLabel(permission)}`;
}

/**
 * What a refused request says when the backend named the permission (`extensions.permission` in GraphQL, `permission`
 * in a REST 403): every toast and error state that shows a refusal reads this rather than the backend's generic text.
 */
export function permissionDeniedMessage(permission: string): string {
  return `You need ${permissionLabel(permission)} to do this. Ask your administrator for access.`;
}

/** The access message on a page the person has no View on: "Your role does not include View on Devices. …". */
export function pageRestrictedMessage(permission: Permission): string {
  return `Your role does not include ${permissionLabel(permission)}. Ask your administrator for access.`;
}

/**
 * The title of that message: "No access to Devices" on a page that needs View. A page that only changes things (a new
 * or edit form) needs Manage, and its area's own gate has already let the person in with View: "Read-only access to
 * Devices".
 */
export function pageRestrictedTitle(permission: Permission): string {
  const parsed = parsePermission(permission);
  if (!parsed) return 'No access';
  const area = AREA_LABELS[parsed.area];
  return parsed.level === 'MANAGE' ? `Read-only access to ${area}` : `No access to ${area}`;
}

/**
 * The roles the backend lets into a few places whatever the permissions: MeshCentral (`/ws/tools/**`), the Fleet proxy
 * (`/tools/**`) and changes to other people's time entries (`TimeEntryAccess`). The catalogue has no level for them.
 */
const ADMIN_ROLE_IDS: ReadonlySet<string> = new Set(['OWNER', 'ADMIN']);

/** Is `/me` `role` the built-in Owner or Admin? A custom role, even with Manage everywhere, is not. */
export function isAdminOrOwnerRole(role: MeRole | null | undefined): boolean {
  return role != null && ADMIN_ROLE_IDS.has(role.id);
}

/** The reason on an action only the Owner and Admins may use (remote tools, other people's time entries). */
export const ADMIN_ROLE_REASON = 'Only the Owner and Admins can use this';

/** The title and message of a page only the Owner and Admins may open. */
export const ADMIN_ROLE_RESTRICTED_TITLE = 'Owner and Admins only';
export const ADMIN_ROLE_RESTRICTED_MESSAGE =
  'Only the Owner and Admins can open this page, whatever the role allows. Ask your administrator if you need it.';

/**
 * The reason on an action the backend opens only to a person with every customer, whatever the role: it changes what
 * every customer shares (a tenant-wide default, a mailbox for all of them).
 */
export const EVERY_CUSTOMER_REASON = 'Needs access to every customer';

/**
 * Whether the area is closed to a person limited to some customers, whatever their role: Monitoring, whose policies and
 * queries run across the whole tenant (design doc #55, decision 2). `/me` leaves its permissions out for them.
 */
export function needsEveryCustomer(permission: Permission): boolean {
  return parsePermission(permission)?.area === 'MONITORING';
}

/** The access message where it is the person's customers that close something, not their role. */
export function everyCustomerMessage(subject: string): string {
  return `${subject} covers every customer, and you have access to some of them. Ask your administrator for access.`;
}

/** That message on a page of such an area. */
export function everyCustomerPageMessage(permission: Permission): string {
  const area = parsePermission(permission)?.area;
  return everyCustomerMessage(area ? AREA_LABELS[area] : 'This page');
}

/** The backend's `/me` role: a built-in one (`OWNER`, `ADMIN`, `TECHNICIAN`, `READ_ONLY`) or a custom one's id. */
export interface MeRole {
  id: string;
  name: string;
  builtIn: boolean;
}

/** `/me` `customers`: every customer, or the listed ones (global id and name). */
export interface MeCustomers {
  all: boolean;
  items: Array<{ id: string; name: string }>;
}

/**
 * The access keys of `/api/me`, beside `authenticated` and `user`. The backend always sends all six (null included);
 * a backend from before RBAC sends none, which reads as roles off.
 */
export interface MeAccess {
  /** STAFF, MINGO, API_KEY, DEVICE, FAE or SYSTEM. */
  type?: string | null;
  /** `null` without a role, or for a role that no longer exists. Not for gating: `permissions` is. */
  role?: MeRole | null;
  /** Every area with its level. Shown in the UI at most, never gated on. */
  levels?: Array<{ area: string; level: string }> | null;
  customers?: MeCustomers | null;
  /** What the backend checks, Manage including View. Strings, so an area added after this build reads as unknown. */
  permissions?: string[] | null;
  /** `roles`: the backend runs roles (with the `roles` feature flag, the UI draws them). */
  features?: { roles?: boolean } | null;
}

type AccessRefusedListener = (permission: string | null) => void;

const accessRefusedListeners = new Set<AccessRefusedListener>();

/**
 * The backend refused a request for want of a permission (a GraphQL `FORBIDDEN`, a REST 403), or the gateway did
 * because the browser is signed in to another tenant (`isTenantMismatch`). The person's access or session may have
 * changed under the page, so the session asks `/me` again (`use-auth-session.ts`). `permission` is the one it named,
 * or `null` when a rule-based check, or the gateway, named none.
 */
export function noteAccessRefused(permission: string | null): void {
  for (const listener of accessRefusedListeners) listener(permission);
}

/** Subscribe to {@link noteAccessRefused}; returns the unsubscribe. */
export function onAccessRefused(listener: AccessRefusedListener): () => void {
  accessRefusedListeners.add(listener);
  return () => {
    accessRefusedListeners.delete(listener);
  };
}

/**
 * Nobody edits the role they hold. The Roles page closes it with these words; the backend's refusal reads the same when
 * the person was given the role after the page was read.
 */
export const OWN_ROLE_REASON = 'This is your own role: someone above you edits it';

/**
 * Why one person may not change, remove or give another's access, in the UI's words: on a menu row, and in the message
 * of a refused change ({@link nameRefusedPermissions}).
 */
const ACCESS_REFUSAL_REASONS = {
  NO_ACCESS: 'You have no role that can change access',
  NO_PERMISSION: needsPermissionReason('USERS_AND_ROLES_MANAGE'),
  SELF: 'You cannot change your own access',
  OWN_ROLE: OWN_ROLE_REASON,
  OWNER: 'The Owner cannot be changed or deleted',
  NOT_ACTIVE: 'This person is no longer active',
  ABOVE_YOUR_ACCESS: 'This person has more access than you',
  ROLE_ABOVE_YOURS: 'This role allows more than your own',
  CUSTOMERS_OUTSIDE_YOURS: 'You can give only the customers you have yourself',
  ROLES_NOT_ENABLED: 'Only the Admin role can be given here',
} satisfies Record<AccessRefusal, string>;

/** Those words; undefined for a refusal this build does not know. */
export function accessRefusalReason(refusal: string | null | undefined): string | undefined {
  return presentationFor(ACCESS_REFUSAL_REASONS, refusal);
}

/** The role or customers may not be given: what the person may give is not what the page read. */
const GRANT_REFUSALS: ReadonlySet<unknown> = new Set([
  'GRANT_NOT_ALLOWED',
  'ROLE_NOT_FOUND',
  'ROLES_NOT_ENABLED',
  'CUSTOMER_SCOPE_NOT_ENABLED',
]);

export function isGrantRefusal(code: unknown): boolean {
  return GRANT_REFUSALS.has(code);
}

/** A GraphQL error as the backend sends it: the parts the refusal handling reads. */
interface GraphqlErrorEntry {
  message?: unknown;
  extensions?: { code?: unknown; permission?: unknown; reason?: unknown } | null;
}

/**
 * A refused permission check (`FORBIDDEN`) says which permission it needed (`extensions.permission`) when one
 * catalogue permission applies. Its message is replaced with one naming it, here, so every toast and error state that
 * already shows the backend's message names the permission without a change of its own; and the session asks `/me`
 * again, since the person's access may have changed under the page. A refusal that names none keeps its message.
 *
 * A refused grant ({@link isGrantRefusal}) is read the same way: the reason it names (`extensions.reason`) in the UI's
 * words, and `/me` again.
 */
export function nameRefusedPermissions(errors: unknown): void {
  if (!Array.isArray(errors)) return;
  let refused = false;
  let named: string | null = null;
  for (const entry of errors as Array<GraphqlErrorEntry | null>) {
    const code = entry?.extensions?.code;
    if (!entry?.extensions || (code !== 'FORBIDDEN' && !isGrantRefusal(code))) continue;
    refused = true;
    const { reason } = entry.extensions;
    const inWords = typeof reason === 'string' ? accessRefusalReason(reason) : undefined;
    if (inWords) entry.message = inWords;
    const permission = entry.extensions.permission;
    if (typeof permission === 'string' && permission) {
      entry.message = permissionDeniedMessage(permission);
      named ??= permission;
    }
  }
  if (refused) noteAccessRefused(named);
}

/**
 * The backend refused the request behind this error (`FORBIDDEN`): asking again gets the same answer, so it is never
 * retried ({@link retryUnlessRefused}, `sessionRetry`). A raw-POST read has to keep the code on the error it throws, as
 * `extractGraphQlData` does.
 */
export function isAccessRefusal(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (error as { code?: unknown }).code === 'FORBIDDEN' || getRelayErrorCodes(error).includes('FORBIDDEN');
}

/**
 * A query's `retry`: up to `limit` more tries, none once the backend refused. The client's default (`query-client.ts`)
 * is this one; a query with a count of its own says it through it too, or a refusal is asked `limit` more times.
 */
export function retryUnlessRefused(limit: number): (failureCount: number, error: Error) => boolean {
  return (failureCount, error) => failureCount < limit && !isAccessRefusal(error);
}
