'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { FloatingTooltip, TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { EmptyValue } from '@/app/components/shared/empty-value';
/** What a value with a mark shows: its text, or a word in place of one; the ⚠ and what it means. */
export interface WarningValueContent {
  /** Null = the muted empty mark. */
  text: string | null;
  /** Secondary text: a word in place of a value ("Collecting"). */
  muted?: boolean;
  /** The ⚠ beside the text, with what it means. */
  warning?: string;
}

/**
 * A value in a cell or a summary field with the ⚠ the design draws beside it, its meaning in a tooltip: a stability
 * score under the line (U1, U2, D1), a scan that is getting old (D1). Null = still loading.
 */
export function WarningValue({ value }: { value: WarningValueContent | null }) {
  const loading = useLoadingScope() || value === null;
  if (loading) return <TextLineSkeleton type="h4" as="span" className="w-16 max-w-full" />;
  if (!value.text) {
    return (
      <span className="text-h4">
        <EmptyValue />
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <TruncateText className={cn(value.muted && 'text-ods-text-secondary')}>{value.text}</TruncateText>
      {value.warning && (
        <FloatingTooltip as="span" content={value.warning} triggerClassName="flex shrink-0">
          <span role="img" aria-label={value.warning} className="flex">
            <AlertTriangleIcon size={16} className="text-ods-warning" />
          </span>
        </FloatingTooltip>
      )}
    </span>
  );
}
