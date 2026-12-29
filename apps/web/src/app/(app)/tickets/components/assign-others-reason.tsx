'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useId } from 'react';
import { isUnmet } from '@/app/components/access/requirement-tooltip';

/** Why only oneself can be chosen: "Needs View on Users and roles to assign someone else". */
export function assignOthersReason(requires: ActionRequirement): string {
  return `${requires.reason} to assign someone else`;
}

/**
 * An assignee field with the reason nobody else is listed on a line under it, while `requires` is unmet (View on Users
 * and roles, RBAC, CU-17tkuw6b73x): the lib's field has no slot for a note. The field takes the line's id as its
 * `aria-describedby`. Met, the field itself, with no box.
 */
export function AssignOthersReason({
  requires,
  children,
}: {
  requires?: ActionRequirement;
  children: (describedBy: string | undefined) => ReactNode;
}) {
  const id = useId();
  if (!requires || !isUnmet(requires)) return children(undefined);
  return (
    <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
      {children(id)}
      <p id={id} className="text-ods-text-secondary text-h6">
        {assignOthersReason(requires)}
      </p>
    </div>
  );
}
