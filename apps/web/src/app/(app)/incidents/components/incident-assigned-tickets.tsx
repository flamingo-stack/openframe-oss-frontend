'use client';

import { SectionLoadError } from '@/app/components/shared';
import {
  ASSIGNED_ITEMS_LOAD_ERROR_MESSAGE,
  AssignedItemsContent,
  useAssignedItems,
  useInsightGroupTickets,
  withGroupTickets,
} from '@/components/assignments';
import { loadErrorProps } from '@/lib/query-state';

/**
 * "Assigned Ticket": the tickets filed from this incident. The server records
 * each link as an assignment: owned by the finding (item INSIGHT → target
 * TICKET) when a ticket is created with `insightId`, owned by the incident group
 * (item INSIGHT_GROUP → target TICKET) for the ticket rule's and when one is
 * created with `insightGroupId`. Both are read and a ticket linked to both shows
 * once, in the ticket page's Assigned Items view. Nothing while loading or empty —
 * a section that appears with its rows (both reads answered, so they do not
 * arrive in two steps), not a slot the page reserves. A tickets read that did not
 * answer draws the section with the reason, above the other read's rows.
 */
export function IncidentAssignedTickets({
  incidentId,
  insightGroupId,
}: {
  incidentId: string | null;
  insightGroupId: string | null;
}) {
  const finding = useAssignedItems({ itemId: incidentId, itemType: 'INSIGHT' });
  const group = useInsightGroupTickets(insightGroupId);
  const assigned = withGroupTickets(finding, group);
  if (assigned.loadingTypes.TICKET) return null;
  const hasTickets = !!assigned.tickets?.length;
  if (!hasTickets && !assigned.failedTypes.TICKET) return null;
  return (
    <section data-loading-optional className="flex flex-col gap-[var(--spacing-system-m)]">
      <h2 className="text-ods-text-primary text-h2">Assigned Ticket</h2>
      {/* The view draws the reason only when it has no rows: beside rows it would say nothing. */}
      {hasTickets && assigned.failedTypes.TICKET && (
        <SectionLoadError {...loadErrorProps(assigned.isOffline, ASSIGNED_ITEMS_LOAD_ERROR_MESSAGE, assigned.retry)} />
      )}
      <AssignedItemsContent assigned={assigned} itemType="INSIGHT" showTitle={false} />
    </section>
  );
}
