import { useQuery } from '@tanstack/react-query';
import { incidentQueryKeys } from '../utils/query-keys';
import { fetchCustomerEmailOptions } from './customer-email-api';

/** Read once per opening of a dialog, and again by the next opening. */
export const READ_PER_OPENING = {
  retry: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  gcTime: 0,
} as const;

/** Where an email to the customer can leave from and go to: read by Email Customer and by Send to Client. */
export function useCustomerEmailOptions(organizationId: string) {
  return useQuery({
    queryKey: incidentQueryKeys.customerEmailOptions(organizationId),
    queryFn: () => fetchCustomerEmailOptions(organizationId),
    ...READ_PER_OPENING,
  });
}
