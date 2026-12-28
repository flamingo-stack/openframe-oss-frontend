'use client';

import { notFound, useSearchParams } from 'next/navigation';
import { TenantPageShell } from '@/app/(app)/cloud-tenant-management/components/shared/tenant-page-shell';
import { useTenantManagementV2Gate } from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import { GROUP_DETAIL_TITLE, groupPageBackRoute } from '@/app/(app)/users/components/group-detail/group-detail-title';
import { GroupDetailView } from '@/app/(app)/users/components/group-detail/group-detail-view';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { GROUP_CUSTOMER_PARAM } from '@/lib/routes';

export default function CustomerGroupPage() {
  const gate = useTenantManagementV2Gate();
  const customerId = useSearchParams().get(GROUP_CUSTOMER_PARAM) ?? undefined;
  // `?id=` missing → where its Back goes. Null while redirecting.
  const id = useRequiredIdParam(groupPageBackRoute(customerId));
  if (gate === 'off') {
    notFound();
  }
  if (!id) {
    return null;
  }
  return (
    // Keyed by id: the router reuses this segment when only `?id=` changes (a subgroup opening). The shell holds the
    // boundary, so going back to a group is a new visit, read under a new retry key (`useRetryKey`).
    <TenantPageShell
      key={id}
      title={GROUP_DETAIL_TITLE}
      errorMessage="Couldn't load this group."
      listHref={groupPageBackRoute(customerId)}
    >
      {/* The members are one section of the group's page: in the grid layout the page scrolls, not the table. */}
      <TableLayoutScope>
        <GroupDetailView id={id} customerId={customerId} loading={gate === 'loading'} />
      </TableLayoutScope>
    </TenantPageShell>
  );
}
