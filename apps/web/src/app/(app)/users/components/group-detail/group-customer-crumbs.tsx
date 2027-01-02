'use client';

import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useCustomerDetails } from '@/app/(app)/customers/hooks/use-customer-details';
import { HeaderLevels } from '@/app/components/shared/header-levels';
import { groupPageBackRoute } from './group-detail-title';

interface GroupCustomerCrumbsProps {
  /** The customer the group page was opened from (`?customerId=`). */
  customerId: string;
  /** The page's gate has not answered: a bar, and nothing is read. */
  loading?: boolean;
}

/**
 * The customer a group page was opened from, as its level in the header's breadcrumbs (CU-17tkuw6e71m):
 * "Customers / <customer> / Group Details", linking to the customer's Groups tab. The name is the customer
 * page's own read (cached when the group is opened from it); a bar while it loads (offline too), and a customer that
 * cannot be read leaves its level out.
 */
export function GroupCustomerCrumbs({ customerId, loading = false }: GroupCustomerCrumbsProps) {
  const { organization, isLoading, isOffline } = useCustomerDetails(loading ? null : customerId);
  const href = groupPageBackRoute(customerId);
  let levels: PageBreadcrumbParent[] = [];
  if (organization?.name) levels = [{ label: organization.name, href }];
  // Offline the read waits for the link (paused): unanswered, not failed, so the bar stays.
  else if (loading || isLoading || isOffline) levels = [{ label: '', href, loading: true }];
  return <HeaderLevels parents={levels} />;
}
