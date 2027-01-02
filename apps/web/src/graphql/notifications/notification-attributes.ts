/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import {
  type ApprovalToolCallMeta,
  isApprovalNotificationType,
  MINGO_APPROVAL_REQUEST_TYPE,
  TICKET_APPROVAL_REQUEST_TYPE,
} from '@flamingo-stack/openframe-frontend-core';

/**
 * The notification contract as plain data: the flat `type` + `attributes` pair the backend
 * spec catalog emits.
 *
 * Deliberately free of Relay. `notifications-helpers` owns the fragment and evaluates a
 * `graphql` tag at module scope, which anything importing it inherits — including the route
 * mapping, which runs on transports (a cold-start push tap) that have no Relay in play.
 */

/**
 * The approval types and the gate on them live in the core lib, because its approval tile
 * is what reads them; re-exported so the app has one import for the contract.
 */
export { isApprovalNotificationType, MINGO_APPROVAL_REQUEST_TYPE, TICKET_APPROVAL_REQUEST_TYPE };

/**
 * The incident family of backend `TenantNotificationType`s: one emission per detection,
 * then one per status transition, all naming the same incident. The label a card shows is
 * the type as-is - the client never rewrites a backend name.
 */
export const INCIDENT_DETECTED_TYPE = 'INCIDENT_DETECTED';

const INCIDENT_TYPE_PREFIX = 'INCIDENT_';

/**
 * A release asks the directory providers for permissions the connected tenants have not granted;
 * sent once per revision to every active admin. Names no entity: `attributes.providers` is the
 * comma-joined provider list, and the action is the tenant list.
 */
export const NEW_PERMISSIONS_REQUIRED_TYPE = 'NEW_PERMISSIONS_REQUIRED';

/**
 * A customer bound to directories was archived or deleted, and its rules still matched users; sent to every active
 * admin. `attributes.connections` is a JSON list of the directories concerned (`{ id, name, provider, userCount }`).
 */
export const DIRECTORY_CUSTOMER_DEACTIVATED_TYPE = 'DIRECTORY_CUSTOMER_DEACTIVATED';

/**
 * A group or org unit a customer's rule names was deleted in the directory; sent to every active admin after the
 * sync. `attributes.connectionId` is the directory whose rule it was.
 */
export const DIRECTORY_RULE_VALUE_REMOVED_TYPE = 'DIRECTORY_RULE_VALUE_REMOVED';

/**
 * The Remote Sessions recording family, by what each card opens: a recording that is about
 * to go or was released by someone else opens that recording (`recordingId`); a session that
 * left no recording opens its device's Remote Sessions tab (`deviceId`); the tenant's
 * recording storage opens the Remote Sessions page of every device.
 */
export const RECORDING_NOTIFICATION_TYPES = {
  expiresIn7Days: 'RECORDING_EXPIRES_IN_7_DAYS',
  aboutToBeDeleted: 'RECORDING_ABOUT_TO_BE_DELETED',
  keepReleasedBySomeoneElse: 'KEEP_RELEASED_BY_SOMEONE_ELSE',
  failed: 'RECORDING_FAILED',
  storageNearlyFull: 'RECORDING_STORAGE_NEARLY_FULL',
  storageFull: 'RECORDING_STORAGE_FULL',
} as const;

const RECORDING_TYPES: ReadonlySet<string> = new Set([
  RECORDING_NOTIFICATION_TYPES.expiresIn7Days,
  RECORDING_NOTIFICATION_TYPES.aboutToBeDeleted,
  RECORDING_NOTIFICATION_TYPES.keepReleasedBySomeoneElse,
]);

const RECORDING_STORAGE_TYPES: ReadonlySet<string> = new Set([
  RECORDING_NOTIFICATION_TYPES.storageNearlyFull,
  RECORDING_NOTIFICATION_TYPES.storageFull,
]);

/** A card about one recording; it carries the recording's `recordingId`. */
export function isRecordingNotificationType(type: unknown): type is string {
  return typeof type === 'string' && RECORDING_TYPES.has(type);
}

/** A card about the tenant's recording storage; it names no entity. */
export function isRecordingStorageNotificationType(type: unknown): type is string {
  return typeof type === 'string' && RECORDING_STORAGE_TYPES.has(type);
}

/** The email-to-ticket notices about one mailbox; each carries the mailbox's `mailboxId`, its stored id. */
export const MAILBOX_NOTIFICATION_TYPES = {
  notReceiving: 'MAILBOX_NOT_RECEIVING',
  receivingAgain: 'MAILBOX_RECEIVING_AGAIN',
  cannotSend: 'MAILBOX_CANNOT_SEND',
} as const;

const MAILBOX_TYPES: ReadonlySet<string> = new Set(Object.values(MAILBOX_NOTIFICATION_TYPES));

/** A card about one support mailbox. */
export function isMailboxNotificationType(type: unknown): type is string {
  return typeof type === 'string' && MAILBOX_TYPES.has(type);
}

/** Emails wait for a technician's decision on Tickets on Hold; names no entity. */
export const HELD_EMAILS_WAITING_TYPE = 'HELD_EMAILS_WAITING';

/**
 * What a Windows PC answered to a lock or a wipe; each carries the PC's `machineId`, not the `deviceId` a
 * recording card names it by.
 */
export const DEVICE_MDM_RESULT_TYPES = {
  locked: 'DEVICE_LOCKED',
  wiped: 'DEVICE_WIPED',
  wipeFailed: 'WIPE_FAILED',
} as const;

const DEVICE_MDM_RESULT_TYPE_SET: ReadonlySet<string> = new Set(Object.values(DEVICE_MDM_RESULT_TYPES));

/** A card about a lock or a wipe one device answered. */
export function isDeviceMdmResultNotificationType(type: unknown): type is string {
  return typeof type === 'string' && DEVICE_MDM_RESULT_TYPE_SET.has(type);
}

/**
 * True for any member of the family, including one this release has never heard of: the
 * family shares a prefix by backend convention, and a transition added later should still
 * look and route like its siblings rather than fall back to a generic tile.
 */
export function isIncidentNotificationType(type: unknown): type is string {
  return typeof type === 'string' && type.startsWith(INCIDENT_TYPE_PREFIX);
}

/** The detection itself, as opposed to a status transition - the one card drawn by severity. */
export function isIncidentDetectedType(type: unknown): boolean {
  return type === INCIDENT_DETECTED_TYPE;
}

/**
 * Attribute keys this app reads out of the flat `attributes` map. Every other key the
 * backend sends rides along into `meta` untouched — the catalog adds facts (ticketNumber,
 * actorName, machineId, …) without a client release, and dropping them here would be the
 * one thing that makes that not true.
 */
export const NOTIFICATION_ATTR = {
  ticketId: 'ticketId',
  dialogId: 'dialogId',
  insightId: 'insightId',
  /** The incident's own `InsightSeverity` (CRITICAL … INFO), on every insight type. */
  insightSeverity: 'insightSeverity',
  approvalRequestId: 'approvalRequestId',
  approvalType: 'approvalType',
  resolution: 'resolution',
  resolvedByName: 'resolvedByName',
  toolCalls: 'toolCalls',
  /** The file a recording card opens: the session's first one. */
  recordingId: 'recordingId',
  /** The device (machine id) a recording card is about. */
  deviceId: 'deviceId',
  /** The device a lock or wipe result card is about (`DEVICE_MDM_RESULT_TYPES`). */
  machineId: 'machineId',
  /** The page an announcement opens on tap: an absolute https URL of at most 1,024 characters (management-api). */
  link: 'link',
  /** The support mailbox a mailbox card is about. */
  mailboxId: 'mailboxId',
  /** The directory connection a rule-value card is about. */
  connectionId: 'connectionId',
  /** The directory connections a deactivated-customer card is about: a JSON list (`readConnectionIds`). */
  connections: 'connections',
  destination: 'destination',
  organizationId: 'organizationId',
} as const;

/**
 * The ids of a `connections` attribute (a JSON list of `{ id, … }`), in its order. Anything else — no attribute, a push
 * that dropped the blob, a malformed one — is no ids.
 */
export function readConnectionIds(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap(row => {
    const id: unknown = row && typeof row === 'object' ? (row as { id?: unknown }).id : undefined;
    return typeof id === 'string' && id ? [id] : [];
  });
}

/**
 * Narrow the `attributes` JSON scalar (typed `any` by relay-compiler) to the flat
 * string map the contract promises. Non-string values and empty strings are dropped:
 * the contract says an absent fact is a MISSING KEY, so an empty string would otherwise
 * read as a present-but-blank id and route somewhere that doesn't exist.
 */
export function readNotificationAttributes(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const attributes: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === 'string' && raw !== '') attributes[key] = raw;
  }
  return attributes;
}

/**
 * Backend `ApprovalResolution` values that mean the request is settled. PENDING is
 * deliberately NOT one of them: the attribute map carries the key from the start
 * (`PENDING` on a freshly emitted request), so a truthiness check would retire every
 * approval to the read list the moment any UPDATED push touched it — the card would
 * vanish from the drawer still awaiting a decision.
 */
const TERMINAL_APPROVAL_RESOLUTIONS: ReadonlySet<string> = new Set(['APPROVED', 'REJECTED', 'CANCELLED']);

export function isApprovalResolved(resolution: unknown): boolean {
  return typeof resolution === 'string' && TERMINAL_APPROVAL_RESOLUTIONS.has(resolution.toUpperCase());
}

/**
 * One tool call of an approval, read defensively into the lib's shape: from a
 * notification's `toolCalls` attribute, or from a `PendingApproval.toolCalls` the chat
 * service returns (the Needs approval page draws both through the same tile).
 */
export function normalizeToolCall(raw: unknown): ApprovalToolCallMeta {
  const call = (raw ?? {}) as Record<string, unknown>;
  return {
    toolExecutionRequestId: typeof call.toolExecutionRequestId === 'string' ? call.toolExecutionRequestId : null,
    toolName: typeof call.toolName === 'string' ? call.toolName : '',
    toolTitle: typeof call.toolTitle === 'string' ? call.toolTitle : null,
    toolExplanation: typeof call.toolExplanation === 'string' ? call.toolExplanation : null,
    toolType: typeof call.toolType === 'string' ? call.toolType : null,
    requiresApproval: Boolean(call.requiresApproval),
    approvalType: typeof call.approvalType === 'string' ? call.approvalType : null,
    toolCallArguments:
      call.toolCallArguments && typeof call.toolCallArguments === 'object'
        ? (call.toolCallArguments as Record<string, unknown>)
        : null,
    // Wire shape: the core lib normalizes it into the approval batch.
    ...(call.policyReview ? { policyReview: call.policyReview } : {}),
  };
}

/**
 * `attributes.toolCalls` is a JSON-encoded array inside a string (every attribute value is
 * a string). Malformed input yields an empty list rather than throwing: a broken tool list
 * must not take the whole notification down with it.
 */
export function parseAttributeToolCalls(raw: string | undefined): ApprovalToolCallMeta[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeToolCall) : [];
  } catch {
    return [];
  }
}
