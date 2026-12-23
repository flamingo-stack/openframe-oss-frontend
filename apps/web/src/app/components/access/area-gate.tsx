'use client';

import type { ReactNode } from 'react';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import type { Permission } from '@/lib/access';
import { AreaRestrictedScreen } from './area-restricted-screen';
import { PageGate } from './page-gate';

/**
 * The page gate of an area (RBAC, CU-17tkuw6b73x): the area's pages for someone with its View, an access message for
 * anyone else, never an error. Without View the backend refuses the page's queries, and a refused query throws into
 * the page's boundary; so the pages are not mounted at all, and the navigation already hides the entry, which leaves a
 * bookmark or a shared link as the only way here.
 *
 * In the page tree (an area's `layout.tsx`), never in `RouteGuard` or `proxy.ts`: those run before the session and the
 * flags are known, and the static export has no server to run them (`app-mode.ts`).
 *
 * While `/me` is read the page draws its own loading state (`PageGate`), as every page of the app does.
 */
export function AreaGate({ permission, children }: { permission: Permission; children: ReactNode }) {
  return (
    <PageGate gate={usePermissionGate(permission)} refused={<AreaRestrictedScreen permission={permission} />}>
      {children}
    </PageGate>
  );
}
