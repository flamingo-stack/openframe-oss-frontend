'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { auditEventChanges_event$key } from '@/__generated__/auditEventChanges_event.graphql';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { auditChangeRows, auditNoChangesNote } from '../../audit/lib/audit-changes';
import { AuditChangesTable } from './audit-changes-table';
import { AUDIT_EVENT_CARD_CLASS, AuditEventBlock } from './audit-event-block';

const changesFragment = graphql`
  fragment auditEventChanges_event on AuditEventDetails {
    action
    outcome
    changes
  }
`;

function AuditChangesContent({ eventRef }: { eventRef: auditEventChanges_event$key | null }) {
  const event = useFragment(changesFragment, eventRef);
  const reading = useLoadingScope() || !event;
  const rows = reading ? null : auditChangeRows(event.changes);
  if (event && rows?.length === 0) {
    const note = auditNoChangesNote({ action: event.action, outcome: event.outcome });
    return (
      <AuditEventBlock title="Changes">
        <div className={`${AUDIT_EVENT_CARD_CLASS} flex flex-col gap-[var(--spacing-system-xxs)]`}>
          <p className="text-ods-text-primary text-h4">{note.title}</p>
          <p className="text-ods-text-secondary text-h6">{note.description}</p>
        </div>
      </AuditEventBlock>
    );
  }
  return (
    <AuditEventBlock title="Changes">
      <AuditChangesTable rows={rows} />
    </AuditEventBlock>
  );
}

/**
 * Changes: field, before, after for each changed field; otherwise why there are none. The app's table (cards, or the
 * grid under the `data-table-grid` flag); a section of the event's page, so the page scrolls and the header pins.
 */
export function AuditChangesBlock({ eventRef }: { eventRef: auditEventChanges_event$key | null }) {
  return (
    <TableLayoutScope>
      <AuditChangesContent eventRef={eventRef} />
    </TableLayoutScope>
  );
}
