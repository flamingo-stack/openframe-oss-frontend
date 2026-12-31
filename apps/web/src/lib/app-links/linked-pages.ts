/**
 * The pages an open link may open by their address (`page/view`). Any website can write a link, so it opens only a page
 * that SHOWS something. A page that starts something as it opens (Remote Shell connects by itself), or is a form to fill
 * in, is left out: `linked-pages.test.ts` has those, and fails for a new page that is in neither list.
 */
import { RENAMED_ROUTES } from '@/lib/renamed-routes';

export const LINKED_PAGES: ReadonlySet<string> = new Set([
  '/approvals',
  '/cloud-tenant-management',
  '/cloud-tenant-management/details',
  '/customers',
  '/customers/details',
  '/customers/duplicates',
  '/customers/group',
  '/dashboard',
  '/devices',
  '/devices/details',
  '/devices/details/remote-session',
  '/devices/remote-sessions',
  '/devices/trash',
  '/help-center',
  '/help-center/bug-fixes-and-enhancements',
  '/help-center/cves/detail',
  '/help-center/faqs',
  '/help-center/knowledge-base',
  '/help-center/onboarding-guides',
  '/help-center/onboarding-guides/detail',
  '/help-center/releases',
  '/help-center/releases/detail',
  '/help-center/roadmap',
  '/help-center/stories',
  '/help-center/stories/detail',
  '/help-center/tickets',
  '/help-center/trust-center',
  '/incidents',
  '/incidents/details',
  '/incidents/settings',
  '/knowledge-base',
  '/knowledge-base/archive',
  '/knowledge-base/details',
  '/knowledge-base/folders',
  '/log-details',
  '/logs-page',
  '/logs-page/audit-event',
  '/mingo',
  '/mingo/archive',
  '/mingo/chat',
  '/mingo/customization',
  '/mingo/memory',
  '/mingo/settings',
  '/monitoring',
  '/monitoring/check',
  '/monitoring/checks',
  '/monitoring/policy',
  '/monitoring/profiles/details',
  '/monitoring/profiles/disk-encryption',
  '/monitoring/query',
  '/notifications',
  '/scripts',
  '/scripts/archived',
  '/scripts/details',
  '/scripts/executions',
  '/scripts/schedules',
  '/scripts/schedules/archived',
  '/scripts/schedules/details',
  '/scripts/schedules/run',
  '/settings',
  '/settings/ai-settings',
  '/settings/api-keys',
  '/settings/architecture',
  '/settings/billing-usage',
  '/settings/branding',
  '/settings/device-guardrails',
  '/settings/download-apps',
  '/settings/email-to-ticket',
  '/settings/email-to-ticket/details',
  '/settings/email-to-ticket/held',
  '/settings/employees',
  '/settings/employees/details',
  '/settings/roles',
  '/settings/sso',
  '/settings/troubleshooting',
  '/settings/webhooks',
  '/software',
  '/software/actions',
  '/software/actions/action',
  '/software/details',
  '/software/os',
  '/software/os/settings',
  '/software/os/update',
  '/software/vulnerabilities',
  '/software/vulnerability',
  '/tickets',
  '/tickets/archive',
  '/tickets/dialog',
  '/tickets/statuses',
  '/users',
  '/users/details',
  '/worktime',
]);

/** Pages with their record in the path. */
export const LINKED_PAGE_PREFIXES = ['/help-center/knowledge-base/', '/help-center/legal/'] as const;

/**
 * What a link may set on a page: which record, which tab, and how a list is narrowed. Any other parameter is left out
 * and the page opens without it: `action` and `edit` open a form on top of the page, `entityName` prints its words, and
 * `mingoDialog` leaves for a chat. `linked-pages.test.ts` fails for a filter a page gains that is not sorted here.
 */
const LINKED_PARAMS: ReadonlySet<string> = new Set([
  // Which record.
  'id',
  'slug',
  'account',
  'customerId',
  'organizationId',
  'entityType',
  'entityId',
  'entry',
  'role',
  'ingestDay',
  'toolType',
  'eventType',
  'timestamp',
  // Which part of the page.
  'tab',
  'viewMode',
  // How a list is narrowed and sorted.
  'access',
  'activity',
  'actor',
  'affectedType',
  'agentVersion',
  'assignee',
  'assigneeId',
  'assigneeIds',
  'authorId',
  'candidates',
  'connectivity',
  'customer',
  'customers',
  'dateFrom',
  'dateTo',
  'device',
  'directorySources',
  'employeeIds',
  'engine',
  'expires',
  'from',
  'initiatorId',
  'layer',
  'levels',
  'license',
  'licenses',
  'machineId',
  'organizationIds',
  'osTypes',
  'outcome',
  'range',
  'reason',
  'roles',
  'scope',
  'search',
  'severities',
  'severity',
  'shellType',
  'sort',
  'sortBy',
  'sortDir',
  'sortDirection',
  'source',
  'states',
  'status',
  'statuses',
  'supportedPlatforms',
  'tagIds',
  'tags',
  'target',
  'tenant',
  'time',
  'to',
  'toolTypes',
  'type',
  'unread',
  'userLinks',
]);

/** A page with several lists names each one's filters after it (`cveSearch`, `execStatus`): the filter is what counts. */
export const isLinkedParam = (name: string) =>
  LINKED_PARAMS.has(name) ||
  [...name.matchAll(/[A-Z]/g)].some(({ index }) =>
    LINKED_PARAMS.has(name.charAt(index).toLowerCase() + name.slice(index + 1)),
  );

const isLinked = (pathname: string) =>
  LINKED_PAGES.has(pathname) ||
  LINKED_PAGE_PREFIXES.some(prefix => pathname.length > prefix.length && pathname.startsWith(prefix));

/** The route a link's page address opens, or null for a page no link opens. A page that moved opens where it is now. */
export function linkedRoute(path: string): string | null {
  const url = new URL(path, 'https://openframe.invalid');
  const asked = url.pathname.replace(/\/+$/, '');
  const pathname = RENAMED_ROUTES[asked] ?? asked;
  if (!isLinked(pathname)) return null;
  const params = new URLSearchParams([...url.searchParams].filter(([name]) => isLinkedParam(name)));
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
