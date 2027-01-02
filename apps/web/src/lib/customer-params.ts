import { CURSOR_PAGER_KEYS, prefixedParamName } from '@flamingo-stack/openframe-frontend-core/hooks';
import { rawIdOfType } from './relay-id';
import { GROUP_CUSTOMER_PARAM, routes, type TICKET_PREFILL_KEYS, TRASH_CUSTOMER_PARAM } from './routes';

/**
 * Every query param that narrows a page to customers, by their `organizationId` (raw or as a global id): the lists'
 * customer filters, a customer's Trash, the customer a group was opened from, and what Add Device and New Ticket start
 * from. Each also counts under a list's prefix (`auditCustomer`, `profilesCustomers`, `deviceOrganizationIds`). A param
 * with another name goes here, or a limited person's link with another customer in it is not checked
 * (`CustomerParamsGate`).
 */
const CUSTOMER_PARAMS = [
  'customer',
  'customers',
  'organizationIds',
  TRASH_CUSTOMER_PARAM,
  GROUP_CUSTOMER_PARAM,
] as const;

/** The list prefix a customer param is under, `''` for none; null for a param that names no customer. */
function customerParamPrefix(key: string): string | null {
  for (const name of CUSTOMER_PARAMS) {
    if (key === name) return '';
    const prefix = key.slice(0, -name.length);
    if (prefix && key === prefixedParamName(prefix, name)) return prefix;
  }
  return null;
}

/**
 * The value of a customer filter that names no customer: the audit log's events of the tenant itself. Not an id:
 * organization ids are ObjectIds.
 */
export const NO_CUSTOMER = 'none';

/** Pages where the param only pre-fills a form or names a level above the page: without it they are the page as it opens anyway. */
const PREFILLED_PAGES: ReadonlySet<string> = new Set(
  [routes.devices.new(), routes.tickets.new(), routes.customers.group('')].map(route => route.split('?')[0]),
);

/** What a pre-filled form took from the outside customer besides its id: its name, and the device picked at it. */
const PREFILLED_WITH_CUSTOMER: ReadonlyArray<(typeof TICKET_PREFILL_KEYS)[number]> = [
  'organizationName',
  'deviceId',
  'deviceName',
];

export interface OutsideCustomers {
  /** The ids in the address that are not the person's customers, as they are written there. */
  ids: string[];
  /** The address's query without them, on its first page. */
  search: string;
  /**
   * Whether some filter would be left with no customer at all. An empty filter means every customer, so the page must
   * not be drawn with `search` until the person says so.
   */
  emptiesFilter: boolean;
}

/**
 * The customers an address names that are not among `own`; `null` when there are none. A list's pager cursor was issued
 * for the filter with them in it, so it goes with them.
 */
export function outsideCustomersOf(
  pathname: string,
  params: URLSearchParams,
  own: ReadonlySet<string>,
): OutsideCustomers | null {
  const isOwn = (value: string) => value === '' || value === NO_CUSTOMER || own.has(rawIdOfType('Organization', value));
  const next = new URLSearchParams(params);
  const ids: string[] = [];
  let emptied = false;
  for (const key of new Set(params.keys())) {
    const prefix = customerParamPrefix(key);
    if (prefix === null) continue;
    const values = params.getAll(key);
    const outside = values.filter(value => !isOwn(value));
    if (outside.length === 0) continue;
    ids.push(...outside);
    const kept = values.filter(value => value !== '' && isOwn(value));
    emptied ||= kept.length === 0;
    next.delete(key);
    for (const value of kept) next.append(key, value);
    for (const pagerKey of CURSOR_PAGER_KEYS) next.delete(prefixedParamName(prefix, pagerKey));
  }
  if (ids.length === 0) return null;
  const prefilled = PREFILLED_PAGES.has(pathname.replace(/\/+$/, ''));
  if (prefilled) for (const key of PREFILLED_WITH_CUSTOMER) next.delete(key);
  return { ids: [...new Set(ids)], search: next.toString(), emptiesFilter: emptied && !prefilled };
}
