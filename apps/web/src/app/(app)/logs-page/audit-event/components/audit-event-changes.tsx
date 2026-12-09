'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { auditEventChanges_event$key } from '@/__generated__/auditEventChanges_event.graphql';
import { auditChangeRows, auditNoChangesNote } from '../../audit/lib/audit-changes';
import { AUDIT_EVENT_CARD_CLASS, AuditEventBlock } from './audit-event-block';

const changesFragment = graphql`
  fragment auditEventChanges_event on AuditEventDetails {
    action
    outcome
    changes
  }
`;

/** The changed fields a Changes table typically holds, while it is read. */
const AUDIT_CHANGES_SKELETON_LINES = 2;

const CELL_CLASS = 'break-words py-[var(--spacing-system-xs)]';

/** Changes: field, before, after for each changed field; otherwise why there are none. */
export function AuditChangesBlock({ eventRef }: { eventRef: auditEventChanges_event$key | null }) {
  const event = useFragment(changesFragment, eventRef);
  const loading = useLoadingScope() || !event;
  if (loading) {
    return (
      <AuditEventBlock title="Changes">
        <div className={AUDIT_EVENT_CARD_CLASS}>
          <TextLineSkeleton type="h4" lines={AUDIT_CHANGES_SKELETON_LINES} />
        </div>
      </AuditEventBlock>
    );
  }
  const rows = auditChangeRows(event.changes);
  if (rows.length === 0) {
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
      <div className={`${AUDIT_EVENT_CARD_CLASS} overflow-x-auto`}>
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="text-ods-text-secondary text-h6">
              <th scope="col" className="w-1/4 pb-[var(--spacing-system-xs)] pr-[var(--spacing-system-s)] font-normal">
                Field
              </th>
              <th scope="col" className="pb-[var(--spacing-system-xs)] pr-[var(--spacing-system-s)] font-normal">
                Before
              </th>
              <th scope="col" className="pb-[var(--spacing-system-xs)] font-normal">
                After
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.field} className="border-t border-ods-border align-top text-ods-text-primary text-h6">
                <th scope="row" className={`${CELL_CLASS} pr-[var(--spacing-system-s)] font-normal text-code`}>
                  {row.field}
                </th>
                <td className={`${CELL_CLASS} pr-[var(--spacing-system-s)] text-ods-text-secondary`}>{row.before}</td>
                <td className={CELL_CLASS}>{row.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AuditEventBlock>
  );
}
