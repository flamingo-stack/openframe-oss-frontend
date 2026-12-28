'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { invalidateCustomerQueries } from '@/app/(app)/customers/utils/invalidate-customer-queries';
import { clearMingoContext, useMingoContextStore } from '@/app/(app)/mingo/stores/mingo-context-store';
import { ticketOptionsQueryKeys } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { customerIdsOf, useCustomerLimit } from '@/app/hooks/use-customer-limit';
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
 * What was taken away while the app was closed left one trace, the chat's recently viewed records, kept in
 * localStorage with their names. Those go when the customers of the last visit are not all there any more.
 */
export function CustomerAccessWatcher() {
  const queryClient = useQueryClient();
  const { me, user } = useAuthSession();
  const limit = useCustomerLimit();
  const before = useRef<{ userId: string | undefined; access: CustomerAccess } | null>(null);
  const userId = user?.id ?? user?.userId;
  const customers = me?.customers;

  useEffect(() => {
    if (limit === 'loading') return;
    const access: CustomerAccess = (limit === 'limited' && customerIdsOf(customers)) || 'every';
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
  }, [limit, customers, userId, queryClient]);

  return null;
}
