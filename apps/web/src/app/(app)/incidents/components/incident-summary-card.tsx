'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { renderDeviceTypeIcon } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentSummaryCardSourceQuery as SourceQueryType } from '@/__generated__/incidentSummaryCardSourceQuery.graphql';
import { ContentErrorBoundary, CustomerInfoCell, TitleLines } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { InsightStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { INCIDENT_SOURCE_FLAG } from '@/lib/feature-flags';
import { formatDateTime } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import { useIncident } from '../hooks/use-incident';
import { formatInterval } from '../utils/format-interval';
import { INCIDENT_SOURCE_LABELS, INCIDENT_TYPE_LABELS, labelOf } from '../utils/incident-labels';
import type { Incident } from '../utils/incident-transform';
import { IncidentAssignee } from './incident-assignee';
import { IncidentAttackTechniqueRow } from './incident-attack-technique-row';
import { IncidentCheckRow } from './incident-check-row';
import { IncidentProfileRow } from './incident-profile-row';
import { SummaryCell } from './incident-summary-cell';
import { SummaryRow } from './incident-summary-row';
import { IncidentSeverityTag, IncidentStatusTag } from './incident-tags';

/** How many lines the detecting query's description typically runs to (a sentence or two at the card's width). */
const DESCRIPTION_SKELETON_LINES = 2;

/** The device-type icon's box, shared by the icon and its loading placeholder. */
const DEVICE_ICON_CLASS = 'size-6';

/**
 * What opened the incident. Its own read, only while `incident-source` is on: a backend before the field refuses the
 * whole document, so it is not in the record's.
 */
const incidentSummaryCardSourceQuery = graphql`
  query incidentSummaryCardSourceQuery($id: ID!) {
    insight(id: $id) {
      source
    }
  }
`;

interface IncidentSummaryCardProps {
  incidentId: string;
  onAssignmentChanged: (groupId: string) => void;
}

export function IncidentSummaryCard(props: IncidentSummaryCardProps) {
  return (
    <LoadingSuspense label="Loading incident summary">
      <IncidentSummaryReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentSummaryReader(props: IncidentSummaryCardProps) {
  if (useLoadingScope()) return <IncidentSummaryView />;
  return <IncidentSummaryLive {...props} />;
}

function IncidentSummaryLive({ incidentId, onAssignmentChanged }: IncidentSummaryCardProps) {
  const incident = useIncident(incidentId);
  return <IncidentSummaryView incident={incident} onAssignmentChanged={onAssignmentChanged} />;
}

interface IncidentSummaryViewProps {
  /** Absent while the record loads: the card draws itself, every value a bar. */
  incident?: Incident;
  onAssignmentChanged?: (groupId: string) => void;
}

/**
 * The summary card of the incident page: the finding's title and what the
 * detecting query looks for, then two strips — device / customer / detected /
 * assignee, and severity / category / interval (or source) / status (+ until, while snoozed).
 *
 * In a loading scope (or without the incident) it draws itself: the same cells
 * and labels, the values bars (`InfoCell`), the tags tag-shaped bars, the
 * device icon and customer logo their own placeholders. Every cell is drawn in
 * both forms but "Until": only a snoozed incident has it, an optional part, so
 * the two strips keep their four columns.
 */
function IncidentSummaryView({ incident, onAssignmentChanged }: IncidentSummaryViewProps) {
  const loading = useLoadingScope() || !incident;
  const snoozedUntil = incident?.status === InsightStatus.SNOOZED ? incident.snoozedUntil : null;

  return (
    <div className="overflow-hidden rounded-[6px] border border-ods-border bg-ods-card">
      {/* The description is always drawn: what the detecting query looks for, which nearly every finding states; one
          without it shows the empty mark. It wraps, so while loading it draws its typical line count. */}
      <TitleLines
        title={incident?.title ?? ''}
        subline={incident?.description}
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
            icon={renderDeviceTypeIcon(
              incident?.deviceType ?? undefined,
              `${DEVICE_ICON_CLASS} text-ods-text-secondary`,
            )}
            iconSkeleton={{ className: DEVICE_ICON_CLASS }}
            value={
              // Only a device that resolved gets a link — a QA seed or a retired
              // machine has no page to land on.
              incident?.hasDevice ? (
                <Link
                  href={routes.devices.details(incident.machineId)}
                  className="text-ods-accent underline hover:text-ods-accent-hover"
                >
                  {incident.deviceName}
                </Link>
              ) : (
                incident?.deviceName
              )
            }
            label="Device"
          />
        </SummaryCell>
        <SummaryCell>
          <CustomerInfoCell
            label="Customer"
            customer={
              incident
                ? {
                    id: incident.organizationId,
                    name: incident.organizationName || incident.organizationId,
                    logoUrl: incident.organizationImageUrl,
                  }
                : null
            }
          />
        </SummaryCell>
        <SummaryCell>
          <InfoCell loading={loading} value={incident ? formatDateTime(incident.detectedAt) : ''} label="Detected" />
        </SummaryCell>
        <SummaryCell>
          <IncidentAssignee incident={incident} onAssignmentChanged={onAssignmentChanged} />
        </SummaryCell>
      </SummaryRow>

      <SummaryRow>
        <SummaryCell>
          <InfoCell loading={loading} value={<IncidentSeverityTag severity={incident?.severity} />} label="Severity" />
        </SummaryCell>
        <SummaryCell>
          <InfoCell
            loading={loading}
            value={incident ? labelOf(INCIDENT_TYPE_LABELS, incident.type) : ''}
            label="Category"
          />
        </SummaryCell>
        <SummaryCell>
          <IntervalCell incident={loading ? undefined : incident} />
        </SummaryCell>
        <SummaryCell>
          <InfoCell loading={loading} value={<IncidentStatusTag status={incident?.status} />} label="Status" />
        </SummaryCell>
        {snoozedUntil && (
          <SummaryCell optional>
            <InfoCell value={formatDateTime(snoozedUntil)} label="Until" />
          </SummaryCell>
        )}
      </SummaryRow>

      {incident && <IncidentAttackTechniqueRow incidentId={incident.id} />}
      {/* What the finding was measured against and the check that made it: an optional strip, absent from an
          incident no built-in check opened and from one recorded before thresholds were kept. */}
      {incident && <IncidentCheckRow incidentId={incident.id} />}
      {incident && <IncidentProfileRow incidentId={incident.id} />}
    </div>
  );
}

/**
 * How often the detecting query runs. Nothing polls for an incident no query detected (a Windows MDM profile the device
 * refused): with `incident-source` on, the cell says what opened it instead of an empty interval. Which of the two it
 * is comes with the record and, with no interval, with the flag: until then its label is a bar too, unless the flag is
 * off.
 */
function IntervalCell({ incident }: { incident?: Incident }) {
  const sourceGate = useFeatureFlagGate(INCIDENT_SOURCE_FLAG);
  if (incident?.interval === null && sourceGate === 'on') return <IncidentSourceCell incidentId={incident.id} />;
  const undecided = incident?.interval === null && sourceGate === 'loading';
  return (
    <InfoCell
      loading={!incident || undecided}
      value={!incident || incident.interval === null ? EMPTY_VALUE : formatInterval(incident.interval)}
      label="Interval"
      labelSkeletonWidth={sourceGate === 'off' ? undefined : 'w-16'}
    />
  );
}

function IncidentSourceCell({ incidentId }: { incidentId: string }) {
  return (
    <ContentErrorBoundary fallback={() => <InfoCell value={EMPTY_VALUE} label="Source" />}>
      <IncidentSourceIsland incidentId={incidentId} />
    </ContentErrorBoundary>
  );
}

function IncidentSourceIsland({ incidentId }: { incidentId: string }) {
  return (
    <LoadingSuspense label="Loading the source" className="contents">
      <IncidentSourceReader incidentId={incidentId} />
    </LoadingSuspense>
  );
}

function IncidentSourceReader({ incidentId }: { incidentId: string }) {
  if (useLoadingScope()) return <InfoCell value="" label="Source" />;
  return <IncidentSourceLive incidentId={incidentId} />;
}

function IncidentSourceLive({ incidentId }: { incidentId: string }) {
  const { insight } = useLazyLoadQuery<SourceQueryType>(
    incidentSummaryCardSourceQuery,
    { id: incidentId },
    { fetchPolicy: 'store-or-network' },
  );
  return <InfoCell value={labelOf(INCIDENT_SOURCE_LABELS, insight.source)} label="Source" />;
}
