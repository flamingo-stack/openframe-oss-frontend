import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Cloud Tenant Management') };

/** RBAC (CU-17tkuw6b73x): the Cloud Tenant Management pages need View on Cloud tenants; anyone else sees an access message (`AreaGate`). */
export default function CloudTenantManagementLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CLOUD_TENANTS_VIEW">{children}</AreaGate>;
}
