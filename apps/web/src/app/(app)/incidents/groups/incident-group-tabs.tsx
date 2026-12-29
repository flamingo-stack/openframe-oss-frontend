'use client';

import { LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  LoadingWhen,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePathname, useSearchParams } from 'next/navigation';
import { AuditLogList } from '@/app/(app)/logs-page/audit/components/audit-log-list';
import { incidentAuditPlace } from '@/app/(app)/logs-page/audit/lib/audit-place';
import { ContentErrorBoundary } from '@/app/components/shared/content-error-boundary';
import { noop } from '@/app/components/shared/no-next-page';
import { useAuditLogGate } from '@/app/hooks/use-audit-log-gate';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useAddressRouter } from '@/lib/address-router';
import { INCIDENT_INSURANCE_PDF_FLAG } from '@/lib/feature-flags';
import { pluralize } from '@/lib/pluralize';
import type { IncidentDetailTab } from '@/lib/routes';
import { type ActivityRefreshRequest, IncidentGroupActivity } from '../components/incident-activity';
import { IncidentGroupAffected } from './incident-group-affected';
import { isOpenGroupStatus } from './incident-group-transitions';
import type { IncidentGroup } from './insight-group-fields';
import type { IncidentGroupMember } from './insight-group-member-fields';
import { useIncidentGroup } from './use-incident-group';

type GroupTab = Extract<IncidentDetailTab, 'affected' | 'timeline' | 'what-was-done'>;
const AFFECTED: GroupTab = 'affected';
const TIMELINE: GroupTab = 'timeline';
const WHAT_WAS_DONE: GroupTab = 'what-was-done';

interface IncidentGroupTabsProps {
  groupId: string;
  activityRefresh?: ActivityRefreshRequest;
  /** A device row's Resolve: the caller's dialog, with that device chosen. */
  onResolve: (group: IncidentGroup, insightIds: readonly string[]) => void;
}

/**
 * Affected · N (the devices), Timeline (every event of the incident, the system's and people's, from the audit log)
 * and What Was Done (what people, Mingo and ticket rules did). Timeline needs the audit log, What Was Done the
 * report endpoints: a tab whose flag is off is not offered, and a URL naming it opens Affected.
 */
export function IncidentGroupTabs(props: IncidentGroupTabsProps) {
  return (
    <LoadingSuspense label="Loading incident">
      <IncidentGroupTabsReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentGroupTabsReader(props: IncidentGroupTabsProps) {
  if (useLoadingScope()) return <IncidentGroupTabsView />;
  return <IncidentGroupTabsQuery {...props} />;
}

function IncidentGroupTabsQuery(props: IncidentGroupTabsProps) {
  const group = useIncidentGroup(props.groupId);
  return (
    <IncidentGroupTabsView
      {...props}
      group={{
        insightGroupId: group.insightGroupId,
        deviceCount: group.deviceCount,
        open: isOpenGroupStatus(group.status),
      }}
      onResolveDevice={member => props.onResolve(group, [member.id])}
    />
  );
}

/** "Affected" with a bar for the count still to come, so the tabs after it stay where they are. */
function AffectedLabelPending() {
  return (
    <span className="flex items-center gap-[var(--spacing-system-xxs)]">
      Affected
      <TextLineSkeleton as="span" type="h4" className="w-20" />
    </span>
  );
}

interface TabsGroup {
  insightGroupId: string;
  deviceCount: number;
  open: boolean;
}

interface IncidentGroupTabsViewProps {
  /** Absent while the incident is read: the rail draws itself and Affected its loading table. */
  group?: TabsGroup;
  activityRefresh?: ActivityRefreshRequest;
  onResolveDevice?: (member: IncidentGroupMember) => void;
}

function IncidentGroupTabsView({ group, activityRefresh, onResolveDevice }: IncidentGroupTabsViewProps) {
  const timelineGate = useAuditLogGate();
  const activityGate = useFeatureFlagGate(INCIDENT_INSURANCE_PDF_FLAG);
  const router = useAddressRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const offered = (tab: GroupTab) =>
    tab === AFFECTED || (tab === TIMELINE ? timelineGate !== 'off' : activityGate !== 'off');
  const requested = searchParams.get('tab');
  const tab: GroupTab =
    (requested === TIMELINE || requested === WHAT_WAS_DONE) && offered(requested) ? requested : AFFECTED;

  // Rebased on the live query string: an overlay param (`mingoDialog`) may ride this page.
  const selectTab = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', value);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <Tabs value={tab} onValueChange={selectTab} className="flex flex-col gap-[var(--spacing-system-l)]">
      <TabsList aria-label="Incident details" variant="admin-rail">
        <TabsTrigger value={AFFECTED} variant="admin-rail" loadingLabel={<AffectedLabelPending />}>
          {group ? `Affected · ${pluralize(group.deviceCount, 'device')}` : 'Affected'}
        </TabsTrigger>
        {offered(TIMELINE) && (
          <TabsTrigger value={TIMELINE} variant="admin-rail" disabled={timelineGate === 'loading'}>
            Timeline
          </TabsTrigger>
        )}
        {offered(WHAT_WAS_DONE) && (
          <TabsTrigger value={WHAT_WAS_DONE} variant="admin-rail" disabled={activityGate === 'loading'}>
            What Was Done
          </TabsTrigger>
        )}
      </TabsList>
      <TabsContent value={AFFECTED} className="mt-0">
        {/* Without the incident the table draws its loading form: nothing is read with the empty id. The boundary
            comes and goes with the tab, so each visit reads the devices under a new retry key (`useRetryKey`). */}
        <ContentErrorBoundary message="Couldn't load the incident's devices.">
          <LoadingWhen loading={!group}>
            <IncidentGroupAffected
              insightGroupId={group?.insightGroupId ?? ''}
              open={group?.open ?? false}
              onResolveDevice={onResolveDevice ?? noop}
            />
          </LoadingWhen>
        </ContentErrorBoundary>
      </TabsContent>
      {group && timelineGate === 'on' && (
        <TabsContent value={TIMELINE} className="mt-0">
          <AuditLogList place={incidentAuditPlace(group.insightGroupId)} />
        </TabsContent>
      )}
      {group && activityGate === 'on' && (
        <TabsContent value={WHAT_WAS_DONE} className="mt-0">
          <IncidentGroupActivity groupId={group.insightGroupId} refreshRequest={activityRefresh} />
        </TabsContent>
      )}
    </Tabs>
  );
}
