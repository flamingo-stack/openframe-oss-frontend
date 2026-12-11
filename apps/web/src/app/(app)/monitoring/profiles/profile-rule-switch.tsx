'use client';

import { Label, Switch } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useId } from 'react';

export function ProfileRuleSwitch({
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-[var(--spacing-system-s)] rounded-md border border-ods-border p-[var(--spacing-system-s)]">
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
      <div>
        <Label htmlFor={id} className="text-h4">
          {title}
        </Label>
        <p className="text-ods-text-secondary text-h6">{description}</p>
      </div>
    </div>
  );
}
