'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import {
  type PermissionGate,
  useAdminRoleGate,
  usePermissionGate,
  useRemoteToolsAccess,
} from '@/app/hooks/use-permission-gate';
import {
  ADMIN_ROLE_RESTRICTED_MESSAGE,
  ADMIN_ROLE_RESTRICTED_TITLE,
  type Permission,
  pageRestrictedMessage,
  pageRestrictedTitle,
} from '@/lib/access';
import { getLandingPath } from '@/lib/app-mode';

/**
 * The page gate of an area (RBAC, CU-17tkuw6b73x): the area's pages for someone with its View, an access message for
 * anyone else, never an error. Without View the backend refuses the page's queries, and a refused query throws into
 * the page's boundary; so the pages are not mounted at all, and the navigation already hides the entry, which leaves a
 * bookmark or a shared link as the only way here.
 *
 * In the page tree (an area's `layout.tsx`), never in `RouteGuard` or `proxy.ts`: those run before the session and the
 * flags are known, and the static export has no server to run them (`app-mode.ts`).
 *
 * Nothing while the answer is pending, as the flag-gated layouts do: mounting the page first would send the very
 * queries that throw. With roles off it answers at once, so today's pages draw as before.
 */
export function AreaGate({ permission, children }: { permission: Permission; children: ReactNode }) {
  const gate = usePermissionGate(permission);
  // loading-standard-ok(NOTHING_WHILE_LOADING): the page's reads are refused without the permission, so it mounts only once allowed; the page then draws its own loading state
  if (gate === 'loading') return null;
  if (gate === 'denied') return <AreaRestrictedScreen permission={permission} />;
  return children;
}

/** The access message itself: which area, which level, who can change it, and the way back to the landing page. */
export function AreaRestrictedScreen({ permission }: { permission: Permission }) {
  return (
    <LockedScreen
      title={pageRestrictedTitle(permission)}
      description={pageRestrictedMessage(permission)}
      actions={
        <Button variant="outline" href={getLandingPath()}>
          Go to home
        </Button>
      }
    />
  );
}

/**
 * The gate of a page the backend opens only to the Owner and Admins, whatever the permissions (`useAdminRoleGate`): the
 * Fleet-backed Monitoring pages. Inside the area's own `AreaGate`, so a person without the area's View still reads
 * that message first.
 */
export function AdminRoleGate({ children }: { children: ReactNode }) {
  return <RoleGate gate={useAdminRoleGate()}>{children}</RoleGate>;
}

/**
 * The gate of a MeshCentral page (remote desktop, terminal, files, watch live): `useRemoteToolsAccess`. A role outside
 * the Owner and Admins reads the role's message; an Admin's role without Remote sessions Manage, the area's.
 */
export function RemoteToolsGate({ children }: { children: ReactNode }) {
  const access = useRemoteToolsAccess();
  if (access === 'permission') return <AreaRestrictedScreen permission="REMOTE_SESSIONS_MANAGE" />;
  return (
    <RoleGate gate={access === 'loading' ? 'loading' : access === 'role' ? 'denied' : 'allowed'}>{children}</RoleGate>
  );
}

function RoleGate({ gate, children }: { gate: PermissionGate; children: ReactNode }) {
  // loading-standard-ok(NOTHING_WHILE_LOADING): the page's tool connection is refused without the role, so it mounts only once allowed; the page then draws its own loading state
  if (gate === 'loading') return null;
  if (gate === 'denied') return <AdminRoleRestrictedScreen />;
  return children;
}

/** The access message of a page only the Owner and Admins may open. */
export function AdminRoleRestrictedScreen() {
  return (
    <LockedScreen
      title={ADMIN_ROLE_RESTRICTED_TITLE}
      description={ADMIN_ROLE_RESTRICTED_MESSAGE}
      actions={
        <Button variant="outline" href={getLandingPath()}>
          Go to home
        </Button>
      }
    />
  );
}
