'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { isUnmet, RequirementTooltip } from './requirement-tooltip';

/**
 * A lib control that takes no `disabled` (the assignee pickers), drawn disabled while `requires` is unmet (RBAC,
 * CU-17tkuw6b73x): a disabled fieldset disables every button inside it (no click, no focus, the disabled look), and the
 * reason is the tooltip around it. `contents`, so the fieldset adds no box. Met, the control itself.
 *
 * `className` goes on the tooltip's box: a field as wide as its column passes `block`.
 */
export function RequirementFieldset({
  requires,
  className,
  children,
}: {
  requires?: ActionRequirement;
  className?: string;
  children: ReactNode;
}) {
  if (!isUnmet(requires)) return children;
  return (
    <RequirementTooltip requires={requires} className={className}>
      <fieldset disabled className="contents">
        {children}
      </fieldset>
    </RequirementTooltip>
  );
}
