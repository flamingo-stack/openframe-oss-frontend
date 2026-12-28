'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';

interface CustomerTabHeaderProps {
  title: string;
  /** A line under the title. It names the record, so it is a bar while that is read (a loading scope). */
  subtitle?: string;
  rightActions?: ReactNode;
}

/** The heading of a section in a detail page's tab (a customer's, a person's) — title + optional right-side actions. */
export function CustomerTabHeader({ title, subtitle, rightActions }: CustomerTabHeaderProps) {
  const loading = useLoadingScope();
  const heading = <h2 className="text-ods-text-primary text-h2">{title}</h2>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      {subtitle ? (
        <div className="min-w-0">
          {heading}
          {loading ? (
            <TextLineSkeleton type="h6" className="w-64" />
          ) : (
            <p className="break-words text-ods-text-secondary text-h6">{subtitle}</p>
          )}
        </div>
      ) : (
        heading
      )}
      {rightActions && <div className="flex items-center gap-2">{rightActions}</div>}
    </div>
  );
}
