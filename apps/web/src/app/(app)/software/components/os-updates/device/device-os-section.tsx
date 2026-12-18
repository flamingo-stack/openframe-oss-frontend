'use client';

import type { ReactNode } from 'react';

interface DeviceOsSectionProps {
  title: string;
  /** The buttons right of the title. */
  actions?: ReactNode;
  children: ReactNode;
}

/** A section of the device's OS tab (design D1): its uppercase label, its buttons beside it, its content under them. */
export function DeviceOsSection({ title, actions, children }: DeviceOsSectionProps) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-s)]">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-[var(--spacing-system-s)]">
        <h3 className="uppercase text-ods-text-secondary text-h5">{title}</h3>
        {actions && <div className="flex flex-wrap gap-[var(--spacing-system-s)]">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
