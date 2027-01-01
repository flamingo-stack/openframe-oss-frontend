'use client';

import {
  type ActionRequirement,
  TouchFriendlyTooltip,
  unmetRequirement,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';

/**
 * The reason on a control the core lib draws without a `requires` of its own (a plain `Button`, a `Switch`, the app's
 * button shells), as the lib draws it on a page action (RBAC, CU-17tkuw6b73x): the host disables the control
 * (`isUnmet`), this puts "Needs Manage on Devices" in its tooltip.
 *
 * A disabled control takes no pointer and no focus, so its tooltip would never open: the reason is read from a
 * focusable box around it, on hover, focus or a tap (a phone has no hover). Met, or no requirement: the control itself,
 * with no box.
 *
 * `className` goes on that box: a control shown only at some widths (`hidden content-md:inline-flex`) passes its own
 * visibility classes, or the box stays visible, and focusable, at the widths where the control is not.
 */
export function RequirementTooltip({
  requires,
  className,
  children,
}: {
  requires?: ActionRequirement;
  className?: string;
  children: ReactNode;
}) {
  const unmet = unmetRequirement(requires);
  if (!unmet) return children;
  return (
    <TouchFriendlyTooltip content={unmet.reason} side="top">
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A disabled button takes no focus, so the
       * box around it does: it is the one place the reason can be read from by keyboard. */}
      <span tabIndex={0} className={cn('inline-flex cursor-not-allowed', className)}>
        {children}
      </span>
    </TouchFriendlyTooltip>
  );
}

/** The control is to be drawn disabled: its requirement is not met. */
export function isUnmet(requires: ActionRequirement | undefined): boolean {
  return unmetRequirement(requires) !== undefined;
}
