'use client';

import {
  type PageBreadcrumbParent,
  useColumnParents,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useCustomerDetails } from '@/app/(app)/customers/hooks/use-customer-details';
import { sectionOf } from '@/app/components/manhattan-shell/page-crumbs';
import { routes } from '@/lib/routes';

/** The first crumb of a customer's Trash: Customers, exactly as the header draws it on the customers list. */
const CUSTOMERS_SECTION = sectionOf(routes.customers.list()) ?? undefined;

interface CustomerTrashCrumbsProps {
  /** The customer whose Trash this is (the id its Devices tab and its page take). */
  organizationId: string;
  /** The gate that decides whether the page is the customer's has not answered: a bar, and nothing is read. */
  loading?: boolean;
}

/**
 * The header breadcrumbs of a customer's Trash (CU-17tkuw6e71m): "Customers / <customer> / Trash", where the page's
 * path alone would say "Devices / Trash". The name is the customer page's own read (cached when the Trash is opened
 * from it); a bar while it loads (offline too), and a customer that cannot be read leaves its level out
 * ("Customers / Trash").
 */
export function CustomerTrashCrumbs({ organizationId, loading = false }: CustomerTrashCrumbsProps) {
  const { organization, isLoading, isOffline } = useCustomerDetails(loading ? null : organizationId);
  // No tab: Devices is the customer page's default, and a customer opened from the customers list has no `tab` in its
  // URL. With one, the crumb would open that page anew, without its search and filters (`crumbClick`).
  const href = routes.customers.details(organizationId);
  let levels: PageBreadcrumbParent[] = [];
  if (organization?.name) levels = [{ label: organization.name, href }];
  // Offline the read waits for the link (paused): unanswered, not failed, so the bar stays.
  else if (loading || isLoading || isOffline) levels = [{ label: '', href, loading: true }];
  useColumnParents(levels, { section: CUSTOMERS_SECTION });
  return null;
}
