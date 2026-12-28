/**
 * What each paged list's API can do for the Prev / Next pager (`useCursorPager` in the core lib). One place, so a list
 * gains server-side Prev in one line once its backend pages back.
 *
 * - `serverPrev`: `last` / `before` return the page BEFORE the cursor, in display order. Off where the API pages
 *   forward only (no `last/before` in the schema), and on the OSS tenant wherever its older oss-lib answers `before`
 *   with the wrong page. A list with it on declares `$last` / `$before` in its query and spreads the pager's variables
 *   whole; one without it reads through `forwardPage`.
 * - `reliableHasPrev`: `hasPreviousPage` is false on a forward page 2+ only when the server ignored the cursor and
 *   answered page 1, so the pager can catch that silent fallback (`isStaleCursorPage`). On where the backend code was
 *   read to set it from the page index; off elsewhere until checked.
 *
 * The pager pages back through browser history everywhere; these only decide Prev on a shared link.
 *
 * Backward paging and an `INVALID_CURSOR` error on the list APIs (CU-17tkuw68auf: oss-lib 7.3.44, saas-lib 4.8.12,
 * saas-tenant 1.7.84) run on SaaS. The OSS tenant pins an older oss-lib (7.0.x) where `before` on devices, logs and
 * assigned devices returns the NEXT page and `before` on the page-index lists reloads the same page, so an oss-lib list
 * pages back on the server only in SaaS mode (`saasOnly`); the pager leaves `last` / `before` null there. The OSS
 * tenant is no longer supported, so its schema does not bound what these queries declare.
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
/** A page-index list that pages back: `last` / `before: startCursor` reads the page before (`last` needs `before`). */
const PAGE_INDEX_BACK: PagedListCaps = { serverPrev: true, reliableHasPrev: true };

/**
 * A list CU-17tkuw68auf fixed in oss-lib: `caps` in SaaS mode, `oss` on the OSS tenant, whose older oss-lib answers
 * `before` with the wrong page. Read when a table mounts (the getters below), so the mode is known by then.
 */
function saasOnly(caps: PagedListCaps, oss: PagedListCaps = FORWARD_ONLY): PagedListCaps {
  return isSaasTenantMode() ? caps : oss;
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
  // Page-index cursors (CU-17tkuw68auf): `before: startCursor` reads the page before it in SaaS mode; the OSS tenant's
  // oss-lib reloads the same page.
  get softwares(): PagedListCaps {
    return saasOnly(PAGE_INDEX_BACK, PAGE_INDEX);
  },
  get vulnerabilities(): PagedListCaps {
    return saasOnly(PAGE_INDEX_BACK, PAGE_INDEX);
  },
  get softwareActions(): PagedListCaps {
    return saasOnly(PAGE_INDEX_BACK, PAGE_INDEX);
  },
  get softwareDevices(): PagedListCaps {
    return saasOnly(PAGE_INDEX_BACK, PAGE_INDEX);
  },
  get softwareVulnerabilities(): PagedListCaps {
    return saasOnly(PAGE_INDEX_BACK, PAGE_INDEX);
  },
  get vulnerabilityDevices(): PagedListCaps {
    return saasOnly(PAGE_INDEX_BACK, PAGE_INDEX);
  },
  get deviceSoftware(): PagedListCaps {
    return saasOnly(PAGE_INDEX_BACK, PAGE_INDEX);
  },
  get deviceVulnerabilities(): PagedListCaps {
    return saasOnly(PAGE_INDEX_BACK, PAGE_INDEX);
  },
  // Keyset lists in oss-lib: on the OSS tenant `before` returns the NEXT page there, or is not in its schema at all.
  get devices(): PagedListCaps {
    return saasOnly(SERVER_PREV);
  },
  get assignedDevices(): PagedListCaps {
    return saasOnly(SERVER_PREV);
  },
  get logs(): PagedListCaps {
    return saasOnly(SERVER_PREV);
  },
  get users(): PagedListCaps {
    return saasOnly(SERVER_PREV);
  },
  get invitations(): PagedListCaps {
    return saasOnly(SERVER_PREV);
  },
  get timeEntries(): PagedListCaps {
    return saasOnly(SERVER_PREV);
  },
  get knowledgeBaseItems(): PagedListCaps {
    return saasOnly(SERVER_PREV);
  },
  get archivedArticles(): PagedListCaps {
    return saasOnly(SERVER_PREV);
  },
  get assignedItems(): PagedListCaps {
    return saasOnly(SERVER_PREV);
  },
  // SaaS only (saas-tenant's schema).
  remoteSessions: SERVER_PREV,
  insights: SERVER_PREV,
  insightGroups: SERVER_PREV,
  // Forward only in the schema.
  // The audit log (`auditEvents`): `first` / `after`, newest first; `hasPreviousPage` not checked yet.
  auditEvents: FORWARD_ONLY,
  directoryConnections: FORWARD_ONLY,
  directoryUsers: FORWARD_ONLY,
  // Client identity (`client-identity`): the Users list on profiles, and its Left out rows. `first` / `after` only.
  profiles: FORWARD_ONLY,
  leftOutAccounts: FORWARD_ONLY,
  // A customer's possible duplicates (`possibleDuplicates`), oldest first: `first` / `after` only.
  possibleDuplicates: FORWARD_ONLY,
  // Logs › Access changes (`accessChanges`), newest first: `first` / `after` only.
  accessChanges: FORWARD_ONLY,
  directoryGroups: FORWARD_ONLY,
  groupMembers: FORWARD_ONLY,
  accountGroups: FORWARD_ONLY,
  mailboxes: FORWARD_ONLY,
  emailBlockList: FORWARD_ONLY,
  heldEmails: FORWARD_ONLY,
  // An incident's What Was Done (saas-api `/v1/incidents/{groupId}/activity`): `after` only, newest first.
  incidentActivity: FORWARD_ONLY,
  // OS patching (`os-patching`): the updates, one update's devices, one device's updates, a version's devices and the devices a policy can
  // take that are not in it yet. `first` / `after` only.
  osUpdates: FORWARD_ONLY,
  osUpdateDevices: FORWARD_ONLY,
  deviceOsUpdates: FORWARD_ONLY,
  osAssignableDevices: FORWARD_ONLY,
  // Windows configuration profiles: keyset on the profile's name, `last` / `before` page back (oss-lib #3339).
  mdmProfiles: SERVER_PREV,
  // One profile's devices: `first` / `after` only.
  mdmProfileDevices: FORWARD_ONLY,
  // The PCs that must encrypt (`windowsDiskEncryptionDevices`): `first` / `after` only, failed first.
  diskEncryptionDevices: FORWARD_ONLY,
  // The Mingo archive: the lib's dialog reader asks forward only and returns no start cursor.
  archivedDialogs: FORWARD_ONLY,
  // Mingo Memory (`mingoMemoryEntries`, `/chat/graphql`): `first` / `after` keyset cursors bound to the filter.
  mingoMemory: FORWARD_ONLY,
} as const satisfies Record<string, PagedListCaps>;

export type PagedListId = keyof typeof PAGED_LISTS;
