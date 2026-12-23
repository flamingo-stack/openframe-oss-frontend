'use client';

import { Button, LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import {
  type PermissionGate,
  useAccessAnswered,
  useAdminRoleGate,
  usePermissionGate,
  usePermissionLookup,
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
 * While `/me` is read the page draws its own loading state (`PageGate`), as every page of the app does.
 */
export function AreaGate({ permission, children }: { permission: Permission; children: ReactNode }) {
  return (
    <PageGate gate={usePermissionGate(permission)} refused={<AreaRestrictedScreen permission={permission} />}>
      {children}
    </PageGate>
  );
}

/**
 * What every page gate draws, and a page that gates its own tabs (Monitoring). Until `/me` answers, the page itself in a loading scope: its requests wait for the session
 * anyway (`lib/session-ready.ts`), and a page that opens something else (a tunnel, an access request) waits for the
 * scope. The scope is always rendered and only switched, so the page is not mounted again once allowed.
 *
 * Those waiting requests go out with the same answer that takes a refused page away. A query's refusal is then read by
 * nobody; a request sent by hand from an effect that toasts its failure is cancelled with the page
 * (`useRegistrationSecret`), or the toast covers the access message.
 */
export function PageGate({
  gate,
  refused,
  children,
}: {
  gate: PermissionGate;
  refused: ReactNode;
  children: ReactNode;
}) {
  const answered = useAccessAnswered();
  if (gate === 'denied') return refused;
  // loading-standard-ok(NOTHING_WHILE_LOADING): `/me` answered without what the page needs and only the `roles` flag is awaited: the session's requests go out now, and this person's would be refused and draw an error for a moment
  if (gate === 'loading' && answered) return null;
  return <LoadingWhen loading={gate === 'loading'}>{children}</LoadingWhen>;
}

/**
 * The panel of a tab, or another part of a page, that needs the View of an area other than the page's: nothing without
 * it. The same permission leaves the tab out of its strip, so this only covers the moment before the answer
 * (`PageGate`). No `permission`: the part needs no more than its page.
 */
export function ViewGate({ permission, children }: { permission: Permission | undefined; children: ReactNode }) {
  const gateOf = usePermissionLookup();
  return (
    <PageGate gate={permission ? gateOf(permission) : 'allowed'} refused={null}>
      {children}
    </PageGate>
  );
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
 * the Owner and Admins reads the role's message; an Admin's role without Remote sessions Manage, the area's. These pages
 * open a tunnel or ask the device's user for access on their own, so each of them also waits for the loading scope.
 */
export function RemoteToolsGate({ children }: { children: ReactNode }) {
  const access = useRemoteToolsAccess();
  if (access === 'permission') return <AreaRestrictedScreen permission="REMOTE_SESSIONS_MANAGE" />;
  return (
    <RoleGate gate={access === 'loading' ? 'loading' : access === 'role' ? 'denied' : 'allowed'}>{children}</RoleGate>
  );
}

function RoleGate({ gate, children }: { gate: PermissionGate; children: ReactNode }) {
  return (
    <PageGate gate={gate} refused={<AdminRoleRestrictedScreen />}>
      {children}
    </PageGate>
  );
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
