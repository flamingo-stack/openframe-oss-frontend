'use client';

import { Chevron02RightIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { routes } from '@/lib/routes';
import type { AuditChainRow } from '../../audit/lib/audit-chain';
import { auditOutcomeTag } from '../../audit/lib/audit-event-fields';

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
export const ROW_FRAME_CLASS =
  'flex items-center gap-[var(--spacing-system-s)] rounded-[6px] border-l-2 border-transparent px-[var(--spacing-system-s)] py-[var(--spacing-system-xs)]';
/** A row's time, in the chain's narrow first column: a day before the clock (another UTC day) wraps above it. */
export const TIME_CLASS = 'shrink-0 text-ods-text-secondary text-h6 tabular-nums';
/** A block row's cells (time, what the row is, reason), stacked in a narrow column. */
export const BLOCK_CELLS_CLASS =
  'grid grid-cols-1 gap-x-[var(--spacing-system-s)] content-md:grid-cols-[5.5rem_minmax(0,2fr)_minmax(0,3fr)] content-md:items-center';
/** The same cells with the row's action ahead of what it was done to: a block whose rows differ in action. */
export const BLOCK_CELLS_WITH_ACTION_CLASS =
  'grid grid-cols-1 gap-x-[var(--spacing-system-s)] content-md:grid-cols-[5.5rem_minmax(0,2fr)_minmax(0,2fr)_minmax(0,2fr)] content-md:items-center';
const OPEN_ROW_CLASS = 'border-ods-accent bg-ods-bg-surface';
const LINK_ROW_CLASS =
  'block rounded-[6px] transition-colors hover:bg-ods-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ods-accent';

/**
 * A chain row around its cells (brief 5.4): a link that opens the row's event, and after the cells its outcome tag and
 * the chevron. The open event's row is marked instead: a bar and an "Open" tag, no link. `pinned`: a block's path row
 * drawn after the loaded page, ahead of the rows not loaded yet.
 */
export function AuditChainRowFrame({
  row,
  context,
  pinned = false,
  children,
}: {
  row: AuditChainRow;
  context: ChainContext;
  pinned?: boolean;
  children: ReactNode;
}) {
  const isOpen = row.eventId === context.openId;
  const outcome = auditOutcomeTag(row.outcome);
  const frame = (
    <div className={cn(ROW_FRAME_CLASS, isOpen && OPEN_ROW_CLASS)} data-pinned={pinned || undefined}>
      {children}
      {isOpen && <Tag label="Open" variant="primary" size="stamp" />}
      <Tag label={outcome.label} variant={outcome.variant} size="stamp" />
      {!isOpen && <Chevron02RightIcon aria-hidden className="size-4 shrink-0 text-ods-text-secondary" />}
    </div>
  );
  if (isOpen) return <div aria-current="page">{frame}</div>;
  return (
    <Link href={routes.logs.auditEvent(row.eventId)} className={LINK_ROW_CLASS}>
      {frame}
    </Link>
  );
}
