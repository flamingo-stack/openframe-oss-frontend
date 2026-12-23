'use client';

import type { ReactNode } from 'react';
import { useRevealWait } from '@/app/components/shared/reveal-together';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import type { Permission } from '@/lib/access';

interface ViewedSectionProps {
  permission: Permission;
  /** The section's name in `RevealTogether`. */
  part: string;
  /** The section with no data: it draws its own loading state. */
  skeleton: ReactNode;
  children: ReactNode;
}

/**
 * A section of a summary page over another area's data, for a person with that area's View (RBAC, CU-17tkuw6b73x): the
 * backend refuses its read to anyone else. Its loading form until that is known; one that is left out holds nothing back
 * (`RevealTogether`).
 */
export function ViewedSection({ permission, part, skeleton, children }: ViewedSectionProps) {
  const gate = usePermissionGate(permission);
  useRevealWait(part, gate !== 'denied');
  if (gate === 'denied') return null;
  return gate === 'loading' ? skeleton : children;
}
