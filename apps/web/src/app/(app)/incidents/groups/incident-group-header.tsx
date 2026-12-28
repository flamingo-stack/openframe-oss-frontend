'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { TagIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionsMenuGroup,
  type PageActionButton,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { PENDING_PAGE_MENU } from '@/app/components/shared/row-menu-pending';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { InsightStatus } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import { useTrackOpenView } from '../../mingo/context/use-track-open-view';
import { useCustomerEmailMenu } from '../hooks/use-customer-email-menu';
import { useInsuranceReportMenu } from '../hooks/use-insurance-report-menu';
import { groupTicketPrefill } from './group-ticket-prefill';
import { groupStatusMenuItems } from './incident-group-menu-items';
import { groupTransitionsFrom } from './incident-group-transitions';
import type { IncidentGroup } from './insight-group-fields';
import { useIncidentGroup } from './use-incident-group';
import type { useIncidentGroupActions } from './use-incident-group-actions';
import { useIncidentLead } from './use-incident-lead';

const CREATE_TICKET_ICON = <TagIcon className="text-ods-text-secondary" />;

/**
 * The loaded header actions, drawn inert while the incident is read. Its status is not known yet, so the form is an
 * open, new incident's: Resolve, and the "…" whose Acknowledge and Snooze it has whatever the flags say.
 */
const LOADING_ACTIONS: PageActionButton[] = [
  { label: 'Create Ticket', variant: 'outline', icon: CREATE_TICKET_ICON },
  { label: 'Resolve', variant: 'outline' },
];

interface IncidentGroupHeaderProps {
  groupId: string;
  actions: ReturnType<typeof useIncidentGroupActions>;
  onResolve: (group: IncidentGroup) => void;
  onReportDownloaded: () => void;
  /** An email to the customer was queued, or may have been. */
  onCustomerEmailQueued: () => void;
}

/** The header island, with its own boundary: which actions it offers is the incident's own answer. */
export function IncidentGroupHeader(props: IncidentGroupHeaderProps) {
  return (
    <LoadingSuspense label="Loading incident">
      <IncidentGroupHeaderReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentGroupHeaderReader(props: IncidentGroupHeaderProps) {
  if (useLoadingScope())
    return <IncidentGroupTitleBlock actions={LOADING_ACTIONS} menuActions={PENDING_PAGE_MENU} loading />;
  return <IncidentGroupHeaderLive {...props} />;
}

function IncidentGroupTitleBlock({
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

/**
 * Create Ticket, Resolve (every open device, or some: the caller's dialog), and in the ⋯ menu Acknowledge and Snooze
 * where the incident's status takes them, Email Customer, and the Cyber Insurance report.
 */
function IncidentGroupHeaderLive({
  groupId,
  actions,
  onResolve,
  onReportDownloaded,
  onCustomerEmailQueued,
}: IncidentGroupHeaderProps) {
  const group = useIncidentGroup(groupId);
  useTrackOpenView({ type: OPENFRAME_RECORD_KIND.INSIGHT, id: group.insightGroupId, label: group.title });
  const lead = useIncidentLead(group.insightGroupId);
  const customerEmail = useCustomerEmailMenu(group, onCustomerEmailQueued);
  const report = useInsuranceReportMenu(group.insightGroupId, onReportDownloaded);
  const transitions = groupTransitionsFrom(group.status);
  // RBAC: Create Ticket files a ticket (Manage on Tickets); a status move changes the incident (Manage on Incidents).
  const ticketsRequires = usePermissionRequirement('TICKETS_MANAGE');
  const incidentsRequires = usePermissionRequirement('INCIDENTS_MANAGE');

  const statusItems = groupStatusMenuItems(group, actions);
  const menuActions: ActionsMenuGroup[] = [
    ...(statusItems.length > 0 ? [{ requires: incidentsRequires, items: statusItems }] : []),
    ...(customerEmail.menuActions ?? []),
    ...(report.menuActions ?? []),
  ];

  const headerActions: PageActionButton[] = [
    {
      label: 'Create Ticket',
      variant: 'outline',
      icon: CREATE_TICKET_ICON,
      requires: ticketsRequires,
      href: routes.tickets.new(groupTicketPrefill(group, lead)),
    },
    ...(transitions.includes(InsightStatus.RESOLVED)
      ? [
          {
            label: 'Resolve',
            variant: 'outline' as const,
            disabled: actions.isMutating,
            requires: incidentsRequires,
            onClick: () => onResolve(group),
          },
        ]
      : []),
  ];

  return (
    <>
      <IncidentGroupTitleBlock actions={headerActions} menuActions={menuActions.length > 0 ? menuActions : undefined} />
      {customerEmail.dialog}
      {report.dialog}
    </>
  );
}
