'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  LoadingWhen,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { INCIDENT_INSURANCE_PDF_FLAG } from '@/lib/feature-flags';
import { type IncidentDetailTab, TAB_IDS } from '@/lib/routes';
import { useIncident } from '../hooks/use-incident';
import { type ActivityRefreshRequest, IncidentActivity } from './incident-activity';

const [OVERVIEW_TAB, ACTIVITY_TAB] = TAB_IDS.incidentDetails;

/** A finding's page has two of the route's tabs; Affected and Timeline are a grouped incident's. */
const FINDING_TABS: readonly IncidentDetailTab[] = [OVERVIEW_TAB, ACTIVITY_TAB];

function isIncidentDetailTab(value: string | null): value is IncidentDetailTab {
  return FINDING_TABS.some(tab => tab === value);
}

interface IncidentDetailsRailProps {
  incidentId: string;
  tab: IncidentDetailTab;
  onTabChange: (tab: IncidentDetailTab) => void;
}

function IncidentDetailsRail(props: IncidentDetailsRailProps) {
  return (
    <LoadingSuspense className="contents" status={false}>
      <IncidentDetailsRailReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentDetailsRailReader(props: IncidentDetailsRailProps) {
  if (useLoadingScope()) return <IncidentDetailsTabList />;
  return <IncidentDetailsRailLive {...props} />;
}

function IncidentDetailsRailLive({ incidentId, tab, onTabChange }: IncidentDetailsRailProps) {
  const { insightGroupId } = useIncident(incidentId);
  // An incident outside a group has no What Was Done: a URL naming it (edited, or another incident's) falls back.
  const groupless = !insightGroupId;
  useEffect(() => {
    if (groupless && tab !== OVERVIEW_TAB) onTabChange(OVERVIEW_TAB);
  }, [groupless, onTabChange, tab]);
  if (groupless) return null;
  return <IncidentDetailsTabList />;
}

function IncidentDetailsTabList() {
  return (
    <TabsList aria-label="Incident details" variant="admin-rail">
      <TabsTrigger value={OVERVIEW_TAB} variant="admin-rail">
        Overview
      </TabsTrigger>
      <TabsTrigger value={ACTIVITY_TAB} variant="admin-rail">
        What Was Done
      </TabsTrigger>
    </TabsList>
  );
}

interface IncidentDetailsTabsProps {
  incidentId: string;
  refreshRequest?: ActivityRefreshRequest;
  children: ReactNode;
}

export function IncidentDetailsTabs({ incidentId, refreshRequest, children }: IncidentDetailsTabsProps) {
  // What Was Done reads saas-api's /activity, which ships with the insurance report under the same flag.
  const activityGate = useFeatureFlagGate(INCIDENT_INSURANCE_PDF_FLAG);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requested = searchParams.get('tab');
  // A link to What Was Done keeps its tab while the flag is unanswered: that tab draws its loading form meanwhile.
  const tab = activityGate !== 'off' && isIncidentDetailTab(requested) ? requested : OVERVIEW_TAB;

  // Rebased on the live query string: an overlay param (`mingoDialog`) may ride this page.
  const selectTab = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', value);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <Tabs
      key={incidentId}
      value={tab}
      onValueChange={selectTab}
      className="flex flex-col gap-[var(--spacing-system-l)]"
    >
      {activityGate !== 'off' && (
        <LoadingWhen loading={activityGate === 'loading'}>
          <IncidentDetailsRail incidentId={incidentId} tab={tab} onTabChange={selectTab} />
        </LoadingWhen>
      )}
      <TabsContent
        value={OVERVIEW_TAB}
        forceMount
        className="mt-0 flex flex-col gap-[var(--spacing-system-l)] data-[state=inactive]:hidden"
      >
        {children}
      </TabsContent>
      {activityGate !== 'off' && (
        <LoadingWhen loading={activityGate === 'loading'}>
          <TabsContent value={ACTIVITY_TAB} className="mt-0">
            <IncidentActivity incidentId={incidentId} refreshRequest={refreshRequest} />
          </TabsContent>
        </LoadingWhen>
      )}
    </Tabs>
  );
}
