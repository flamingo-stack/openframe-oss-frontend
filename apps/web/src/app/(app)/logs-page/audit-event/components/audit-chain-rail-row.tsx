'use client';

import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { EmptyValue } from '@/app/components/shared/empty-value';
import type { AuditChainRow } from '../../audit/lib/audit-chain';
import { formatAuditChainTime } from '../../audit/lib/audit-time';
import { AuditChainRowFrame, type ChainContext, TIME_CLASS } from './audit-chain-row-frame';

/** A rail row (brief 5.4): time, actor, action, outcome; the chevron opens the event. */
export function AuditChainRailRow({ row, context }: { row: AuditChainRow; context: ChainContext }) {
  return (
    <AuditChainRowFrame row={row} context={context}>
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
    </AuditChainRowFrame>
  );
}
