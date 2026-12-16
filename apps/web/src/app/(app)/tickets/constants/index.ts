// Dialog constants and enums
//
// Wire-protocol enums (MESSAGE_TYPE / CHAT_TYPE / OWNER_TYPE /
// APPROVAL_STATUS) are re-exported from the lib SSOT
// (@flamingo-stack/openframe-frontend-core) — value-identical on every key
// this app used. Notes:
//
// - Lib MESSAGE_TYPE is an 18-key superset of the 10-key local const it
//   replaces (adds THINKING, AI_METADATA, TOKEN_USAGE, compaction,
//   DIRECT_MESSAGE, DIALOG_CLOSED, ...). Intentional — app switches
//   tolerate unknown types.
// - Lib APPROVAL_STATUS adds PENDING and CANCELLED. CANCELLED
//   reconciliation: this app's NATS wire never carries a cancelled
//   resolution — APPROVAL_RESULT chunks encode a boolean `approved`, and
//   the lib's `createMingoDecoder` maps it to 'approved' | 'rejected' only,
//   exactly like the legacy `parseChunkToAction` did. So cancelled chunks
//   were never received before and still cannot be produced on this wire;
//   the widened type only matters for shared lib signatures
//   (ChatApprovalStatus). No UI for it exists here by design.

import type { ChatApprovalStatus } from '@flamingo-stack/openframe-frontend-core';

export {
  APPROVAL_STATUS,
  CHAT_TYPE,
  type ChatType,
  MESSAGE_TYPE,
  type MessageType,
  OWNER_TYPE,
  type OwnerType,
} from '@flamingo-stack/openframe-frontend-core';

export type ApprovalStatus = ChatApprovalStatus;

export const DIALOG_MODE = {
  AI: 'AI',
  DIRECT: 'DIRECT',
} as const;

export type DialogModeValue = (typeof DIALOG_MODE)[keyof typeof DIALOG_MODE];

/**
 * Why an ADMIN dialog was opened (`CreateDialogInput.intent`). The server greets
 * with a canned first message for it and steers every turn toward creating that
 * one entity; a dialog without an intent is an ordinary chat.
 */
export const DIALOG_INTENT = {
  CREATE_SCRIPT: 'CREATE_SCRIPT',
  CREATE_SCRIPT_SCHEDULE: 'CREATE_SCRIPT_SCHEDULE',
  CREATE_POLICY: 'CREATE_POLICY',
  CREATE_PROFILE: 'CREATE_PROFILE',
  CREATE_TICKET: 'CREATE_TICKET',
  CREATE_KB_ARTICLE: 'CREATE_KB_ARTICLE',
} as const;

export type DialogIntent = (typeof DIALOG_INTENT)[keyof typeof DIALOG_INTENT];

export const ASSISTANT_CONFIG = {
  FAE: {
    type: 'fae' as const,
    name: 'Fae',
  },
  MINGO: {
    type: 'mingo' as const,
    name: 'Mingo',
  },
} as const;

export type AssistantType = (typeof ASSISTANT_CONFIG)[keyof typeof ASSISTANT_CONFIG]['type'];

export const CREATION_SOURCE = {
  FAE_FORM: 'FAE_FORM',
  FAE_DIALOG: 'FAE_DIALOG',
  ADMIN_DASHBOARD: 'ADMIN_DASHBOARD',
  /** A forwarded email (email-to-ticket): served only where the backend runs it. */
  EMAIL: 'EMAIL',
} as const;

export type CreationSource = (typeof CREATION_SOURCE)[keyof typeof CREATION_SOURCE];

export const API_ENDPOINTS = {
  GRAPHQL: '/chat/graphql',
} as const;

/** `CreateTicketInput.assignedDeviceIds` takes at most this many; a bigger incident sends its first ones. */
export const MAX_TICKET_DEVICES = 50;

/**
 * How long a chat request about files may take: the ai-agent reads files whole (up to 20 MB each) before it answers
 * `complete` (the one file) and a send with files (every file the chat's model sees), which the client's default 30 s
 * does not always cover. Past it the client would report a failure for a request the server goes on to accept.
 */
export const CHAT_FILE_REQUEST_TIMEOUT_MS = 120_000;

export const NATS_TOPICS = {
  MESSAGE: 'message',
  ADMIN_MESSAGE: 'admin-message',
} as const;

export type NatsMessageType = (typeof NATS_TOPICS)[keyof typeof NATS_TOPICS];

export const NETWORK_CONFIG = {
  SHARED_CLOSE_DELAY_MS: 3000,
  CONNECT_TIMEOUT_MS: 10_000,
  RECONNECT_TIME_WAIT_MS: 2000,
  PING_INTERVAL_MS: 30_000,
  MAX_PING_OUT: 3,
  DEFAULT_MESSAGE_LIMIT: 50,
  POLL_MESSAGE_LIMIT: 10,
} as const;
