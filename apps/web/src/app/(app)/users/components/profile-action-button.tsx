'use client';

import {
  type ActionRequirement,
  Button,
  FloatingTooltip,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';

interface ProfileActionButtonProps {
  /** What it does, in the tooltip: "Join Profiles". */
  label: string;
  /** Whom it does it to: the accessible name adds it ("Join Profiles: Ana Diaz"). Absent on a loading row. */
  name: string | undefined;
  icon: ReactNode;
  onClick: () => void;
  /** What the action needs (RBAC): unmet, the button is disabled and its tooltip says why instead. */
  requires?: ActionRequirement;
  /** The action is on its way. */
  loading?: boolean;
  /** The button's form in a grid table's action column, as the shared `OpenRowButton`'s. */
  grid?: boolean;
}

/**
 * An action on a row of people, as an icon named by its tooltip (Figma "IAM" 2.2, 4.1). While the row is read it is
 * drawn for real and inert, like the `OpenRowButton` beside it.
 */
export function ProfileActionButton({
  label,
  name,
  icon,
  onClick,
  requires,
  loading = false,
  grid = false,
}: ProfileActionButtonProps) {
  const reading = useLoadingScope();
  const unmet = isUnmet(requires);
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <RequirementTooltip requires={reading ? undefined : requires}>
        <FloatingTooltip content={label} side="top" triggerClassName="flex" disabled={reading || unmet}>
          <Button
            variant={grid ? 'transparent' : 'outline'}
            size="icon"
            onClick={reading ? undefined : onClick}
            disabled={reading || unmet || loading}
            loading={loading}
            leftIcon={icon}
            aria-label={name ? `${label}: ${name}` : label}
            className={grid ? 'size-10 border-0 md:size-10' : 'bg-ods-card'}
          />
        </FloatingTooltip>
      </RequirementTooltip>
    </div>
  );
}
