'use client';

import { PlusCircleIcon, TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  Button,
  DataTable,
  InfoHint,
  Tag,
  TouchFriendlyTooltip,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn, formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { GridRowActionButton } from '@/app/components/shared/grid-row-action-button';
import { heldEmailReasonHint, heldEmailReasonTag, RELEASE_UNAVAILABLE_HINT } from '../../utils/held-email-presentation';
import { type HeldEmailRow, heldEmailSender, heldEmailSubject } from './held-email-row';

// A loading scope's rows are placeholders that carry their `id` alone: a cell draws from what the row has.

/** EMAIL in card rows: the subject, who it is from under it. */
export function HeldEmailCell({ row }: { row: HeldEmailRow }) {
  const loading = useLoadingScope();
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText className={loading ? 'w-48' : undefined}>{heldEmailSubject(row)}</TruncateText>
      <TruncateText variant="h6" tone="secondary" className={loading ? 'w-32' : undefined}>
        {heldEmailSender(row)}
      </TruncateText>
    </div>
  );
}

/** EMAIL in the grid (Figma settings 6236-119813): the subject, who it is from after it. */
export function HeldEmailGridCell({ row }: { row: HeldEmailRow }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return <DataTable.Cell text={heldEmailSubject(row)} secondary={heldEmailSender(row) || undefined} />;
}

/** MAILBOX (the workspace's Tickets on Hold): the address the email reached. */
export function HeldMailboxCell({ row }: { row: HeldEmailRow }) {
  const loading = useLoadingScope();
  return <TruncateText className={loading ? 'w-40' : undefined}>{row.mailboxAddress ?? ''}</TruncateText>;
}

export function HeldMailboxGridCell({ row }: { row: HeldEmailRow }) {
  return <DataTable.Cell text={row.mailboxAddress ?? ''} />;
}

/** The reason's tag, with what it means beside it where the label alone does not say (Forwarded by hand). */
function ReasonTag({ reason, loading = false }: { reason: string | null | undefined; loading?: boolean }) {
  const tag = reason ? heldEmailReasonTag(reason) : null;
  const hint = loading ? null : heldEmailReasonHint(reason);
  const label = <Tag label={tag?.label ?? ''} variant={tag?.variant} loading={loading} />;
  if (!hint) return label;
  return (
    <span className="inline-flex items-center gap-[var(--spacing-system-xxs)]">
      {label}
      <InfoHint label={tag?.label}>{hint}</InfoHint>
    </span>
  );
}

/** STATUS in card rows: why it is held, how long ago under it. */
export function HeldStatusCell({ row }: { row: HeldEmailRow }) {
  const loading = useLoadingScope();
  return (
    <div className="flex min-w-0 flex-col items-start justify-center gap-[var(--spacing-system-xxs)]">
      <ReasonTag reason={row.reason} loading={loading} />
      <TruncateText variant="h6" tone="secondary" className={loading ? 'w-20' : undefined}>
        {row.heldAt ? formatRelativeTime(row.heldAt) : ''}
      </TruncateText>
    </div>
  );
}

/** STATUS in the grid (Figma settings 6236-119813): how long ago, then why it is held. */
export function HeldStatusGridCell({ row }: { row: HeldEmailRow }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return (
    <DataTable.Cell
      text={row.heldAt ? formatRelativeTime(row.heldAt) : ''}
      tag={row.reason ? <ReasonTag reason={row.reason} /> : undefined}
    />
  );
}

export interface HeldEmailActions {
  onDiscard: (row: HeldEmailRow) => void;
  onRelease: (row: HeldEmailRow) => void;
  /**
   * What Discard and Create Ticket need (Tickets Manage, RBAC): unmet, both are drawn disabled with the reason, which
   * then takes the place of Create Ticket's own hint.
   */
  requires?: ActionRequirement;
}

const DISCARD_LABEL = 'Discard email';
const RELEASE_LABEL = 'Create ticket';

function releaseLabel(off: boolean): string {
  return off ? `${RELEASE_LABEL}: ${RELEASE_UNAVAILABLE_HINT}` : RELEASE_LABEL;
}

/**
 * A Create Ticket that is off says why on hover or tap (a disabled button takes no pointer events: the wrapper does),
 * and to a screen reader in its own name (`releaseLabel`).
 */
function WithReleaseHint({ off, children }: { off: boolean; children: ReactNode }) {
  if (!off) return children;
  return (
    <TouchFriendlyTooltip content={RELEASE_UNAVAILABLE_HINT} side="top">
      <span className="inline-flex cursor-not-allowed [&_button]:pointer-events-none">{children}</span>
    </TouchFriendlyTooltip>
  );
}

/** Discard and Create Ticket of a card row, in its last cell. Static chrome: a loading row draws them real and inert. */
export function HeldEmailActionsCell({
  row,
  onDiscard,
  onRelease,
  requires,
}: { row: HeldEmailRow } & HeldEmailActions) {
  const loading = useLoadingScope();
  const unmet = isUnmet(requires);
  const releaseOff = !loading && row.canRelease === false;
  return (
    <div
      data-no-row-click
      className="pointer-events-auto flex items-center justify-end gap-[var(--spacing-system-xsf)]"
    >
      <RequirementTooltip requires={requires}>
        <Button
          variant="outline"
          size="icon"
          leftIcon={
            <TrashIcon className={cn('h-6 w-6', loading || unmet ? 'text-ods-error-secondary' : 'text-ods-error')} />
          }
          aria-label={DISCARD_LABEL}
          disabled={loading || unmet}
          onClick={() => onDiscard(row)}
        />
      </RequirementTooltip>
      <RequirementTooltip requires={requires}>
        <WithReleaseHint off={releaseOff && !unmet}>
          <Button
            variant="outline"
            size="icon"
            leftIcon={<PlusCircleIcon className="h-6 w-6" />}
            aria-label={releaseLabel(releaseOff)}
            disabled={loading || releaseOff || unmet}
            onClick={() => onRelease(row)}
          />
        </WithReleaseHint>
      </RequirementTooltip>
    </div>
  );
}

export function HeldDiscardGridAction({
  row,
  onDiscard,
  requires,
}: {
  row: HeldEmailRow;
  onDiscard: HeldEmailActions['onDiscard'];
  requires?: ActionRequirement;
}) {
  return (
    <GridRowActionButton
      label={DISCARD_LABEL}
      icon={<TrashIcon className="h-6 w-6 text-ods-error" />}
      onClick={() => onDiscard(row)}
      requires={requires}
    />
  );
}

export function HeldReleaseGridAction({
  row,
  onRelease,
  requires,
}: {
  row: HeldEmailRow;
  onRelease: HeldEmailActions['onRelease'];
  requires?: ActionRequirement;
}) {
  const releaseOff = !useLoadingScope() && row.canRelease === false;
  return (
    <WithReleaseHint off={releaseOff && !isUnmet(requires)}>
      <GridRowActionButton
        label={releaseLabel(releaseOff)}
        icon={<PlusCircleIcon className="h-6 w-6" />}
        disabled={releaseOff}
        onClick={() => onRelease(row)}
        requires={requires}
      />
    </WithReleaseHint>
  );
}
