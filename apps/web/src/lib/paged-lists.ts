/**
 * What each paged list's API can do for the Prev / Next pager (`useCursorPager` in the core lib). One place, so a list
 * gains server-side Prev in one line when the backend task CU-17tkuw68auf lands for it.
 *
 * - `serverPrev`: `last` / `before` return the page BEFORE the cursor, in display order. Off where the API pages
 *   forward only (no `last/before` in the schema), where `before: startCursor` reloads the same page (page-index
 *   cursors, `PageCursors`), and where `before` is accepted but the NEXT page comes back (devices, assignedDevices,
 *   availableDevices, logs: `before` must never be sent there until the backend fix).
 * - `reliableHasPrev`: `hasPreviousPage` is false on a forward page 2+ only when the server ignored the cursor and
 *   answered page 1, so the pager can catch that silent fallback (`isStaleCursorPage`). On where the backend code was
 *   read to set it from the page index; off elsewhere until checked.
 *
 * The pager pages back through browser history everywhere; these only decide Prev on a shared link.
 *
 * Backend task CU-17tkuw68auf (backward paging and an `INVALID_CURSOR` error on the list APIs) runs on SaaS (qa,
 * stage and prod since 2026-11-26). The OSS tenant pins an older oss-lib, where `before` on devices still returns the
 * NEXT page, so an oss-lib list it fixed pages back on the server only in SaaS mode (`saasOnly`). A row flips to
 * `serverPrev` here, list by list, after the deployed schema shows `last` / `before` on that list and a page back
 * returns the rows before the cursor.
 */

import { isSaasTenantMode } from './app-mode';

export interface PagedListCaps {
  serverPrev: boolean;
  reliableHasPrev: boolean;
}

const FORWARD_ONLY: PagedListCaps = { serverPrev: false, reliableHasPrev: false };
const SERVER_PREV: PagedListCaps = { serverPrev: true, reliableHasPrev: false };
/**
 * Page-index cursors (`PageCursors`): a cursor the server cannot read decodes to page 0 and answers page 1, and
 * `hasPreviousPage` is `page > 0` (`SoftwareInventoryService`, `VulnerabilityInventoryService`,
 * `TenantSoftwareReadModelQuery`, `SoftwareActionService`), so page 2+ saying "nothing before" is that fallback.
 */
const PAGE_INDEX: PagedListCaps = { serverPrev: false, reliableHasPrev: true };

/**
 * A list CU-17tkuw68auf fixed in oss-lib: back on the server in SaaS mode only (the OSS tenant's older oss-lib
 * answers `before` with the next page). Read when a table mounts, so the mode is known by then.
 */
function saasOnly(caps: PagedListCaps): PagedListCaps {
  return isSaasTenantMode() ? caps : FORWARD_ONLY;
}

export const PAGED_LISTS = {
  // Group A: last/before works.
  scriptExecutions: SERVER_PREV,
  scheduleExecutions: SERVER_PREV,
  scheduleRuns: SERVER_PREV,
  // The scripts table sends no sort, so its cursor always follows the default order `before` pages back on.
  scripts: SERVER_PREV,
  scriptSchedules: SERVER_PREV,
  // Customers: `organizations` pages back on every backend (oss-lib since 2026-03); a refused cursor is an error.
  organizations: SERVER_PREV,
  // A cursor the server cannot read decodes to none: page 1, with `hasPreviousPage` false (`NotificationService`).
  notifications: { serverPrev: true, reliableHasPrev: true },
  // `/chat/graphql` (SaaS only): keyset cursors carry the sort, and one from another sort is `INVALID_CURSOR`.
  tickets: SERVER_PREV,
  // Group B: page-index cursors; `before: startCursor` reloads the same page until the backend fix.
  softwares: PAGE_INDEX,
  vulnerabilities: PAGE_INDEX,
  softwareActions: PAGE_INDEX,
  softwareDevices: PAGE_INDEX,
  softwareVulnerabilities: PAGE_INDEX,
  vulnerabilityDevices: PAGE_INDEX,
  deviceSoftware: PAGE_INDEX,
  deviceVulnerabilities: PAGE_INDEX,
  // Group C: `before` returns the NEXT page on the OSS tenant's oss-lib. Never send it there.
  get devices(): PagedListCaps {
    return saasOnly(SERVER_PREV);
  },
  assignedDevices: FORWARD_ONLY,
  logs: FORWARD_ONLY,
  // Group D: forward only in the schema.
  users: FORWARD_ONLY,
  timeEntries: FORWARD_ONLY,
  remoteSessions: FORWARD_ONLY,
  invitations: FORWARD_ONLY,
  knowledgeBaseItems: FORWARD_ONLY,
  archivedArticles: FORWARD_ONLY,
  assignedItems: FORWARD_ONLY,
  insights: FORWARD_ONLY,
  directoryConnections: FORWARD_ONLY,
  directoryUsers: FORWARD_ONLY,
  directoryGroups: FORWARD_ONLY,
  groupMembers: FORWARD_ONLY,
  accountGroups: FORWARD_ONLY,
  mailboxes: FORWARD_ONLY,
  emailBlockList: FORWARD_ONLY,
  heldEmails: FORWARD_ONLY,
  // The Mingo archive: the lib's dialog reader asks forward only and returns no start cursor.
  archivedDialogs: FORWARD_ONLY,
} as const satisfies Record<string, PagedListCaps>;

export type PagedListId = keyof typeof PAGED_LISTS;
