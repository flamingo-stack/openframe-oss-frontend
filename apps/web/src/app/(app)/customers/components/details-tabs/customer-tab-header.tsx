'use client';

import type { ReactNode } from 'react';

interface CustomerTabHeaderProps {
  title: string;
  /** A line under the title. */
  subtitle?: string;
  rightActions?: ReactNode;
}

/** Subtitle row inside an organization detail tab — title + optional right-side actions. */
export function CustomerTabHeader({ title, subtitle, rightActions }: CustomerTabHeaderProps) {
  const heading = <h2 className="text-ods-text-primary text-h2">{title}</h2>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      {subtitle ? (
        <div className="min-w-0">
          {heading}
          <p className="break-words text-ods-text-secondary text-h6">{subtitle}</p>
        </div>
      ) : (
        heading
      )}
      {rightActions && <div className="flex items-center gap-2">{rightActions}</div>}
    </div>
  );
}
