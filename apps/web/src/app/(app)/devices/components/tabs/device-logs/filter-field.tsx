'use client';

import { Label } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useId } from 'react';

/** One field of the filter modal: its label over the control, which the label names as a group. */
export function FilterField({ label, children }: { label: string; children: ReactNode }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-[var(--spacing-system-xsf)]">
      <Label id={labelId} variant="large">
        {label}
      </Label>
      {children}
    </div>
  );
}
