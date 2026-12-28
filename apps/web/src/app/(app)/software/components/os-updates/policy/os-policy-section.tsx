'use client';

import type { ReactNode } from 'react';

interface OsPolicySectionProps {
  /** Null: the fields at the top of the form, under no heading. */
  title: string | null;
  /** The note under the section's fields. */
  hint?: ReactNode;
  children: ReactNode;
}

/** One block of the policy form (design P2): its heading, its fields, the note under them. */
export function OsPolicySection({ title, hint, children }: OsPolicySectionProps) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]">
      {title && <h2 className="text-ods-text-primary text-h2">{title}</h2>}
      {children}
      {hint && <p className="text-ods-text-secondary text-h6">{hint}</p>}
    </section>
  );
}
