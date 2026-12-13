'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { AgentMark, LoadingSuspense, UnifiedSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { TagIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionsMenuGroup,
  Button,
  type PageActionButton,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { memo, type ReactNode, useState } from 'react';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { InsightStatus } from '@/generated/schema-enums';
import { markListChanged } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { useTrackOpenView } from '../../mingo/context/use-track-open-view';
import { mingoActionFor, useFixWithMingo } from '../hooks/use-fix-with-mingo';
import { useIncident, useIncidentDetail } from '../hooks/use-incident';
import { useLatestIncidentDialog } from '../hooks/use-incident-dialogs';
import type { SummaryRefreshRequest } from '../hooks/use-incident-summary-refresh';
import { useIncidentTransitions } from '../hooks/use-incident-transitions';
import { mingoIncidentId } from '../utils/fix-with-mingo-draft';
import { INCIDENT_TRANSITION_ACTIONS } from '../utils/incident-labels';
import { type Incident, type IncidentTransitionTable, transitionsFrom } from '../utils/incident-transform';
import type { ActivityRefreshRequest } from './incident-activity';
import { IncidentAssignedTickets } from './incident-assigned-tickets';
import { IncidentAssignee } from './incident-assignee';
import { IncidentDetailsTabs } from './incident-details-tabs';
import { useInsuranceReportMenu } from './incident-insurance-report-dialog';
import { IncidentMingoSummary } from './incident-mingo-summary';
import { IncidentNotes } from './incident-notes';
import { IncidentProfileDetails } from './incident-profile-details';
import { IncidentQueryResults } from './incident-query-results';
import { IncidentSummaryCard } from './incident-summary-card';
import { SnoozeIncidentModal } from './snooze-incident-modal';
import { transitionMenuItems } from './transition-menu-items';

interface IncidentDetailsViewProps {
  incidentId: string;
}

interface IncidentHeaderProps extends IncidentDetailsViewProps {
  onStatusTransitioned: (groupId: string | null) => void;
  onReportDownloaded: (groupId: string) => void;
}

/**
 * The description travels to the new-ticket form in the URL. Detecting-query
 * descriptions are a paragraph, but nothing caps them, and a query string past
 * a few KB is refused by the gateway rather than degraded — so the prefill
 * carries the head of it and the form keeps the rest editable.
 */
const TICKET_PREFILL_DESCRIPTION_MAX = 1000;

/**
 * The header island, with its own boundary. The title is static, but the action set is the record's
 * own answer — which transitions are legal depends on its status — so this is
 * what waits for it.
 */
function IncidentHeader(props: IncidentHeaderProps) {
  return (
    <LoadingSuspense label="Loading incident">
      <IncidentHeaderReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentHeaderReader(props: IncidentHeaderProps) {
  // In a loading scope (its boundary's fallback, or an outer loading state) it draws itself with no data and runs no read.
  if (useLoadingScope()) return <IncidentHeaderView />;
  return <IncidentHeaderLive {...props} />;
}

function IncidentHeaderLive({ incidentId, onStatusTransitioned, onReportDownloaded }: IncidentHeaderProps) {
  const { incident, transitions } = useIncidentDetail(incidentId);
  return (
    <IncidentHeaderView
      incident={incident}
      transitions={transitions}
      onStatusTransitioned={onStatusTransitioned}
      onReportDownloaded={onReportDownloaded}
    />
  );
}

interface IncidentHeaderViewProps {
  /** Absent while the record loads: the header draws its own skeleton. */
  incident?: Incident;
  transitions?: IncidentTransitionTable;
  onStatusTransitioned?: (groupId: string | null) => void;
  onReportDownloaded?: (groupId: string) => void;
}

// Both muted, as every outline action's icon is. The mark's glyph names its own color (the theme's text) unless told
// to take `currentColor`, which is what drew it white beside the grey tag.
const MINGO_ICON = <AgentMark agent="mingo" className="size-5 text-ods-text-secondary" color="currentColor" />;
const CREATE_TICKET_ICON = <TagIcon className="text-ods-text-secondary" />;
// Sized by hand as the action itself is (its Button sets h-10): no non-deprecated Button size is that box.
const MINGO_ACTION_SKELETON = <UnifiedSkeleton className="h-10 w-40" />;

/** The loaded header actions, rendered inert while the record loads. */
const LOADING_ACTIONS: PageActionButton[] = [
  { label: 'Create Ticket', variant: 'outline', icon: CREATE_TICKET_ICON },
  // Its menu's chevron is part of its width: without it the row fits a narrow content area that the loaded row wraps in.
  { label: 'Resolve', variant: 'outline', submenu: [{ id: 'resolve', label: 'Resolve' }] },
];

/**
 * The header over a record. Without one (or in a loading scope) the same header draws itself: the static title and
 * back button real, the record's actions as placeholders.
 */
function IncidentHeaderView({
  incident,
  transitions,
  onStatusTransitioned,
  onReportDownloaded,
}: IncidentHeaderViewProps) {
  const loading = useLoadingScope() || !incident || !transitions || !onStatusTransitioned || !onReportDownloaded;
  if (loading) return <IncidentTitleBlock actions={LOADING_ACTIONS} loading />;
  return (
    <IncidentHeaderLoaded
      incident={incident}
      transitions={transitions}
      onStatusTransitioned={onStatusTransitioned}
      onReportDownloaded={onReportDownloaded}
    />
  );
}

/** The page's title block, loaded or loading: the static title, Back to the list, the actions given. */
function IncidentTitleBlock({
  actions,
  menuActions,
  loading = false,
}: {
  actions: PageActionButton[];
  menuActions?: ActionsMenuGroup[];
  loading?: boolean;
}) {
  const handleBack = useSafeBack(routes.incidents.list);
  return (
    <TitleBlock
      title="Incident Details"
      backButton={{ label: 'Back', onClick: handleBack }}
      actions={actions}
      menuActions={menuActions}
      loadingActions={loading}
      actionsVariant="icon-buttons"
    />
  );
}

function IncidentHeaderLoaded({
  incident,
  transitions,
  onStatusTransitioned,
  onReportDownloaded,
}: Required<IncidentHeaderViewProps>) {
  const report = useInsuranceReportMenu(incident.insightGroupId, onReportDownloaded);
  // Mingo's "open view": this incident rides on every message sent while the page is up.
  useTrackOpenView({ type: OPENFRAME_RECORD_KIND.INSIGHT, id: incident.insightId, label: incident.title });
  // A transition moves the incident between the lists' tabs and their counts: an incidents list mounted elsewhere
  // reads its page again (the lists page on the server, so there is no connection to edit).
  const { transition, snoozeTarget, cancelSnooze, confirmSnooze, isMutating, isSnoozing } = useIncidentTransitions(
    () => {
      markListChanged('insights');
      onStatusTransitioned(incident.insightGroupId);
    },
  );

  // The status button is named after the transition the technician most likely
  // wants — Resolve while the incident is open — and its menu lists every legal
  // one (design: "Resolve ▾"). A resolved incident offers Archive, an archived one Reopen.
  const targets = transitionsFrom(transitions, incident.status);
  const primary = targets.includes(InsightStatus.RESOLVED) ? InsightStatus.RESOLVED : targets[0];
  // A deleted assignee is not offered by the ticket picker — the ticket starts unassigned.
  const ticketAssignee = incident.assignee && !incident.assignee.deleted ? incident.assignee : undefined;

  const actions: PageActionButton[] = [
    {
      label: 'Create Ticket',
      variant: 'outline',
      icon: CREATE_TICKET_ICON,
      href: routes.tickets.new({
        title: incident.title,
        description: incident.description?.slice(0, TICKET_PREFILL_DESCRIPTION_MAX),
        organizationId: incident.organizationId,
        organizationName: incident.organizationName || undefined,
        deviceId: incident.machineId,
        deviceName: incident.deviceName,
        assigneeId: ticketAssignee?.id,
        assigneeName: ticketAssignee?.name,
        insightId: incident.insightId,
        insightTitle: incident.title,
      }),
    },
    ...(primary
      ? [
          {
            label: INCIDENT_TRANSITION_ACTIONS[primary].label,
            variant: 'outline' as const,
            disabled: isMutating,
            submenu: transitionMenuItems(incident, transitions, transition, isMutating),
          },
        ]
      : []),
  ];

  return (
    <>
      <IncidentTitleBlock actions={actions} menuActions={report.menuActions} />
      {report.dialog}
      <SnoozeIncidentModal
        key={snoozeTarget?.id ?? 'closed'}
        open={snoozeTarget !== null}
        onOpenChange={open => !open && cancelSnooze()}
        onConfirm={confirmSnooze}
        isPending={isSnoozing}
      />
    </>
  );
}

type IncidentSummaryProps = IncidentDetailsViewProps & { onAssignmentChanged: (groupId: string) => void };

function IncidentSummary(props: IncidentSummaryProps) {
  if (useLoadingScope()) return <IncidentSummaryCard assigneeSlot={<IncidentAssignee />} />;
  return <IncidentSummaryLive {...props} />;
}

function IncidentSummaryLive({ incidentId, onAssignmentChanged }: IncidentSummaryProps) {
  const incident = useIncident(incidentId);
  const assignee = <IncidentAssignee incident={incident} onAssignmentChanged={onAssignmentChanged} />;
  return <IncidentSummaryCard incident={incident} assigneeSlot={assignee} />;
}

function IncidentMingoSummaryAction(props: IncidentDetailsViewProps) {
  return (
    <LoadingSuspense as="span" className="contents" status={false}>
      <IncidentMingoSummaryActionReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentMingoSummaryActionReader(props: IncidentDetailsViewProps) {
  if (useLoadingScope()) return MINGO_ACTION_SKELETON;
  return <IncidentMingoSummaryActionLive {...props} />;
}

function IncidentMingoSummaryActionLive({ incidentId }: IncidentDetailsViewProps) {
  const mingoControls = useFixWithMingo();
  const incident = useIncident(incidentId);
  const { data: session, isPending, isError, isFetching, refetch } = useLatestIncidentDialog(mingoIncidentId(incident));
  if (isPending) return MINGO_ACTION_SKELETON;
  if (isError && session === undefined) {
    return (
      <Button variant="outline" size="small" loading={isFetching} onClick={() => void refetch()}>
        Retry Mingo session lookup
      </Button>
    );
  }
  const { label, ...action } = mingoActionFor(incident, session, mingoControls);
  return (
    <Button
      {...action}
      variant="outline"
      size="small"
      leftIcon={MINGO_ICON}
      className="h-10 whitespace-nowrap px-[var(--spacing-system-m)] normal-case text-h4"
    >
      {label}
    </Button>
  );
}

/** The evidence table, on the same record, with its own boundary. */
function IncidentEvidence(props: IncidentDetailsViewProps) {
  return (
    <LoadingSuspense label="Loading query results">
      <IncidentEvidenceReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentEvidenceReader(props: IncidentDetailsViewProps) {
  // In a loading scope it draws itself with no data and runs no read.
  if (useLoadingScope()) return <IncidentQueryResults />;
  return <IncidentEvidenceLive {...props} />;
}

function IncidentEvidenceLive({ incidentId }: IncidentDetailsViewProps) {
  const incident = useIncident(incidentId);
  return <IncidentQueryResults incident={incident} />;
}

/** `PageLayout`'s two boxes, composed by hand so each island can wait on its own. */
function IncidentDetailsFrame({ header, body }: { header: ReactNode; body: ReactNode }) {
  return (
    <div className="flex w-full flex-col px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]">
      {header}
      <div className="flex flex-1 flex-col gap-[var(--spacing-system-l)]">{body}</div>
    </div>
  );
}

/**
 * Incident details page. Composes the frozen `TitleBlock` by hand (not
 * `PageLayout`) so only the pieces that read the record suspend — the same
 * shape as the script details page.
 */
export const IncidentDetailsView = memo(function IncidentDetailsViewImpl({ incidentId }: IncidentDetailsViewProps) {
  const [summaryRefresh, requestSummaryRefresh] = useState<SummaryRefreshRequest>();
  const [activityRefresh, requestActivityRefresh] = useState<ActivityRefreshRequest>();
  const refreshActivity = (groupId: string) => requestActivityRefresh({ groupId, requestedAt: Date.now() });
  // In a loading scope (the feature flag still unanswered) nothing may read: every part draws itself without data.
  if (useLoadingScope()) {
    return (
      <IncidentDetailsFrame
        header={<IncidentHeaderView />}
        body={
          <>
            <IncidentSummaryCard assigneeSlot={<IncidentAssignee />} />
            <IncidentNotes incidentId={incidentId} />
            <IncidentQueryResults />
          </>
        }
      />
    );
  }
  return (
    <IncidentDetailsFrame
      header={
        <IncidentHeader
          incidentId={incidentId}
          onStatusTransitioned={groupId => {
            requestSummaryRefresh({ incidentId });
            if (groupId) refreshActivity(groupId);
          }}
          onReportDownloaded={refreshActivity}
        />
      }
      body={
        <IncidentDetailsTabs incidentId={incidentId} refreshRequest={activityRefresh}>
          <IncidentMingoSummary
            incidentId={incidentId}
            refreshRequest={summaryRefresh}
            action={<IncidentMingoSummaryAction incidentId={incidentId} />}
          />
          <LoadingSuspense label="Loading incident summary">
            <IncidentSummary incidentId={incidentId} onAssignmentChanged={refreshActivity} />
          </LoadingSuspense>
          <IncidentNotes incidentId={incidentId} />
          <IncidentAssignedTickets incidentId={incidentId} />
          <IncidentProfileDetails incidentId={incidentId} />
          <IncidentEvidence incidentId={incidentId} />
        </IncidentDetailsTabs>
      }
    />
  );
});
IncidentDetailsView.displayName = 'IncidentDetailsView';
