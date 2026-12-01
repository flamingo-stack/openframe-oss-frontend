import type { QueryClient } from '@tanstack/react-query';
import { markListChanged } from '@/lib/list-refresh';
import { dashboardQueryKeys } from '../../dashboard/utils/query-keys';
import { customerDetailsQueryKeys } from '../hooks/use-customer-details';
import { customersQueryKeys } from '../hooks/use-customers';

/**
 * Every cache that renders this customer: the lists, the dashboard counters
 * and, in edit mode, its own record. Awaited by the callers before they
 * navigate so the next page re-fetches instead of showing the stale copy.
 * The paged customers list (Relay) has no react-query key: it is marked
 * changed, and reads its page again.
 */
export async function invalidateCustomerQueries(queryClient: QueryClient, organizationId: string | null) {
  markListChanged('customers');
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: customersQueryKeys.all }),
    queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.all }),
    ...(organizationId
      ? [queryClient.invalidateQueries({ queryKey: customerDetailsQueryKeys.detail(organizationId) })]
      : []),
  ]);
}
