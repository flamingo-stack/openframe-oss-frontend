'use client';

import { Label, RadioGroupItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useId } from 'react';
import { LoadingLine } from '@/app/components/shared/loading-line';
import { formatShortCurrency } from '@/lib/format-currency';
import type { DevicePlanMode } from './plan-selection';

interface PlanOptionProps {
  value: DevicePlanMode;
  selected: boolean;
  title: string;
  /** $ per device per month; `null` while it is read, drawn as a bar with the note. */
  rate: number | null;
  note: ReactNode;
}

/** One plan as a card: the whole surface is the radio's label. */
export function PlanOption({ value, selected, title, rate, note }: PlanOptionProps) {
  const id = useId();
  return (
    <Label
      variant="surface"
      htmlFor={id}
      className={cn(
        'flex cursor-pointer items-start gap-[var(--spacing-system-sf)] rounded-md border p-[var(--spacing-system-mf)] transition-colors',
        selected ? 'border-ods-accent bg-ods-warning-secondary' : 'border-ods-border bg-ods-card hover:bg-ods-bg-hover',
      )}
    >
      <RadioGroupItem id={id} value={value} />
      <span className="flex min-w-0 flex-1 flex-col gap-[var(--spacing-system-xxs)]">
        <span className="text-ods-text-primary text-h4">{title}</span>
        {rate == null ? (
          <>
            <LoadingLine as="span" type="h3" className="w-40" />
            <LoadingLine as="span" type="h6" className="w-48" />
          </>
        ) : (
          <>
            <span className={cn('text-h6', selected ? 'text-ods-text-primary' : 'text-ods-text-secondary')}>
              <span className="text-ods-text-primary text-h3">{formatShortCurrency(rate)}</span> per device a month
            </span>
            {/* Secondary text is too faint on the selected card's fill. */}
            <span className={cn('text-h6', selected ? 'text-ods-text-primary' : 'text-ods-text-secondary')}>
              {note}
            </span>
          </>
        )}
      </span>
    </Label>
  );
}
