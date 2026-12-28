'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { invalidateCustomerQueries } from '@/app/(app)/customers/utils/invalidate-customer-queries';
import { clearMingoContext, useMingoContextStore } from '@/app/(app)/mingo/stores/mingo-context-store';
import { ticketOptionsQueryKeys } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { customerIdsOf } from '@/app/hooks/use-customer-limit';
import { useCustomerScopeGate } from '@/app/hooks/use-permission-gate';
import {
  type CustomerAccess,
  customerAccessChange,
  readSeenCustomers,
  writeSeenCustomers,
} from '@/lib/customer-access-change';

/**
 * Follows the person's customers while the app is open (RBAC customer scope, CU-17tkuw6b742): `/me` is asked again on
 * a timer, on every return to the tab and after a refused request, and an admin may have changed them meanwhile.
 *
 * A customer taken away: whatever the document already read about it (lists, open pages, the chat's context) is
 * forgotten by loading the app again. There is no narrower way: the caches do not know which customer a record is of.
 * A customer added: only the customer lists are read again, so a half-typed form stays.
 *
 * Only while `roles-customer-scope` is on. Off, everybody reads as having every customer, so the flags coming after `/me`
 * (an app opened offline) would look like customers taken away and load the app again for nothing.
 *
 * What was taken away while the app was closed left one trace, the chat's recently viewed records, kept in
 * localStorage with their names. Those go when the customers of the last visit are not all there any more.
 */
export function CustomerAccessWatcher() {
  const queryClient = useQueryClient();
  const { me, user } = useAuthSession();
  const scope = useCustomerScopeGate();
  const before = useRef<{ userId: string | undefined; access: CustomerAccess } | null>(null);
  const userId = user?.id ?? user?.userId;
  const customers = me?.customers;

  useEffect(() => {
    if (scope !== 'on') return;
    const access: CustomerAccess = customerIdsOf(customers) ?? 'every';
    // Another person signing in on the same document changes nothing under them: signing out clears what was read.
    const known = before.current?.userId === userId ? before.current?.access : undefined;
    before.current = { userId, access };

    const sinceLastVisit = customerAccessChange(known ?? readSeenCustomers() ?? 'every', access);
    writeSeenCustomers(access);
    if (known === undefined) {
      if (sinceLastVisit === 'lost') useMingoContextStore.getState().clearRecentViews();
      return;
    }
    if (sinceLastVisit === 'lost') {
      clearMingoContext();
      window.location.reload();
    } else if (sinceLastVisit === 'gained') {
      void invalidateCustomerQueries(queryClient, null);
      void queryClient.invalidateQueries({ queryKey: ticketOptionsQueryKeys.allOrganizations });
    }
  }, [scope, customers, userId, queryClient]);

  return null;
}
