'use client';

import type { ReactNode } from 'react';
import { useRemoteToolsAccess } from '@/app/hooks/use-permission-gate';
import { AdminRoleRestrictedScreen } from './admin-role-restricted-screen';
import { AreaRestrictedScreen } from './area-restricted-screen';
import { PageGate } from './page-gate';

/**
 * The gate of a MeshCentral page (remote desktop, terminal, files, watch live): `useRemoteToolsAccess`. A role outside
 * the Owner and Admins reads the role's message; an Admin's role without Remote sessions Manage, the area's. These pages
 * open a tunnel or ask the device's user for access on their own, so each of them also waits for the loading scope.
 */
export function RemoteToolsGate({ children }: { children: ReactNode }) {
  const access = useRemoteToolsAccess();
  if (access === 'permission') return <AreaRestrictedScreen permission="REMOTE_SESSIONS_MANAGE" />;
  return (
    <PageGate
      gate={access === 'loading' ? 'loading' : access === 'role' ? 'denied' : 'allowed'}
      refused={<AdminRoleRestrictedScreen />}
    >
      {children}
    </PageGate>
  );
}
