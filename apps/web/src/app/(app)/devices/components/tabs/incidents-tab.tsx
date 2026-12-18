'use client';

import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { DeviceIncidentsTable } from '@/app/(app)/incidents/components/incidents-table';
import { DeviceIncidentGroupsTable } from '@/app/(app)/incidents/groups/device-incident-groups-table';
import { useIncidentGroupsGate } from '@/app/(app)/incidents/hooks/use-incidents-gate';
import { ContentErrorBoundary } from '@/app/components/shared';
import type { Device } from '../../types/device.types';
import { TabEmptyState } from './tab-empty-state';

interface IncidentsTabProps {
  device: Device | null;
}

const NO_INCIDENTS = (
  <TabEmptyState
    icon={<AlertTriangleIcon />}
    title="No incidents detected"
    description="Incidents detected on this device will appear here."
  />
);

/**
 * Device → Incidents: the Incidents page's list narrowed server-side to this
 * machine (`InsightFilter.machineIds`). With `incident-groups` on, each row is an
 * incident the device is part of, with the device's own state in it. Visibility
 * is decided in `useDeviceTabs`.
 */
export function IncidentsTab({ device }: IncidentsTabProps) {
  const groupsGate = useIncidentGroupsGate();
  // The device has not answered: the list draws its own loading state (and asks for nothing).
  const loading = useLoadingScope();
  // Incidents key on the agent's machine id; without one there is nothing to ask for.
  if (!loading && !device?.machineId) {
    return NO_INCIDENTS;
  }

  const Table = groupsGate === 'on' ? DeviceIncidentGroupsTable : DeviceIncidentsTable;
  return (
    <ContentErrorBoundary label="IncidentsTab" message="Couldn't load this device's incidents.">
      <LoadingWhen loading={groupsGate === 'loading'}>
        {/* Keyed by the machine: the table mounts afresh once the device answers, so its deferred filters start from
            the real id instead of asking once more with the empty one the loading state held. */}
        <Table key={device?.machineId ?? ''} machineId={device?.machineId ?? ''} emptyState={NO_INCIDENTS} />
      </LoadingWhen>
    </ContentErrorBoundary>
  );
}
