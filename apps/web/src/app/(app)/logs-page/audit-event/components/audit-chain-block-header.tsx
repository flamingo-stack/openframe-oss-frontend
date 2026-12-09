'use client';

import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { BLOCK_CELLS_CLASS, BLOCK_CELLS_WITH_ACTION_CLASS, ROW_FRAME_CLASS } from './audit-chain-row-frame';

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
