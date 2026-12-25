import { clientOutdatedFilter, TRASH_STATUSES } from '@flamingo-stack/openframe-frontend-core/components/features';
/**
 * The page a Mingo message is sent from, as the ai-agent's `currentPage` (what kind of
 * page and its name) and, on a list, `currentList` (which list and its filters). Read
 * from the URL at send time: list filters already live there (`useApiParams`), so no
 * page has to report anything, and a chat in the sheet is about the page under it.
 *
 * One table, by exact pathname. A page not in it is `OTHER`, named after its sidebar
 * module, never left out: Mingo still learns where the user is.
 */

import { type NavModuleId, navModuleLabel, navModuleOf } from '@/lib/navigation-config';
import { routes } from '@/lib/routes';
import { readDeviceStatusPicks } from '../../devices/utils/device-status-picks';
import { auditPageOf } from '../../logs-page/audit/lib/audit-mingo';
import { mingoCustomizationViewOf } from '../../settings/ai-settings/mingo-customization-views';
import type { ListModule, MessageListRef, MessagePageRef } from '../../tickets/services/ticket-service.types';
import { MINGO_VIEW_ENTITY_TYPES } from './context-sources';
import {
  AUDIT_EVENT_CONTEXT_KIND,
  type ContextEntityKind,
  type ContextKindFlags,
  type ContextRefWithLabel,
  isContextKindAvailable,
  MDM_PROFILE_CONTEXT_KIND,
  type ViewPage,
} from './context-types';

/** The ai-agent's limits on these inputs: past one, the whole message is rejected. */
export const PAGE_CONTEXT_LIMITS = {
  title: 120,
  section: 64,
  search: 200,
  filters: 20,
  field: 64,
  values: 50,
  value: 256,
} as const;

export interface PageContext {
  currentPage: MessagePageRef;
  currentList?: MessageListRef;
}

interface ListPage {
  module: ListModule;
  nav: NavModuleId;
  /** A variant of the list, e.g. its archive, or the tab of its module the list is. */
  section?: string;
  /** The `tab` param is a filter on this list, and this is its value when the URL has none. */
  tabFilter?: string;
  /** A device list's status scope, as its page gives `DevicesPanel` (`statusOptions`); omitted for the Devices list. */
  statusOptions?: readonly string[];
}

const LIST_PAGES: Record<string, ListPage> = {
  '/devices': { module: 'DEVICES', nav: 'devices' },
  '/devices/trash': { module: 'DEVICES', nav: 'devices', section: 'trash', statusOptions: TRASH_STATUSES },
  '/customers': { module: 'CUSTOMERS', nav: 'organizations', tabFilter: 'active' },
  '/tickets': { module: 'TICKETS', nav: 'tickets' },
  '/tickets/archive': { module: 'TICKETS', nav: 'tickets', section: 'archive' },
  '/incidents': { module: 'INCIDENTS', nav: 'incidents', tabFilter: 'current' },
  '/scripts': { module: 'SCRIPTS', nav: 'scripts' },
  '/scripts/archived': { module: 'SCRIPTS', nav: 'scripts', section: 'archive' },
  '/scripts/schedules': { module: 'SCRIPT_SCHEDULES', nav: 'schedules' },
  '/scripts/schedules/archived': { module: 'SCRIPT_SCHEDULES', nav: 'schedules', section: 'archive' },
  '/logs-page': { module: 'LOGS', nav: 'logs' },
  '/software': { module: 'SOFTWARE', nav: 'software' },
  // A tab of Software, not a module of its own: Software · vulnerabilities, and the
  // list says which one it is.
  '/software/vulnerabilities': { module: 'VULNERABILITIES', nav: 'software', section: 'vulnerabilities' },
  '/knowledge-base': { module: 'KNOWLEDGE_BASE', nav: 'knowledge-base' },
  '/knowledge-base/archive': { module: 'KNOWLEDGE_BASE', nav: 'knowledge-base', section: 'archive' },
  '/cloud-tenant-management': { module: 'CLOUD_TENANTS', nav: 'integrations' },
  '/worktime': { module: 'TIME_ENTRIES', nav: 'worktime' },
};

/** Entity pages: their detail page registers the entity as `openView` (`useTrackOpenView`). */
const ENTITY_PAGES: Record<string, ContextEntityKind> = {
  '/devices/details': 'DEVICE',
  '/devices/details/remote-shell': 'DEVICE',
  '/devices/details/remote-desktop': 'DEVICE',
  '/devices/details/file-manager': 'DEVICE',
  '/devices/details/remote-session': 'DEVICE',
  '/customers/details': 'ORGANIZATION',
  '/scripts/details': 'SCRIPT',
  '/scripts/schedules/details': 'SCHEDULED_SCRIPT',
  [routes.monitoring.profileDetails]: MDM_PROFILE_CONTEXT_KIND,
  [routes.monitoring.profileEditPath]: MDM_PROFILE_CONTEXT_KIND,
  '/monitoring/policy': 'POLICY',
  '/monitoring/query': 'QUERY',
  '/tickets/dialog': 'TICKET',
  '/incidents/details': 'INSIGHT',
  '/knowledge-base/details': 'KB_ARTICLE',
  '/knowledge-base/folders': 'KB_FOLDER',
  '/software/details': 'SOFTWARE',
  '/software/vulnerability': 'VULNERABILITY',
  '/settings/employees/details': 'USER',
  [routes.logs.auditEventPath]: AUDIT_EVENT_CONTEXT_KIND,
};

/** Pages that are neither a list nor an entity, by the name their page shows. */
const NAMED_PAGES: Record<string, MessagePageRef> = {
  [routes.dashboard]: { kind: 'HOME', title: 'Dashboard' },
  // A new chat: about the whole workspace, as the dashboard is.
  [routes.mingo.home]: { kind: 'HOME', title: 'New chat' },
  [routes.mingo.archive]: { kind: 'CHAT_ARCHIVE', title: 'Chat Archive' },
  [routes.approvals]: { kind: 'NEEDS_APPROVAL', title: 'Needs approval' },
  // No page kind of its own in the ai-agent's enum yet.
  [routes.notifications()]: { kind: 'OTHER', title: 'Notifications' },
  [routes.devices.remoteSessions]: { kind: 'OTHER', title: 'Remote Sessions' },
  [routes.incidents.settings]: { kind: 'OTHER', title: 'Incident Settings' },
  '/customers/duplicates': { kind: 'OTHER', title: 'Possible Duplicates' },
  // Software · OS & Updates: the ai-agent has no list module or entity kind for OS updates yet.
  [routes.software.os]: { kind: 'OTHER', title: 'OS & Updates', section: 'os-updates' },
  '/software/os/update': { kind: 'OTHER', title: 'OS Update', section: 'os-updates' },
  [routes.software.osSettings]: { kind: 'OTHER', title: 'OS Update Settings', section: 'os-updates' },
  '/software/os/policy': { kind: 'OTHER', title: 'OS Update Policy', section: 'os-updates' },
  [routes.software.osPolicyNew]: { kind: 'OTHER', title: 'New OS Update Policy', section: 'os-updates' },
};

/** URL params that order or lay out a list rather than narrow it. */
const NOT_A_FILTER = new Set(['id', 'tab', 'viewMode', 'page', 'pageSize', 'cursor', 'limit', 'mingoDialog']);
const isSort = (key: string) => /sort/i.test(key);
/**
 * A paged table's own keys under a tab prefix (`swCursor`, `swPage`, `swDir`, `swRefresh`): its position in the list
 * and its auto-refresh interval, never a filter.
 */
const isPagerKey = (key: string) =>
  /^[a-z][a-zA-Z0-9]*(Cursor|Page|Dir|Refresh)$/.test(key) || key === 'dir' || key === 'refresh';
const isSearch = (key: string) => /search$/i.test(key);

const SETTINGS_PATH = '/settings';
const CHAT_PATH = '/mingo/chat';

/** `trailingSlash: true` puts a slash after every path; compare without it. */
function trimSlash(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function entityLabel(kind: string): string | undefined {
  return MINGO_VIEW_ENTITY_TYPES.find(type => type.type === kind)?.label;
}

/**
 * A device list's statuses, connectivity and agent version as the list itself applies them (`readDeviceStatusPicks`),
 * so Mingo is told only what narrows the rows: an old link in today's terms, no status the list does not offer, and on
 * the Trash no connectivity or agent version. The Agent version picks are the outdated-client flag, not a filter of
 * their own: Mingo is told `clientOutdated` as the server is, for one side alone, and nothing for both or none
 * (`clientOutdatedFilter`).
 */
function foldDeviceStatusPicks(filters: Map<string, string[]>, statusOptions: readonly string[] | undefined): void {
  const picks = readDeviceStatusPicks(statusOptions, {
    statuses: filters.get('statuses') ?? [],
    connectivity: filters.get('connectivity') ?? [],
    agentVersion: filters.get('agentVersion') ?? [],
  });
  filters.delete('agentVersion');
  for (const [field, values] of [
    ['statuses', picks.statuses],
    ['connectivity', picks.connectivity],
  ] as const) {
    if (values.length > 0) filters.set(field, values);
    else filters.delete(field);
  }
  const clientOutdated = clientOutdatedFilter(picks.agentVersion);
  if (clientOutdated !== undefined) filters.set('clientOutdated', [String(clientOutdated)]);
}

function listOf(page: ListPage, query: URLSearchParams): MessageListRef {
  const filters = new Map<string, string[]>();
  let search: string | undefined;
  for (const [key, raw] of query) {
    const value = raw.trim();
    if (!value || NOT_A_FILTER.has(key) || isSort(key) || isPagerKey(key)) continue;
    if (isSearch(key)) {
      search = clip(value, PAGE_CONTEXT_LIMITS.search);
      continue;
    }
    const values = filters.get(key) ?? [];
    values.push(clip(value, PAGE_CONTEXT_LIMITS.value));
    filters.set(key, values);
  }
  if (page.module === 'DEVICES') foldDeviceStatusPicks(filters, page.statusOptions);
  if (page.tabFilter) filters.set('tab', [query.get('tab') || page.tabFilter]);

  const list: MessageListRef = {
    module: page.module,
    filters: [...filters]
      .filter(([field]) => field.length <= PAGE_CONTEXT_LIMITS.field)
      .slice(0, PAGE_CONTEXT_LIMITS.filters)
      .map(([field, values]) => ({ field, values: values.slice(0, PAGE_CONTEXT_LIMITS.values) })),
  };
  if (search) list.search = search;
  return list;
}

function pageRef(kind: MessagePageRef['kind'], title: string, section?: string | null): MessagePageRef {
  const ref: MessagePageRef = { kind, title: clip(title, PAGE_CONTEXT_LIMITS.title) };
  if (section) ref.section = clip(section, PAGE_CONTEXT_LIMITS.section);
  return ref;
}

/** The names Mingo is told for the audit log's pages, where the audit log is on (`useAuditLogGate`). */
const AUDIT_LOG_PAGE_TITLE = 'Audit log';
const AUDIT_EVENT_PAGE_TITLE = 'Audit event';

/**
 * The page context of `href` (a path with its query). `openView` names the entity of
 * an entity page ("Device: MacBook"); without it, or for another entity, the page is
 * its module's page, OTHER ("Devices"), never an ENTITY with no record. A page behind a
 * module flag that is off is the page shown in its place.
 */
export function resolvePageContext(
  href: string,
  openView: ContextRefWithLabel | null,
  flags: ContextKindFlags = {},
): PageContext {
  const { windowsMdmProfiles = false, auditLog = false } = flags;
  const url = new URL(href, 'http://local');
  const pathname = trimSlash(url.pathname);
  const query = url.searchParams;

  if (pathname === routes.mingo.memory()) {
    const tab = query.get('tab');
    const section = tab === 'notes' || tab === 'forgotten' ? tab : 'rules';
    return { currentPage: pageRef('MEMORY', 'Mingo › Memory', section) };
  }
  if (pathname === '/customers/details' && query.get('tab') === 'memory') {
    return { currentPage: pageRef('MEMORY', 'Memory', 'customer') };
  }
  // Mingo's settings pages are the Settings card's tabs, moved: Mingo is told them as it was there (SETTINGS, the
  // tab's id as the section), under the name their page has now.
  if (pathname === routes.mingo.customization()) {
    return { currentPage: pageRef('SETTINGS', 'Mingo › Customization', mingoCustomizationViewOf(query.get('tab'))) };
  }
  if (pathname === routes.mingo.settings()) {
    return { currentPage: pageRef('SETTINGS', 'Mingo › Settings', 'guardrails') };
  }
  // So is Settings › Device Guardrails, the tab of that name (CU-17tkuw6h6ep): its chip reads the page's name.
  if (pathname === routes.settings.deviceGuardrails()) {
    return { currentPage: pageRef('SETTINGS', 'Device Guardrails', 'device-guardrails') };
  }
  if (pathname === routes.settings.webhooks.list) {
    return { currentPage: pageRef('SETTINGS', 'Webhooks', 'webhooks') };
  }

  const named = NAMED_PAGES[pathname];
  if (named) return { currentPage: named };

  // Monitoring → Checks is the built-in checks' settings: no list module of the agent's names it.
  if (pathname === routes.monitoring.checks) return { currentPage: pageRef('OTHER', navModuleLabel('checks')) };

  if (
    !windowsMdmProfiles &&
    (pathname === routes.monitoring.profileDetails ||
      pathname === routes.monitoring.profileNew ||
      pathname === routes.monitoring.profileEditPath ||
      pathname === routes.monitoring.diskEncryption)
  )
    return resolvePageContext(routes.monitoring.root(), null);

  if (pathname === '/monitoring') {
    if (windowsMdmProfiles && query.get('tab') === 'profiles')
      return { currentPage: pageRef('OTHER', navModuleLabel('profiles')) };
    const queries = query.get('tab') === 'queries';
    const list: ListPage = queries ? { module: 'QUERIES', nav: 'queries' } : { module: 'POLICIES', nav: 'policies' };
    return { currentPage: pageRef('LIST', navModuleLabel(list.nav)), currentList: listOf(list, query) };
  }

  // The Logs page's Audit log tab: no list module of the agent's names it yet, so it is a page by its name, and its
  // filters are not sent as a Logs list's. An audit event's page is its event (ENTITY, below), and the page by its
  // name without one: while the event is read, or when there is none. With the audit log off the tab is Logs and the
  // event page is not found, and they are named as such.
  const auditPage = auditLog ? auditPageOf(pathname, query.get('tab')) : undefined;
  if (auditPage === 'log') return { currentPage: pageRef('OTHER', AUDIT_LOG_PAGE_TITLE) };
  if (auditPage === 'event' && openView?.type !== AUDIT_EVENT_CONTEXT_KIND)
    return { currentPage: pageRef('OTHER', AUDIT_EVENT_PAGE_TITLE) };

  const list = LIST_PAGES[pathname];
  if (list) {
    return { currentPage: pageRef('LIST', navModuleLabel(list.nav), list.section), currentList: listOf(list, query) };
  }

  // An entity page is ENTITY only with its record: the agent's ENTITY guidance promises a `<current_view>`
  // (the record this page shows), and without one Mingo would say it cannot see the item. While the page
  // reads its record, or when it is gone, it is its module's page (OTHER, "Incidents").
  const entity = ENTITY_PAGES[pathname];
  if (entity && isContextKindAvailable(entity, flags)) {
    const kindLabel = entityLabel(entity) ?? entity;
    if (openView?.type === entity) return { currentPage: pageRef('ENTITY', `${kindLabel}: ${openView.label}`) };
    const nav = navModuleOf(pathname);
    return { currentPage: pageRef('OTHER', nav ? navModuleLabel(nav) : kindLabel) };
  }

  if (pathname === SETTINGS_PATH || pathname.startsWith(`${SETTINGS_PATH}/`)) {
    const sub = pathname.slice(SETTINGS_PATH.length + 1);
    return { currentPage: pageRef('SETTINGS', navModuleLabel('settings'), query.get('tab') ?? (sub || null)) };
  }

  // Any other page (a create or edit form, the Help Center): its module's name and
  // where in it, e.g. Scripts · new.
  const nav = navModuleOf(pathname);
  if (nav) {
    const prefix = pathname.split('/')[1] ?? '';
    const rest = pathname.slice(prefix.length + 2);
    return { currentPage: pageRef('OTHER', navModuleLabel(nav), rest || null) };
  }
  const segment = pathname.split('/').find(Boolean) ?? '';
  const title = segment ? segment.charAt(0).toUpperCase() + segment.slice(1).replace(/-/g, ' ') : 'Home';
  return { currentPage: pageRef('OTHER', title) };
}

/**
 * Which page a message is about: the one on screen, the page under the sheet
 * included. The chat page is the chat itself, so it is about the page it was opened
 * from (`lastPage`, where "Back to page" leads), and Mingo's home when there is none.
 *
 * A phone (`phone`) opens a chat from the chat list over a page, and a new one starts on
 * Mingo's home: there the home, and a chat page whose last page is the home, are about
 * the page the new chat was started over (`newChatPage`). The home reached any other way
 * has none: it is about no page, as a desktop's.
 */
export function pageContextHref(
  location: { pathname: string; search: string },
  lastPage: string | null,
  phone?: { newChatPage: string | null },
): string {
  const path = trimSlash(location.pathname);
  const home = routes.mingo.home;
  if (path === CHAT_PATH) {
    const opener = lastPage !== null && trimSlash(lastPage.split('?')[0]) !== home ? lastPage : null;
    return opener ?? phone?.newChatPage ?? lastPage ?? home;
  }
  if (path === home && phone) return phone.newChatPage ?? home;
  return `${location.pathname}${location.search}`;
}

/** Whether `href` is Mingo's home: no page to tell Mingo about. */
export function isMingoHomeHref(href: string): boolean {
  return trimSlash(href.split('?')[0]) === routes.mingo.home;
}

/** The detail page `href` is, by its path and `?id=`: its tab, filters and pager do not change it. */
export function viewPageOf(href: string): ViewPage {
  const url = new URL(href, 'http://local');
  return { path: trimSlash(url.pathname), id: url.searchParams.get('id') };
}

/**
 * The record of the entity page `href` once that page is gone: the open view it set (`ViewPage`), while
 * that record is still in Mingo's context (open or recent). Taken out of it (a chip's ×, the memory strip,
 * logout) it is not sent again.
 */
export function openerView(href: string, views: readonly ContextRefWithLabel[]): ContextRefWithLabel | null {
  const page = viewPageOf(href);
  const kind = ENTITY_PAGES[page.path];
  if (!kind) return null;
  return views.find(view => view.type === kind && view.page?.path === page.path && view.page.id === page.id) ?? null;
}

export interface MessagePageSources extends ContextKindFlags {
  location: { pathname: string; search: string };
  /** The last page other than the chat page this tab was on (`useMingoSheetStore`). */
  lastPage: string | null;
  /** A phone: the page its new chat was started over (`pageContextHref`). */
  phone?: { newChatPage: string | null };
  openView: ContextRefWithLabel | null;
  recentViews: readonly ContextRefWithLabel[];
  /** The chat a message goes to, and the one that was open when this tab entered the chat page. */
  dialogId: string | null;
  openerDialogId: string | null;
}

export interface MessagePageContext extends PageContext {
  /** The page it is about (`pageContextHref`). */
  href: string;
  /** The record the page is about, sent as `currentView`; null when none. */
  view: ContextRefWithLabel | null;
}

/**
 * The page a message is about and its record, as it is sent (`snapshotSendContext`) and as the composer's
 * page chip names it (`usePageChip`), so the two never disagree.
 *
 * On a page on screen the record is the open view. The chat page is about the page it was opened from,
 * which is gone: its record is the opener's (`openerView`), and only for the chat that was open when the
 * chat page was entered; another chat opened there in place is about no record. A phone's home is about
 * the page its new chat was started over, the same way.
 */
export function messagePageContext(sources: MessagePageSources): MessagePageContext {
  const { location, lastPage, phone, openView, recentViews, dialogId, openerDialogId, windowsMdmProfiles, auditLog } =
    sources;
  const flags: ContextKindFlags = { windowsMdmProfiles, auditLog };
  const href = pageContextHref(location, lastPage, phone);
  const path = trimSlash(location.pathname);
  let view: ContextRefWithLabel | null = openView;
  if (path === CHAT_PATH) {
    const openerChat = dialogId !== null && dialogId === openerDialogId;
    view = openerChat ? openerView(href, openView ? [openView, ...recentViews] : recentViews) : null;
  } else if (path === routes.mingo.home && phone) {
    view = openerView(href, openView ? [openView, ...recentViews] : recentViews);
  }
  if (view && !isContextKindAvailable(view.type, flags)) view = null;
  return { ...resolvePageContext(href, view, flags), href, view };
}
