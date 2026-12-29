'use client';

import { notFound } from 'next/navigation';
import { TenantPageShell } from '@/app/(app)/cloud-tenant-management/components/shared/tenant-page-shell';
import { useClientIdentityGate } from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import {
  POSSIBLE_DUPLICATES_TITLE,
  PossibleDuplicatesView,
} from '@/app/(app)/users/components/possible-duplicates/possible-duplicates-view';
import { CUSTOMER_RECORD } from '@/app/components/shared/page-records';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';

/**
 * A customer's possible duplicates (client identity): `?id=` the customer's `organizationId`. Only with
 * `client-identity` on (CONTRACT.md 0.12 §7).
 */
export default function PossibleDuplicatesPage() {
  const identity = useClientIdentityGate();
  // `?id=` missing → the customers. Null while redirecting.
  const id = useRequiredIdParam(routes.customers.list());
  if (identity === 'off') {
    notFound();
  }
  if (!id) {
    return null;
  }
  return (
    // Keyed by id: the router reuses this segment when only `?id=` changes.
    <TenantPageShell
      key={id}
      title={POSSIBLE_DUPLICATES_TITLE}
      errorMessage="Couldn't load possible duplicates."
      listHref={routes.customers.details(id, { tab: 'users' })}
      record={CUSTOMER_RECORD}
    >
      <TableLayoutScope>
        <PossibleDuplicatesView organizationId={id} loading={identity === 'loading'} />
      </TableLayoutScope>
    </TenantPageShell>
  );
}
