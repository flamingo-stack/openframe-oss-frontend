'use client';

import {
  AlertTriangleIcon,
  CheckCircleIcon,
  InfoCircleIcon,
  XmarkIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';

export type OsNoticeTone = 'info' | 'success' | 'warning';

export interface OsNoticeAction {
  label: string;
  onClick?: () => void;
  href?: string;
  /** The notice's main action: the accent button (Turn On for All); the others are outlined. */
  primary?: boolean;
  disabled?: boolean;
  /** What the action needs (RBAC): unmet, the button is disabled and says why. */
  requires?: ActionRequirement;
}

const TONE = {
  info: { frame: 'border-ods-border bg-ods-card', title: 'text-ods-text-primary', text: 'text-ods-text-secondary' },
  success: { frame: 'border-ods-border bg-ods-card', title: 'text-ods-text-primary', text: 'text-ods-text-secondary' },
  warning: {
    frame: 'border-ods-warning-tint-border bg-ods-warning-tint',
    title: 'text-ods-warning-tint-text',
    text: 'text-ods-warning-tint-text',
  },
} satisfies Record<OsNoticeTone, { frame: string; title: string; text: string }>;

function ToneIcon({ tone }: { tone: OsNoticeTone }) {
  if (tone === 'warning') return <AlertTriangleIcon className="size-6 shrink-0 text-ods-warning" />;
  if (tone === 'success') return <CheckCircleIcon className="size-6 shrink-0 text-ods-text-secondary" />;
  return <InfoCircleIcon className="size-6 shrink-0 text-ods-text-secondary" />;
}

interface OsNoticeProps {
  tone: OsNoticeTone;
  title: string;
  description: ReactNode;
  actions?: readonly OsNoticeAction[];
  /** A closable notice (the success one after Turn On for All): the × at its end. */
  onDismiss?: () => void;
  className?: string;
}

/**
 * The notice row of the OS & Updates screens (designs 6489:155548, U1b, U1f, P1, U2, D1): its mark, a bold line and
 * its explanation, and its buttons. The buttons go under the text on a narrow content area, beside it from 720px up.
 * A warning is drawn on the warning tint; the others on the card.
 */
export function OsNotice({ tone, title, description, actions = [], onDismiss, className }: OsNoticeProps) {
  const colors = TONE[tone];
  return (
    <div
      role={tone === 'warning' ? 'alert' : 'status'}
      className={cn(
        'flex flex-col gap-[var(--spacing-system-s)] rounded-md border p-[var(--spacing-system-m)] content-md:flex-row content-md:items-center',
        colors.frame,
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-[var(--spacing-system-m)]">
        <ToneIcon tone={tone} />
        <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
          <p className={cn('text-h3', colors.title)}>{title}</p>
          <div className={cn('text-h6', colors.text)}>{description}</div>
        </div>
      </div>
      {(actions.length > 0 || onDismiss) && (
        <div className="flex shrink-0 flex-wrap items-center gap-[var(--spacing-system-s)]">
          {actions.map(action => (
            <RequirementTooltip key={action.label} requires={action.requires}>
              <Button
                variant={action.primary ? 'accent' : 'outline'}
                href={action.href}
                onClick={action.onClick}
                disabled={action.disabled || isUnmet(action.requires)}
              >
                {action.label}
              </Button>
            </RequirementTooltip>
          ))}
          {onDismiss && (
            <Button
              variant="transparent"
              size="icon"
              aria-label="Dismiss"
              onClick={onDismiss}
              leftIcon={<XmarkIcon className="text-ods-text-secondary" />}
            />
          )}
        </div>
      )}
    </div>
  );
}
