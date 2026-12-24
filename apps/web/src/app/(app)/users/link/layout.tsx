import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): Link Accounts only joins people, so it needs Manage on Cloud tenants; with
 * View only, the access message (`AreaGate`) and the page is not mounted.
 */
export default function LinkAccountsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CLOUD_TENANTS_MANAGE">{children}</AreaGate>;
}
