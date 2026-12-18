'use client';

import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { pluralize } from '@/lib/pluralize';

/** The OS & Updates screens' customer filter, kept in the URL as `customers` (organizationIds; none = every customer). */
export function useOsCustomers(): { customers: string[]; setCustomers: (next: string[]) => void } {
  const { params, setParam } = useApiParams({ customers: { type: 'array', default: [] } });
  return { customers: params.customers, setCustomers: next => setParam('customers', next) };
}

/** "All customers", or how many are picked. */
export function customersLabel(customers: readonly string[]): string {
  if (customers.length === 0) return 'All customers';
  return pluralize(customers.length, 'customer');
}
