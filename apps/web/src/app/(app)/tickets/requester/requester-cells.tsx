'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { DataTable, TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { Dialog } from '../types/dialog.types';
import { howWeKnowLabel, REQUESTER_UNKNOWN, requesterName } from './requester-presentation';
import type { TicketRowRequester } from './ticket-requester-query';

/** What a row's requester cell reads: the name over how we know, or "Requester unknown". */
export function rowRequesterLines(requester: TicketRowRequester | undefined): { name: string; source: string | null } {
  if (!requester?.requesterPerson) return { name: REQUESTER_UNKNOWN, source: null };
  return { name: requesterName(requester.requesterPerson), source: howWeKnowLabel(requester.requesterSource) };
}

export interface RequesterCellProps {
  ticket: Dialog;
  requesters: Map<string, TicketRowRequester>;
  loading: boolean;
}

/** The card row's cell: the name over how we know (F78); two bars while the row or its requester is read. */
export function RequesterCell({ ticket, requesters, loading }: RequesterCellProps) {
  if (useLoadingScope() || loading) {
    return (
      <div className="flex min-w-0 flex-col justify-center gap-[var(--spacing-system-xxs)]">
        <TextLineSkeleton type="h4" className="w-3/4" />
        <TextLineSkeleton type="h6" className="w-1/2" />
      </div>
    );
  }
  const { name, source } = rowRequesterLines(requesters.get(ticket.id));
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText tone={source ? undefined : 'secondary'}>{name}</TruncateText>
      {source && (
        <TruncateText variant="h6" tone="secondary">
          {source}
        </TruncateText>
      )}
    </div>
  );
}

/** The grid's one-line form: the name, how we know beside it. */
export function RequesterGridCell({ ticket, requesters, loading }: RequesterCellProps) {
  if (useLoadingScope() || loading) return <DataTable.Cell text="" />;
  const { name, source } = rowRequesterLines(requesters.get(ticket.id));
  return <DataTable.Cell text={name} secondary={source ?? undefined} />;
}
