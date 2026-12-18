'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useState } from 'react';
import { rawIdOfType } from '@/lib/relay-id';
import type { ActivityRefreshRequest } from '../components/incident-activity';
import { IncidentAssignedTickets } from '../components/incident-assigned-tickets';
import { IncidentMingoSummary } from '../components/incident-mingo-summary';
import { SnoozeIncidentModal } from '../components/snooze-incident-modal';
import { IncidentGroupDetailsPanel } from './incident-group-details-panel';
import { IncidentGroupHeader, IncidentGroupTitleBlock } from './incident-group-header';
import { IncidentGroupStateLine } from './incident-group-state-line';
import { IncidentGroupTabs } from './incident-group-tabs';
import type { IncidentGroup } from './insight-group-fields';
import { INSIGHT_GROUP_TYPENAME } from './insight-group-route';
import { ResolveIncidentGroupDialog, type ResolveIncidentGroupTarget } from './resolve-incident-group-dialog';
import { useIncidentGroup } from './use-incident-group';
import { useIncidentGroupActions } from './use-incident-group-actions';
import { useIncidentLead } from './use-incident-lead';

interface IncidentGroupDetailsViewProps {
  /** The opaque `InsightGroup.id`. */
  groupId: string;
}

/** `PageLayout`'s two boxes, composed by hand so each island can wait on its own. */
function DetailsFrame({ header, body }: { header: ReactNode; body: ReactNode }) {
  return (
    <div className="flex w-full flex-col px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]">
      {header}
      <div className="flex flex-1 flex-col gap-[var(--spacing-system-l)]">{body}</div>
    </div>
  );
}

/**
 * The tickets linked to the incident or to the finding that opened it, read beside it once that finding is known. An
 * incident whose findings are all gone still shows its own.
 */
function IncidentGroupAssignedTickets({ groupId }: IncidentGroupDetailsViewProps) {
  return (
    <LoadingSuspense className="contents" status={false}>
      <IncidentGroupAssignedTicketsReader groupId={groupId} />
    </LoadingSuspense>
  );
}

function IncidentGroupAssignedTicketsReader({ groupId }: IncidentGroupDetailsViewProps) {
  // An optional section: nothing while the incident is read, as the finding's own section does.
  if (useLoadingScope()) return null;
  return <IncidentGroupAssignedTicketsQuery groupId={groupId} />;
}

function IncidentGroupAssignedTicketsQuery({ groupId }: IncidentGroupDetailsViewProps) {
  const group = useIncidentGroup(groupId);
  const lead = useIncidentLead(group.insightGroupId);
  return <IncidentAssignedTickets incidentId={lead?.member.id ?? null} insightGroupId={group.insightGroupId} />;
}

/**
 * A grouped incident's page: one problem at one customer. The header's actions, Mingo's summary, the line that says
 * where the incident stands, its details, then Affected, Timeline and What Was Done. Resolve (every open device or
 * some) and Snooze each have a dialog, shared by the header and a device's row.
 */
export function IncidentGroupDetailsView({ groupId }: IncidentGroupDetailsViewProps) {
  const [activityRefresh, setActivityRefresh] = useState<ActivityRefreshRequest>();
  const [resolveTarget, setResolveTarget] = useState<ResolveIncidentGroupTarget | null>(null);
  // The audit trail is keyed by the raw id the handle carries.
  const insightGroupId = rawIdOfType(INSIGHT_GROUP_TYPENAME, groupId);
  const refreshActivity = () => setActivityRefresh({ groupId: insightGroupId, requestedAt: Date.now() });
  const actions = useIncidentGroupActions(refreshActivity);
  const openResolve = (group: IncidentGroup, insightIds?: readonly string[]) => {
    setResolveTarget({ id: group.id, title: group.title, insightGroupId: group.insightGroupId, insightIds });
  };

  if (useLoadingScope()) {
    return (
      <DetailsFrame
        header={<IncidentGroupTitleBlock actions={[]} loading />}
        body={
          <>
            <IncidentGroupDetailsPanel groupId={groupId} onAssignmentChanged={refreshActivity} />
            <IncidentGroupTabs groupId={groupId} onResolve={openResolve} />
          </>
        }
      />
    );
  }

  return (
    <DetailsFrame
      header={
        <IncidentGroupHeader
          groupId={groupId}
          actions={actions}
          onResolve={group => openResolve(group)}
          onReportDownloaded={refreshActivity}
          onCustomerEmailQueued={refreshActivity}
        />
      }
      body={
        <>
          <IncidentMingoSummary incidentId={groupId} grouped />
          <IncidentGroupStateLine groupId={groupId} />
          <IncidentGroupDetailsPanel groupId={groupId} onAssignmentChanged={refreshActivity} />
          <IncidentGroupAssignedTickets groupId={groupId} />
          <IncidentGroupTabs groupId={groupId} activityRefresh={activityRefresh} onResolve={openResolve} />
          <ResolveIncidentGroupDialog
            key={
              resolveTarget
                ? `resolve:${resolveTarget.id}:${resolveTarget.insightIds?.join(',') ?? ''}`
                : 'resolve-closed'
            }
            target={resolveTarget}
            onClose={() => setResolveTarget(null)}
            onResolve={(target, insightIds) => actions.resolve(target, insightIds, () => setResolveTarget(null))}
            isPending={actions.isResolving}
          />
          <SnoozeIncidentModal
            key={actions.snoozeTarget ? `snooze:${actions.snoozeTarget.id}` : 'snooze-closed'}
            open={actions.snoozeTarget !== null}
            onOpenChange={open => !open && actions.cancelSnooze()}
            onConfirm={actions.confirmSnooze}
            isPending={actions.isSnoozing}
          />
        </>
      }
    />
  );
}
