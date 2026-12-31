'use client';

import { entryUrl, type HistoryEntryLike, historyEntries, pathOf } from '@flamingo-stack/openframe-frontend-core/utils';
import { useState } from 'react';
import { GROUP_CUSTOMER_PARAM, routes, TRASH_CUSTOMER_PARAM } from '@/lib/routes';

/** The customer whose page the record was opened over; `customerId: null` when it was opened over any other page. */
export interface CustomerOrigin {
  customerId: string | null;
}

/** A param that names the customer: the customer's own page's `?id=`, or one `routes.ts` writes on another page. */
type CustomerParam = 'id' | typeof TRASH_CUSTOMER_PARAM | typeof GROUP_CUSTOMER_PARAM;

/**
 * The pages that are one customer's, each with the param that names the customer. A new page of one customer's goes
 * here, or a record opened over it shows no customer level (docs/agents/breadcrumbs.md).
 */
const CUSTOMER_PAGES: ReadonlyArray<{ path: string; param: CustomerParam }> = (
  [
    { path: routes.customers.details(''), param: 'id' },
    { path: routes.devices.trash(), param: TRASH_CUSTOMER_PARAM },
    { path: routes.customers.group(''), param: GROUP_CUSTOMER_PARAM },
    { path: routes.customers.duplicates(''), param: 'id' },
  ] as const
).map(({ path, param }) => ({ path: path.split('?')[0], param }));

/** The customer whose page this is (its details, its Trash, one of its groups, its duplicates); `null` otherwise. */
function customerOf(url: URL): string | null {
  const page = CUSTOMER_PAGES.find(({ path }) => path === pathOf(url));
  return page ? url.searchParams.get(page.param) || null : null;
}

/**
 * The customer whose page a record (a device, a ticket) was opened over: the nearest entry that is not the record's
 * own, its sub-pages (a device's Remote Shell) counted as its own. The walk starts at the current entry, not behind
 * it: the router adds the record's entry after the page's first render, so until then the current one is still the
 * page the record was opened over. `null` when that page is not a customer's, or nothing is behind.
 */
export function customerBehind(
  recordHref: string,
  entries: readonly HistoryEntryLike[],
  currentIndex: number,
  base: string,
): string | null {
  const record = entryUrl(recordHref, base);
  if (!record) return null;
  const path = pathOf(record);
  const id = record.searchParams.get('id');
  for (let index = currentIndex; index >= 0; index--) {
    const entry = entryUrl(entries[index]?.url, base);
    // An entry the API cannot read (another origin): not a customer's page.
    if (!entry || entry.origin !== record.origin) return null;
    const own = pathOf(entry) === path || pathOf(entry).startsWith(`${path}/`);
    if (own && entry.searchParams.get('id') === id) continue;
    return customerOf(entry);
  }
  return null;
}

function readCustomerOrigin(recordHref: string): CustomerOrigin | null {
  const history = historyEntries();
  if (!history) return null;
  return { customerId: customerBehind(recordHref, history.entries, history.index, window.location.href) };
}

/**
 * The customer whose page the record was opened over (`customerBehind`), read once as the record opens: later entries
 * are the user's way on, not where they came from. `null` where the browser does not list its history (Safari before
 * 26.2, Firefox before 147), so the caller cannot tell.
 */
export function useCustomerOrigin(recordHref: string): CustomerOrigin | null {
  const [read, setRead] = useState(() => ({ recordHref, origin: readCustomerOrigin(recordHref) }));
  if (read.recordHref === recordHref) return read.origin;
  // Another record on the same mounted page (`?id=` changed).
  const next = { recordHref, origin: readCustomerOrigin(recordHref) };
  setRead(next);
  return next.origin;
}
