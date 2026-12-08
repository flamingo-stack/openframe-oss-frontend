'use client';

import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { EmptyValue } from '@/app/components/shared/empty-value';
import type { AuditChainRow } from '../../audit/lib/audit-chain';
import { formatAuditChainTime } from '../../audit/lib/audit-time';
import {
  AuditChainRowFrame,
  BLOCK_CELLS_CLASS,
  BLOCK_CELLS_WITH_ACTION_CLASS,
  type ChainContext,
  TIME_CLASS,
} from './audit-chain-row-frame';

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
  return (
    <AuditChainRowFrame row={row} context={context} pinned={pinned}>
      <div className={cn(showAction ? BLOCK_CELLS_WITH_ACTION_CLASS : BLOCK_CELLS_CLASS, 'min-w-0 flex-1')}>
        <span className={TIME_CLASS}>{formatAuditChainTime(row.occurredAt, context.reference)}</span>
        {showAction && <span className="min-w-0 truncate text-ods-text-primary text-h4">{row.actionLabel}</span>}
        <span className="min-w-0 truncate text-ods-text-primary text-h4">{row.target ?? <EmptyValue />}</span>
        <span className="min-w-0 truncate text-ods-text-secondary text-h6 content-md:text-h4">
          {row.reason ?? <EmptyValue />}
        </span>
      </div>
    </AuditChainRowFrame>
  );
}
