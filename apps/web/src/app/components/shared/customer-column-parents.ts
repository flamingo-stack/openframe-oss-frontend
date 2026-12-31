import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { type CustomerDetailTab, routes } from '@/lib/routes';
import type { CustomerOrigin } from './customer-origin';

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
 * <customer> / <device>", only for a record opened over that customer's page (`useCustomerOrigin`, CU-17tkuw6gty9);
 * from the main list, a ticket or a direct link it is "Devices / <device>". A bar while the record is read, and only
 * where the level may follow. Left out when the record has no customer, or its customer came with no name. With no
 * `origin` (a browser that does not list its history) every record keeps its customer.
 */
export function customerColumnParents(
  customer: RecordCustomer,
  loading: boolean,
  origin: CustomerOrigin | null,
): PageBreadcrumbParent[] {
  if (origin && !origin.customerId) return [];
  if (loading) return [{ label: '', href: routes.customers.list(), loading: true }];
  const { organizationId, name, tab } = customer;
  if (!organizationId || !name) return [];
  if (origin && origin.customerId !== organizationId) return [];
  return [{ label: name, href: routes.customers.details(organizationId, { tab }) }];
}
