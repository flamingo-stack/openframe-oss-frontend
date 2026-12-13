'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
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
  return (
    <Tabs key={incidentId} defaultValue={OVERVIEW_TAB} className="flex flex-col gap-[var(--spacing-system-l)]">
      <IncidentDetailsRail incidentId={incidentId} />
      <TabsContent
        value={OVERVIEW_TAB}
        forceMount
        className="mt-0 flex flex-col gap-[var(--spacing-system-l)] data-[state=inactive]:hidden"
      >
        {children}
      </TabsContent>
      <TabsContent value={ACTIVITY_TAB} className="mt-0">
        <IncidentActivity incidentId={incidentId} refreshRequest={refreshRequest} />
      </TabsContent>
    </Tabs>
  );
}
