'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { renderDeviceTypeIcon } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { CustomerInfoCell, TitleLines } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { InsightStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { pluralize } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { IncidentAttackTechniqueRow } from '../components/incident-attack-technique-row';
import { IncidentCheckLinkCell } from '../components/incident-check-link-cell';
import { SummaryCell } from '../components/incident-summary-cell';
import { SummaryRow } from '../components/incident-summary-row';
import { IncidentSeverityTag, IncidentStatusTag } from '../components/incident-tags';
import { useIncidentSource } from '../hooks/use-incidents-gate';
import { formatInterval } from '../utils/format-interval';
import { INCIDENT_TYPE_LABELS, labelOf } from '../utils/incident-labels';
import { IncidentGroupAssignee } from './incident-group-assignee';
import { sourceText } from './incident-group-row-labels';
import type { IncidentGroup } from './insight-group-fields';
import { useIncidentGroup } from './use-incident-group';
import { type IncidentLead, useIncidentLead } from './use-incident-lead';

/** How many lines the check's description typically runs to at the card's width, as on the finding's own card. */
const DESCRIPTION_SKELETON_LINES = 2;
const DEVICE_ICON_CLASS = 'size-6';

interface IncidentGroupDetailsPanelProps {
  groupId: string;
  onAssignmentChanged: () => void;
}

export function IncidentGroupDetailsPanel(props: IncidentGroupDetailsPanelProps) {
  return (
    <LoadingSuspense label="Loading incident details">
      <IncidentGroupDetailsPanelReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentGroupDetailsPanelReader(props: IncidentGroupDetailsPanelProps) {
  if (useLoadingScope()) return <DetailsPanelView />;
  return <IncidentGroupDetailsPanelLive {...props} />;
}

function IncidentGroupDetailsPanelLive({ groupId, onAssignmentChanged }: IncidentGroupDetailsPanelProps) {
  const group = useIncidentGroup(groupId);
  const lead = useIncidentLead(group.insightGroupId);
  return <DetailsPanelView group={group} lead={lead} onAssignmentChanged={onAssignmentChanged} />;
}

interface DetailsPanelViewProps {
  /** Absent while the incident is read: the panel draws itself, every value a bar. */
  group?: IncidentGroup;
  /** Null for an incident whose devices are all gone. */
  lead?: IncidentLead | null;
  onAssignmentChanged?: () => void;
}

/** One device names it (a link to its page while it resolves); more are counted, and listed in the Affected tab. */
function AffectedValue({ group, lead }: { group: IncidentGroup; lead?: IncidentLead | null }) {
  const device = lead?.member;
  if (group.deviceCount !== 1 || !device) return <>{pluralize(group.deviceCount, 'device')}</>;
  if (!device.hasDevice) return <>{device.deviceName}</>;
  return (
    <Link
      href={routes.devices.details(device.machineId)}
      className="text-ods-accent underline hover:text-ods-accent-hover"
    >
      {device.deviceName}
    </Link>
  );
}

function StatusValue({ group }: { group?: IncidentGroup }) {
  const until = group?.status === InsightStatus.SNOOZED ? group.snoozedUntil : null;
  return (
    <span className="flex flex-wrap items-center gap-[var(--spacing-system-xs)]">
      <IncidentStatusTag status={group?.status} />
      {until && <span className="text-ods-text-secondary text-h6">until {formatDateTime(until)}</span>}
    </span>
  );
}

/**
 * The incident's details: its title over what the check looks for, then three strips. What it is about (Affected,
 * Customer, Detected, Assigned), how bad and where it stands (Severity, Category, Status, Last detected; with
 * `incident-source` also what opened it, beside the Category), and the check that raised it (Threshold, Applies to,
 * Check, Interval), read from the device that opened it.
 */
function DetailsPanelView({ group, lead, onAssignmentChanged }: DetailsPanelViewProps) {
  const loading = useLoadingScope() || !group;
  const member = lead?.member;
  const single = group?.deviceCount === 1 && member;
  const withSource = useIncidentSource();
  return (
    <div className="overflow-hidden rounded-[6px] border border-ods-border bg-ods-card">
      <TitleLines
        title={group?.title ?? ''}
        subline={lead?.description}
        wrapSubline
        sublineLines={DESCRIPTION_SKELETON_LINES}
        titleSkeletonWidth="w-64"
        sublineSkeletonWidth="w-full max-w-[720px]"
        loading={loading}
        className="gap-[var(--spacing-system-xxs)] border-b border-ods-border p-[var(--spacing-system-m)]"
      />
      <SummaryRow>
        <SummaryCell>
          <InfoCell
            loading={loading}
            icon={
              single
                ? renderDeviceTypeIcon(member.deviceType ?? undefined, `${DEVICE_ICON_CLASS} text-ods-text-secondary`)
                : undefined
            }
            value={group && <AffectedValue group={group} lead={lead} />}
            label="Affected"
          />
        </SummaryCell>
        <SummaryCell>
          <CustomerInfoCell
            label="Customer"
            customer={
              group
                ? {
                    id: group.organizationId,
                    name: group.organizationName || group.organizationId,
                    logoUrl: group.organizationImageUrl,
                  }
                : null
            }
          />
        </SummaryCell>
        <SummaryCell>
          <InfoCell loading={loading} value={group ? formatDateTime(group.detectedAt) : ''} label="Detected" />
        </SummaryCell>
        <SummaryCell>
          <IncidentGroupAssignee incident={group} onAssignmentChanged={onAssignmentChanged} />
        </SummaryCell>
      </SummaryRow>
      <SummaryRow>
        <SummaryCell>
          <InfoCell loading={loading} value={<IncidentSeverityTag severity={group?.severity} />} label="Severity" />
        </SummaryCell>
        <SummaryCell>
          <InfoCell loading={loading} value={group ? labelOf(INCIDENT_TYPE_LABELS, group.type) : ''} label="Category" />
        </SummaryCell>
        {withSource && (
          <SummaryCell>
            <InfoCell loading={loading} value={group ? sourceText(group) : ''} label="Source" />
          </SummaryCell>
        )}
        <SummaryCell>
          <InfoCell loading={loading} value={<StatusValue group={group} />} label="Status" />
        </SummaryCell>
        <SummaryCell>
          <InfoCell
            loading={loading}
            value={group ? (group.lastDetectedAt ? formatDateTime(group.lastDetectedAt) : EMPTY_VALUE) : ''}
            label="Last detected"
          />
        </SummaryCell>
      </SummaryRow>
      <SummaryRow>
        <SummaryCell>
          <InfoCell loading={loading} value={group ? (member?.threshold ?? EMPTY_VALUE) : ''} label="Threshold" />
        </SummaryCell>
        <SummaryCell>
          <InfoCell loading={loading} value={group ? (member?.appliesTo ?? EMPTY_VALUE) : ''} label="Applies to" />
        </SummaryCell>
        <SummaryCell>
          <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xs)]">
            {loading || group?.check ? (
              <IncidentCheckLinkCell check={group?.check ?? undefined} />
            ) : (
              <InfoCell value={EMPTY_VALUE} label="Check" />
            )}
            {member && <IncidentAttackTechniqueRow incidentId={member.id} inline />}
          </div>
        </SummaryCell>
        <SummaryCell>
          <InfoCell
            loading={loading}
            value={group ? (lead?.interval ? formatInterval(lead.interval) : EMPTY_VALUE) : ''}
            label="Interval"
          />
        </SummaryCell>
      </SummaryRow>
    </div>
  );
}
