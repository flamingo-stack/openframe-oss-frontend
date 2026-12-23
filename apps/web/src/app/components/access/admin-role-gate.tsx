'use client';

import type { ReactNode } from 'react';
import { useAdminRoleGate } from '@/app/hooks/use-permission-gate';
import { AdminRoleRestrictedScreen } from './admin-role-restricted-screen';
import { PageGate } from './page-gate';

/**
 * The gate of a page the backend opens only to the Owner and Admins, whatever the permissions (`useAdminRoleGate`): the
 * Fleet-backed Monitoring pages. Inside the area's own `AreaGate`, so a person without the area's View still reads
 * that message first.
 */
export function AdminRoleGate({ children }: { children: ReactNode }) {
  return (
    <PageGate gate={useAdminRoleGate()} refused={<AdminRoleRestrictedScreen />}>
      {children}
    </PageGate>
  );
}
