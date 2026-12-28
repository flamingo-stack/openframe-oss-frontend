'use client';
// Main's apps/web/src/app/(app)/cloud-tenant-management/components/tenant-detail/tenant-detail-view.tsx, rendered while tenant-management-v2 is off. Deleted with the flag.

import { PenEditIcon, Refresh02VrIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ActionRequirement, PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import { TenantDetailContentV1 } from './tenant-detail-content-v1';

/** Reconnect and Edit Integration, both behind `requires` (Cloud tenants Manage, RBAC). */
export function manageActions(id: string, requires?: ActionRequirement): PageActionButton[] {
  return [
    {
      label: 'Reconnect',
      icon: <Refresh02VrIcon className="h-5 w-5 text-ods-text-secondary" />,
      variant: 'outline',
      href: routes.cloudTenantManagement.reconnect(id),
      requires,
    },
    {
      label: 'Edit Integration',
      icon: <PenEditIcon className="h-5 w-5 text-ods-text-secondary" />,
      variant: 'outline',
      href: routes.cloudTenantManagement.edit(id),
      requires,
    },
  ];
}

interface TenantDetailViewProps {
  id: string;
  /** The module's flag has not answered yet: the frame draws, nothing fetches. */
  loading?: boolean;
}

/**
 * Tenant details. Not `PageLayout`: the title is the record, so only the island that reads it waits
 * (canon `software-detail-view`).
 */
export function TenantDetailViewV1({ id, loading = false }: TenantDetailViewProps) {
  // Reconnect, Edit Integration and Check Connection change the tenant: Cloud tenants Manage (RBAC).
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  return (
    <div className="flex w-full flex-col">
      <TenantDetailContentV1 id={id} actions={manageActions(id, manage)} requires={manage} loading={loading} />
    </div>
  );
}
