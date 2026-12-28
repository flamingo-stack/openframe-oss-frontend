'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  FloatingTooltip,
  InfoHint,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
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
  /** The ⓘ beside the text: what the value is called, and what it is. */
  info?: { label: string; hint: string };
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
      {value.warning && <WarningMark hint={value.warning} />}
      {value.info && <InfoHint label={value.info.label}>{value.info.hint}</InfoHint>}
    </span>
  );
}

/**
 * The ⚠ beside a value, its meaning in a tooltip (hover or keyboard focus) and as its accessible name. A press on it asks
 * what it means, so it does not open the row it sits in.
 */
function WarningMark({ hint }: { hint: string }) {
  return (
    <FloatingTooltip as="span" content={hint} triggerClassName="flex shrink-0">
      <Button type="button" variant="transparent" size="icon-inline" aria-label={hint} data-no-row-click>
        <AlertTriangleIcon size={16} className="text-ods-warning" />
      </Button>
    </FloatingTooltip>
  );
}
