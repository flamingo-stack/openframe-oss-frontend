'use client';

import { Switch } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useId } from 'react';

interface SwitchCardProps {
  label: string;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
}

/** A setting that is on or off (designs P1, P2): the switch, its name and what it does, on the card. */
export function SwitchCard({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  loading,
  className,
}: SwitchCardProps) {
  const id = useId();
  return (
    <div
      className={cn(
        'flex items-start gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-m)]',
        className,
      )}
    >
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} loading={loading} />
      <div className="flex min-w-0 flex-1 flex-col gap-[var(--spacing-system-xxs)]">
        <label htmlFor={id} className="text-ods-text-primary text-h4">
          {label}
        </label>
        {description && <div className="text-ods-text-secondary text-h6">{description}</div>}
      </div>
    </div>
  );
}
