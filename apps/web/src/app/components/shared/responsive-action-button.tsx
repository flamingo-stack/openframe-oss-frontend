'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core';
import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ComponentProps, ReactNode } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';

type ButtonProps = ComponentProps<typeof Button>;

interface ResponsiveActionButtonProps {
  /** Visible label on desktop; also the aria-label for the icon-only mobile button. */
  label: string;
  /** Leading icon, rendered on both breakpoints. */
  icon: ReactNode;
  onClick?: ButtonProps['onClick'];
  variant?: ButtonProps['variant'];
  disabled?: boolean;
  /**
   * What the action needs (`usePermissionRequirement`, RBAC): unmet, both buttons are disabled and the reason is their
   * tooltip; met, they are drawn as without it.
   */
  requires?: ActionRequirement;
  /** Extra classes applied to both the desktop and mobile button. */
  className?: string;
}

const DESKTOP_ONLY = 'hidden content-md:inline-flex';
const MOBILE_ONLY = 'content-md:hidden';

/**
 * Action button that shows an icon + label on desktop (md+) and collapses to an
 * icon-only button on mobile. Implemented as two CSS-toggled buttons (`md:`) so
 * there is no SSR/hydration flash — mirrors the lib's PageActions icon-only
 * pattern.
 */
export function ResponsiveActionButton({
  label,
  icon,
  onClick,
  variant = 'outline',
  disabled,
  requires,
  className,
}: ResponsiveActionButtonProps) {
  const inert = disabled || isUnmet(requires);
  return (
    <>
      {/* Desktop: icon + label */}
      <RequirementTooltip requires={requires} className={DESKTOP_ONLY}>
        <Button
          variant={variant}
          onClick={onClick}
          disabled={inert}
          leftIcon={icon}
          className={cn(DESKTOP_ONLY, className)}
        >
          {label}
        </Button>
      </RequirementTooltip>
      {/* Mobile: icon only */}
      <RequirementTooltip requires={requires} className={MOBILE_ONLY}>
        <Button
          variant={variant}
          size="icon"
          onClick={onClick}
          disabled={inert}
          aria-label={label}
          leftIcon={icon}
          className={cn(MOBILE_ONLY, className)}
        />
      </RequirementTooltip>
    </>
  );
}
