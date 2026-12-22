'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { AlertTriangleIcon, InfoCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { FloatingTooltip, TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { EmptyValue } from '@/app/components/shared/empty-value';

/** What a value with a mark shows: its text, or a word in place of one; the ⚠ and what it means. */
export interface WarningValueContent {
  /** Null = the muted empty mark. */
  text: string | null;
  /** Secondary text: a word in place of a value ("Collecting"). */
  muted?: boolean;
  /** The ⚠ beside the text, with what it means. */
  warning?: string;
  /** The ⓘ beside the text, with what the value is. */
  info?: string;
}

/**
 * A value in a cell or a summary field with the ⚠ the design draws beside it, its meaning in a tooltip: a stability
 * score under the line (U1, U2, D1), a scan that is getting old (D1); or with the ⓘ that says what the value
 * is. Null = still loading.
 */
export function WarningValue({ value }: { value: WarningValueContent | null }) {
  const loading = useLoadingScope() || value === null;
  if (loading) return <TextLineSkeleton type="h4" as="span" className="w-16 max-w-full" />;
  if (!value.text && !value.info) {
    return (
      <span className="text-h4">
        <EmptyValue />
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      {value.text ? (
        <TruncateText className={cn(value.muted && 'text-ods-text-secondary')}>{value.text}</TruncateText>
      ) : (
        <EmptyValue />
      )}
      {value.warning && (
        <ValueMark hint={value.warning} icon={<AlertTriangleIcon size={16} className="text-ods-warning" />} />
      )}
      {value.info && (
        <ValueMark hint={value.info} icon={<InfoCircleIcon size={16} className="text-ods-text-secondary" />} />
      )}
    </span>
  );
}

/** A mark beside a value, its meaning in a tooltip and as its accessible name. */
function ValueMark({ hint, icon }: { hint: string; icon: ReactNode }) {
  return (
    <FloatingTooltip as="span" content={hint} triggerClassName="flex shrink-0">
      <span role="img" aria-label={hint} className="flex">
        {icon}
      </span>
    </FloatingTooltip>
  );
}
