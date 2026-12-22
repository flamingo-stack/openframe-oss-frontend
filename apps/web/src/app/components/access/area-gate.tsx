'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { type Permission, pageRestrictedMessage, pageRestrictedTitle } from '@/lib/access';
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
