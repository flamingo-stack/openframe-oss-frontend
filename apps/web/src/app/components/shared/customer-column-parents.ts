import type { ColumnParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { type CustomerDetailTab, routes } from '@/lib/routes';

interface RecordCustomer {
  /** The raw `Organization.organizationId`, the id the customer's page takes. */
  organizationId?: string | null;
  name?: string | null;
  /**
   * The customer tab that lists such records. Leave it out for Devices, the page's default: a customer opened from the
   * customers list has no `tab` in its URL, so a link naming one would not match that page behind the record
   * (`crumbClick`) and would open it anew, without the search and filters the user left there. Any other tab is always
   * in the URL, so it matches, and from elsewhere the link opens on it.
   */
  tab?: Exclude<CustomerDetailTab, 'devices'>;
}

/**
 * The customer a record belongs to, as its level in the page header's breadcrumbs (CU-17tkuw6gf4e): "Devices /
 * <customer> / <device>", whichever page the record was opened from. A bar while the record is read; left out when it
 * has no customer, or its customer came with no name.
 */
export function customerColumnParents(customer: RecordCustomer, loading: boolean): ColumnParent[] {
  if (loading) return [{ label: '', href: routes.customers.list(), loading: true }];
  const { organizationId, name, tab } = customer;
  if (!organizationId || !name) return [];
  return [{ label: name, href: routes.customers.details(organizationId, { tab }) }];
}
