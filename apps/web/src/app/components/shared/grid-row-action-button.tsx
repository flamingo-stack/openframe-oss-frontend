'use client';

import { type ActionRequirement, Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { MouseEvent, ReactNode } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';

interface GridRowActionButtonProps {
  /** Accessible name: what the action does, and to what. */
  label: string;
  /** The action's glyph. */
  icon: ReactNode;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  /** The row does not allow the action: drawn for real and inert, like a loading row. */
  disabled?: boolean;
  /** What the action needs (`usePermissionRequirement`, RBAC): unmet, drawn disabled with the reason as its tooltip. */
  requires?: ActionRequirement;
}

/**
 * One row action in a GRID table's action column (`actionColumn()`): the 40px button with no border or fill of its own
 * (the column is the box), the form `OpenRowButton` takes with `grid`. `data-no-row-click` keeps the row's own link
 * from firing underneath it. Static chrome: while the row is read (a loading scope) it is drawn for real and inert.
 */
export function GridRowActionButton({ label, icon, onClick, disabled = false, requires }: GridRowActionButtonProps) {
  const inert = useLoadingScope() || disabled || isUnmet(requires);
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <RequirementTooltip requires={requires}>
        <Button
          onClick={inert ? undefined : onClick}
          disabled={inert}
          variant="transparent"
          size="icon"
          leftIcon={icon}
          aria-label={label}
          className="size-10 border-0 md:size-10"
        />
      </RequirementTooltip>
    </div>
  );
}
