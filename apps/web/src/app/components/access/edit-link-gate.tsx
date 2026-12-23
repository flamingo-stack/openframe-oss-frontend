'use client';

import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Permission } from '@/lib/access';
import { AreaGate } from './area-gate';

/**
 * `?edit=true` opens a settings page in its edit form (the customers' "Edit Default Appearance" and "Edit Default
 * Guardrails" link so). That form only changes the area, so it needs the area's Manage (RBAC, CU-17tkuw6b73x): without
 * it the link shows the access message rather than an editor whose Save the backend refuses. Without the param the page
 * needs nothing here: its View is the layout's, and its Edit draws its own requirement.
 */
export function EditLinkGate({ permission, children }: { permission: Permission; children: ReactNode }) {
  const editLink = useSearchParams().get('edit') === 'true';
  if (!editLink) return children;
  return <AreaGate permission={permission}>{children}</AreaGate>;
}
