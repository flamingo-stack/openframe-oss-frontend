import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): Edit User and Edit Profile only change the person, so they need Manage on Cloud tenants; with
 * View only, the access message (`AreaGate`) and the form is not mounted.
 */
export default function EditUserLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CLOUD_TENANTS_MANAGE">{children}</AreaGate>;
}
