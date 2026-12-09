'use client';

import type { ReactNode } from 'react';
import { InfoCell } from '@/app/components/shared/info-cell';

/** One value-over-label cell of a block; a missing value draws the muted "—" (`InfoCell`), a bar while the event is read. */
export function AuditEventField({ label, value }: { label: string; value: ReactNode }) {
  return <InfoCell label={label} value={value} className="gap-[var(--spacing-system-xxs)]" />;
}
