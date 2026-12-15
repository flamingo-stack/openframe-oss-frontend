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
import { type ReactNode, useState } from 'react';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { INCIDENT_INSURANCE_PDF_FLAG } from '@/lib/feature-flags';
import { useIncident } from '../hooks/use-incident';
import { type ActivityRefreshRequest, IncidentActivity } from './incident-activity';

const OVERVIEW_TAB = 'overview';
const ACTIVITY_TAB = 'what-was-done';

function IncidentDetailsRail({ incidentId }: { incidentId: string }) {
  return (
    <LoadingSuspense className="contents" status={false}>
      <IncidentDetailsRailReader incidentId={incidentId} />
    </LoadingSuspense>
  );
}

function IncidentDetailsRailReader({ incidentId }: { incidentId: string }) {
  if (useLoadingScope()) return <IncidentDetailsTabList />;
  return <IncidentDetailsRailLive incidentId={incidentId} />;
}

function IncidentDetailsRailLive({ incidentId }: { incidentId: string }) {
  const { insightGroupId } = useIncident(incidentId);
  if (!insightGroupId) return null;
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
  const [selected, setSelected] = useState({ incidentId, tab: OVERVIEW_TAB });
  const tab = activityGate === 'on' && selected.incidentId === incidentId ? selected.tab : OVERVIEW_TAB;
  return (
    <Tabs
      key={incidentId}
      value={tab}
      onValueChange={value => setSelected({ incidentId, tab: value })}
      className="flex flex-col gap-[var(--spacing-system-l)]"
    >
      {activityGate !== 'off' && (
        <LoadingWhen loading={activityGate === 'loading'}>
          <IncidentDetailsRail incidentId={incidentId} />
        </LoadingWhen>
      )}
      <TabsContent
        value={OVERVIEW_TAB}
        forceMount
        className="mt-0 flex flex-col gap-[var(--spacing-system-l)] data-[state=inactive]:hidden"
      >
        {children}
      </TabsContent>
      {activityGate === 'on' && (
        <TabsContent value={ACTIVITY_TAB} className="mt-0">
          <IncidentActivity incidentId={incidentId} refreshRequest={refreshRequest} />
        </TabsContent>
      )}
    </Tabs>
  );
}
