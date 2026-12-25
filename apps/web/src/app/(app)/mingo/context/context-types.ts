import { OPENFRAME_RECORD_KIND, type OpenFrameRecordKind } from '@flamingo-stack/openframe-frontend-core/chat-protocol';

/**
 * Mingo entity-context types shared across the host's context layer (the
 * picker config, the recent-views store, and the send payload).
 *
 * The backend message payload (the `sendMessage` mutation) carries context as
 * `{ type, id }` pairs — see `ContextRef`. The picker/store keep a `label`
 * alongside for display (chips + the dev window); the label is stripped when
 * building the wire payload.
 *
 * The kinds and each kind's record type (the `<type>` of its record link) are
 * the lib's ONE table of OpenFrame record types (`OPENFRAME_RECORD_KIND`,
 * `OPENFRAME_RECORD_TYPE` in `chat-protocol`), imported from there wherever they
 * are used. The agent's `ContextItemType` matches them by name. To add a kind:
 * add it there, then wire its label/icon in `MINGO_CONTEXT_ENTITY_TYPES` and its
 * fetcher in `FETCHERS` (both in `context-sources.tsx`). The TS
 * `Record<OpenFrameRecordKind, …>` on `FETCHERS` makes a missing entry a compile error.
 */

/**
 * Relay `__typename` for the GraphQL-resolvable kinds. Used ONLY to round-trip a
 * raw db id back to a Relay global id (`base64("<typename>:<rawId>")`, see
 * `@/lib/relay-id`) right before a client-side `node(id:)` fetch in the chips.
 *
 * TEMPORARY (intentional hack): record links AND contextItems carry RAW database ids
 * (that's what the backend context resolvers expect, and
 * what we store + send on the wire). But Relay's store is keyed by GLOBAL id, so
 * each chip must re-encode the raw id before fetching. On the way IN (manual
 * context-add in the picker) we do the inverse: take the GraphQL node's global
 * `id`, `decodeGlobalId` it, and store the decoded raw id. This typename map
 * never leaves the client. The remaining REST kinds (user/policy/query/ticket)
 * resolve via their own REST fetchers and have NO entry here — nor do SOFTWARE
 * and VULNERABILITY, whose stored id already IS what their query takes. Drop
 * this whole dance once the backend speaks global ids end-to-end for context.
 */
export const CONTEXT_RELAY_TYPENAME: Partial<Record<OpenFrameRecordKind, string>> = {
  DEVICE: 'Machine',
  ORGANIZATION: 'Organization',
  KB_ARTICLE: 'KnowledgeBaseItem',
  KB_FOLDER: 'KnowledgeBaseItem',
  SCRIPT: 'Script',
  SCHEDULED_SCRIPT: 'ScriptSchedule',
  USER: 'User',
  // An INSIGHT reference carries the STORED id (what the ai-agent's resolver looks
  // up); the chip re-encodes it through `ensureGlobalIdForType('Insight', …)` for
  // the `insight(id:)` query, which takes the global handle.
  INSIGHT: 'Insight',
};

export const MDM_PROFILE_CONTEXT_KIND = 'MDM_PROFILE';
export const MDM_PROFILE_RECORD_TYPE = 'mdm-profile';
/** An audit event: the record of its own page, never offered in the picker (`MINGO_VIEW_ENTITY_TYPES`). */
export const AUDIT_EVENT_CONTEXT_KIND = 'AUDIT_EVENT';
export type ContextEntityKind = OpenFrameRecordKind | typeof MDM_PROFILE_CONTEXT_KIND | typeof AUDIT_EVENT_CONTEXT_KIND;

/** The module flags a context kind or a page's name depends on; one left out is off. */
export interface ContextKindFlags {
  windowsMdmProfiles?: boolean;
  auditLog?: boolean;
}

/**
 * Whether a context kind may be offered, kept or sent: a configuration profile only while profiles are on here, an
 * audit event only while the audit log is. The agent rejects a whole message over a kind it does not know.
 */
export function isContextKindAvailable(
  type: string,
  { windowsMdmProfiles = false, auditLog = false }: ContextKindFlags,
): boolean {
  if (type === MDM_PROFILE_CONTEXT_KIND) return windowsMdmProfiles;
  if (type === AUDIT_EVENT_CONTEXT_KIND) return auditLog;
  return true;
}

/**
 * The kinds read from Fleet. Only the Owner and Admins pass the gateway's Fleet proxy until 17tkuw6b737 checks it
 * against permissions, so the picker offers them, and a chip reads them, only for a role it lets through.
 */
export const FLEET_RECORD_KINDS: readonly OpenFrameRecordKind[] = [
  OPENFRAME_RECORD_KIND.POLICY,
  OPENFRAME_RECORD_KIND.QUERY,
];

/** Minimal wire shape for `contextItems` / `currentView` / `recentViews`. */
export interface ContextRef {
  type: ContextEntityKind;
  id: string;
}

/**
 * The detail page an open view was set on: its path (no trailing slash) and its `?id=`. A chat page
 * finds the record of the page it was opened from by it (`openerView`), whatever tab or filter that
 * page showed then.
 */
export interface ViewPage {
  path: string;
  id: string | null;
}

/** A context ref enriched with display metadata (label + optional secondary
 *  line). Persisted in the recent-views store and rendered in the dev window. */
export interface ContextRefWithLabel extends ContextRef {
  label: string;
  description?: string;
  /** The page it was the open view of (`useTrackOpenView`); never sent. */
  page?: ViewPage;
}

/** Limits from the spec. */
export const CONTEXT_ITEMS_MAX = 10;
export const RECENT_VIEWS_MAX = 5;
