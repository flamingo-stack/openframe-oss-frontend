'use client';

import { TRASH_STATUSES } from '@flamingo-stack/openframe-frontend-core/components/features';
import { TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { useTenantManagementV2Gate } from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import { DevicesPanel, EmptyState } from '@/app/components/shared';
import { DEVICES_TRASH_TABLE_SETTINGS } from '@/app/components/shared/devices-panel/devices-table-settings';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { routes, TRASH_CUSTOMER_PARAM } from '@/lib/routes';
import { CustomerTrashCrumbs } from './customer-trash-crumbs';

const ORGANIZATION = ['organization'];

/**
 * Devices waiting to be deleted (PENDING_DELETION: their row menu keeps Force Delete) and read-only records of deleted
 * ones (DELETED, and the legacy ARCHIVED read as it: no row menu). Its status filter offers those two.
 */
export default function DevicesTrash() {
  // One customer's Trash when opened from its Devices tab: the customer column and funnel go, as they do there. That
  // tab links here only with `tenant-management-v2` on, so without it the address is ignored, as main ignores it.
  // While the flag is read the page draws as the customer's and holds its rows (the loading scope below).
  const requestedOrganizationId = useSearchParams().get(TRASH_CUSTOMER_PARAM);
  const customerTrashGate = useTenantManagementV2Gate();
  const organizationId = customerTrashGate === 'off' ? null : requestedOrganizationId;
  const handleBack = useSafeBack(
    organizationId ? routes.customers.details(organizationId, { tab: 'devices' }) : routes.devices.list,
  );
  const lockedFilters = useMemo(
    () => (organizationId ? { organizationIds: [organizationId] } : undefined),
    [organizationId],
  );
  // The new grid table, behind the app's one table flag; card rows while it is off. While the flag is read the panel
  // draws its loading form, so the table never draws one layout and swaps to the other.
  const tableGate = useTableGridGate();

  return (
    <LoadingWhen loading={tableGate === 'loading' || (organizationId !== null && customerTrashGate === 'loading')}>
      <DevicesPanel
        tableLayout={tableLayoutFor(tableGate)}
        tableSettings={DEVICES_TRASH_TABLE_SETTINGS}
        title="Trash"
        subtitle="Devices waiting to be deleted, and read-only records of deleted devices."
        backButton={{ label: organizationId ? 'Back to Customer' : 'Back to Devices', onClick: handleBack }}
        className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
        lockedFilters={lockedFilters}
        statusOptions={TRASH_STATUSES}
        hideColumns={organizationId ? ORGANIZATION : undefined}
        hideFilters={organizationId ? ORGANIZATION : undefined}
        withoutDirectory
        showAddDevice={false}
        emptyMessage="No devices in Trash."
        emptyState={
          <EmptyState
            icon={<TrashIcon />}
            title="Trash is empty"
            description="Deleted devices and devices waiting to be deleted appear here."
          />
        }
      />
      {/* A customer's Trash starts its header breadcrumbs at Customers and that customer, not at Devices. */}
      {organizationId ? (
        <CustomerTrashCrumbs organizationId={organizationId} loading={customerTrashGate === 'loading'} />
      ) : null}
    </LoadingWhen>
  );
}
