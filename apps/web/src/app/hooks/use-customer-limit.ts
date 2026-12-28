'use client';

import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import type { MeCustomers } from '@/lib/access';
import { rawIdOfType } from '@/lib/relay-id';
import { useCustomerScopeGate } from './use-permission-gate';

/** `'loading'` until it is known; `'every'` customer; or `'limited'` to the ones `/me` lists. */
export type CustomerLimit = 'loading' | 'every' | 'limited';

/**
 * Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). The one place that
 * reads `/me` `customers.all`: everything the UI does differently for a limited person asks here.
 *
 * With `roles` or `roles-customer-scope` off nobody is limited: today's UI. Somebody `/me` gives every customer never
 * waits for the flags, whichever way they go.
 *
 * It never decides which rows to show: the backend filters every list, and a list that is wrong is a backend gap.
 */
export function useCustomerLimit(): CustomerLimit {
  const { me } = useAuthSession();
  const scope = useCustomerScopeGate();
  if (scope === 'off' || (me && me.customers?.all !== false)) return 'every';
  return !me || scope === 'loading' ? 'loading' : 'limited';
}

/** The raw `organizationId`s a scope lists (`/me` sends global ids); null for every customer. */
export function customerIdsOf(customers: MeCustomers | null | undefined): ReadonlySet<string> | null {
  if (customers?.all !== false) return null;
  return new Set(customers.items.map(({ id }) => rawIdOfType('Organization', id)));
}

/**
 * The raw `organizationId`s of a limited person's customers, for a check of an id that came from outside the app (a
 * link). Null until `/me` answers and for a person with every customer. While only the flags are awaited it already
 * lists them, as `useCustomerLimit` says `'loading'`: hold what names another customer, and refuse nothing yet.
 */
export function useOwnCustomerIds(): ReadonlySet<string> | null {
  const { me } = useAuthSession();
  return useCustomerLimit() === 'every' ? null : customerIdsOf(me?.customers);
}
