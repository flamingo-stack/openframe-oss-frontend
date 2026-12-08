'use client';

import { Chevron02RightIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { EmptyValue } from '@/app/components/shared/empty-value';
import { routes } from '@/lib/routes';
import type { AuditChainRow } from '../../audit/lib/audit-chain';
import { auditOutcomeTag } from '../../audit/lib/audit-event-fields';
import { formatAuditChainTime } from '../../audit/lib/audit-time';

/** What every row of the chain needs to know about the page it is drawn on. */
export interface ChainContext {
  /** The open event's id: its row is marked, never a link. */
  openId: string;
  /** The open event's time: a row on another UTC day shows its day. */
  reference: string;
  /** The path from the top of the chain to the open event. */
  path: AuditChainRow[];
}

/** Each level sits under its parent, on a rail. */
export const RAIL_CLASS = 'ml-[var(--spacing-system-sf)] border-l border-ods-border pl-[var(--spacing-system-sf)]';
/** Every row keeps room for the open row's bar, so the rows of a level line up. */
const ROW_FRAME_CLASS =
  'flex items-center gap-[var(--spacing-system-s)] rounded-[6px] border-l-2 border-transparent px-[var(--spacing-system-s)] py-[var(--spacing-system-xs)]';
const OPEN_ROW_CLASS = 'border-ods-accent bg-ods-bg-surface';
const LINK_ROW_CLASS =
  'block rounded-[6px] transition-colors hover:bg-ods-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ods-accent';
const TIME_CLASS = 'shrink-0 whitespace-nowrap text-ods-text-secondary text-h6 tabular-nums';
/** A block row's cells (time, what the row is, reason), stacked in a narrow column. */
const BLOCK_CELLS_CLASS =
  'grid grid-cols-1 gap-x-[var(--spacing-system-s)] content-md:grid-cols-[5.5rem_minmax(0,2fr)_minmax(0,3fr)] content-md:items-center';
/** The same cells with the row's action ahead of what it was done to: a block whose rows differ in action. */
const BLOCK_CELLS_WITH_ACTION_CLASS =
  'grid grid-cols-1 gap-x-[var(--spacing-system-s)] content-md:grid-cols-[5.5rem_minmax(0,2fr)_minmax(0,2fr)_minmax(0,2fr)] content-md:items-center';

/** The outcome tag of a row. */
function OutcomeTag({ outcome }: { outcome: string }) {
  const tag = auditOutcomeTag(outcome);
  return <Tag label={tag.label} variant={tag.variant} size="stamp" />;
}

/** The open event's mark (brief 5.4: a bar and an "Open" tag). */
function OpenTag() {
  return <Tag label="Open" variant="primary" size="stamp" />;
}

/** A row that opens its event's page; the open event's row is marked instead. */
function ChainRowLink({ row, context, children }: { row: AuditChainRow; context: ChainContext; children: ReactNode }) {
  if (row.eventId === context.openId) return <div aria-current="page">{children}</div>;
  return (
    <Link href={routes.logs.auditEvent(row.eventId)} className={LINK_ROW_CLASS}>
      {children}
    </Link>
  );
}

/** A rail row (brief 5.4): time, actor, action, outcome; the chevron opens the event. */
export function AuditChainRailRow({ row, context }: { row: AuditChainRow; context: ChainContext }) {
  const isOpen = row.eventId === context.openId;
  return (
    <ChainRowLink row={row} context={context}>
      <div className={cn(ROW_FRAME_CLASS, isOpen && OPEN_ROW_CLASS)}>
        <span className={cn(TIME_CLASS, 'w-[5.5rem]')}>{formatAuditChainTime(row.occurredAt, context.reference)}</span>
        <div className="flex min-w-0 flex-1 flex-col content-md:flex-row content-md:items-center content-md:gap-[var(--spacing-system-s)]">
          <span className="min-w-0 truncate text-ods-text-primary text-h4 content-md:order-2 content-md:flex-[2]">
            {row.actionLabel}
          </span>
          <span className="min-w-0 truncate text-ods-text-primary text-h6 content-md:order-1 content-md:flex-1 content-md:text-h4">
            {row.actor.primary ?? <EmptyValue />}
            {row.actor.secondary && <span className="text-ods-text-secondary"> {row.actor.secondary}</span>}
          </span>
        </div>
        {isOpen && <OpenTag />}
        <OutcomeTag outcome={row.outcome} />
        {!isOpen && <Chevron02RightIcon aria-hidden className="size-4 shrink-0 text-ods-text-secondary" />}
      </div>
    </ChainRowLink>
  );
}

/** The column names over a block's rows (the rows are links: their own text names each cell). */
export function AuditChainBlockHeader({ column, showAction }: { column: string; showAction: boolean }) {
  return (
    <div aria-hidden className={cn(ROW_FRAME_CLASS, 'hidden py-0 text-ods-text-secondary text-h6 content-md:flex')}>
      <div className={cn(showAction ? BLOCK_CELLS_WITH_ACTION_CLASS : BLOCK_CELLS_CLASS, 'flex-1')}>
        <span>Time</span>
        {showAction && <span>Action</span>}
        <span>{column}</span>
        <span>Reason</span>
      </div>
      <span>Outcome</span>
      <span className="size-4 shrink-0" />
    </div>
  );
}

/** A block row (brief 5.4): time, the action when the block's rows differ in it, what the row is, reason, outcome. */
export function AuditChainBlockRow({
  row,
  pinned,
  context,
  showAction,
}: {
  row: AuditChainRow;
  pinned: boolean;
  context: ChainContext;
  showAction: boolean;
}) {
  const isOpen = row.eventId === context.openId;
  return (
    <ChainRowLink row={row} context={context}>
      <div
        className={cn(ROW_FRAME_CLASS, isOpen && OPEN_ROW_CLASS)}
        // The path's row is not on the loaded page: it is drawn after it, ahead of the rows not loaded yet.
        data-pinned={pinned || undefined}
      >
        <div className={cn(showAction ? BLOCK_CELLS_WITH_ACTION_CLASS : BLOCK_CELLS_CLASS, 'min-w-0 flex-1')}>
          <span className={TIME_CLASS}>{formatAuditChainTime(row.occurredAt, context.reference)}</span>
          {showAction && <span className="min-w-0 truncate text-ods-text-primary text-h4">{row.actionLabel}</span>}
          <span className="min-w-0 truncate text-ods-text-primary text-h4">{row.target ?? <EmptyValue />}</span>
          <span className="min-w-0 truncate text-ods-text-secondary text-h6 content-md:text-h4">
            {row.reason ?? <EmptyValue />}
          </span>
        </div>
        {isOpen && <OpenTag />}
        <OutcomeTag outcome={row.outcome} />
        {!isOpen && <Chevron02RightIcon aria-hidden className="size-4 shrink-0 text-ods-text-secondary" />}
      </div>
    </ChainRowLink>
  );
}
