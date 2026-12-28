'use client';

import type { ReactNode } from 'react';
import { usePermissionLookup } from '@/app/hooks/use-permission-gate';
import type { Permission } from '@/lib/access';
import { PageGate } from './page-gate';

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
