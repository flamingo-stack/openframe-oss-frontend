'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ErrorBoundary } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useReducer, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { deviceOsUpdatesQuery as DeviceOsUpdatesQueryType } from '@/__generated__/deviceOsUpdatesQuery.graphql';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { OsPlatform } from '@/generated/schema-enums';
import { type DeviceOsUpdatesTarget, DeviceOsUpdatesSections } from './device-os-updates-sections';
import { deviceOsUnderWay, NO_REFRESH, useDeviceOsUpdatesRefresh } from './use-device-os-updates-refresh';

const deviceOsUpdatesQuery = graphql`
  query deviceOsUpdatesQuery($machineId: String!) {
    deviceOsState(machineId: $machineId) {
      platform
      rebootPending
    }
    deviceOsUpdates(machineId: $machineId) {
      status
    }
    ...deviceOsUpdatesSections_query @arguments(machineId: $machineId)
  }
`;

const NOOP = () => {};

/**
 * The OS update sections of a Windows device's OS tab (designs D1, D1b, D1c), with their own boundary: a failed read
 * offers a retry here and leaves the OS cards above it alone. A device that sent no Windows OS report draws nothing.
 */
export function DeviceOsUpdates(props: DeviceOsUpdatesTarget) {
  const [retryKey, setRetryKey] = useState(0);
  if (useLoadingScope())
    return <DeviceOsUpdatesSections query={null} refresh={NO_REFRESH} onChanged={NOOP} {...props} />;
  return (
    <ErrorBoundary
      key={retryKey}
      fallback={
        <LoadError message="Couldn't load the device's OS updates." onRetry={() => setRetryKey(key => key + 1)} />
      }
    >
      <DeviceOsUpdatesBoundary {...props} />
    </ErrorBoundary>
  );
}

/** The sections' read, the whole output of its own component: in its scope the reader draws the sections loading. */
function DeviceOsUpdatesBoundary(props: DeviceOsUpdatesTarget) {
  return (
    <LoadingSuspense label="Loading the device's OS updates">
      <DeviceOsUpdatesReader {...props} />
    </LoadingSuspense>
  );
}

function DeviceOsUpdatesReader(props: DeviceOsUpdatesTarget) {
  if (useLoadingScope())
    return <DeviceOsUpdatesSections query={null} refresh={NO_REFRESH} onChanged={NOOP} {...props} />;
  return <DeviceOsUpdatesQuery {...props} />;
}

function DeviceOsUpdatesQuery(props: DeviceOsUpdatesTarget) {
  // A change on the device (Turn On, an install sent, a restart) reads the sections again, and keeps reading them while
  // the device carries it out.
  const [revision, refresh] = useReducer((value: number) => value + 1, 0);
  const [commandSentAt, setCommandSentAt] = useState<number | null>(null);
  const variables = { machineId: props.machineId };
  const data = useLazyLoadQuery<DeviceOsUpdatesQueryType>(deviceOsUpdatesQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: revision,
  });
  const underWay = deviceOsUnderWay({
    statuses: (data.deviceOsUpdates ?? []).map(update => update.status),
    rebootPending: data.deviceOsState?.rebootPending,
  });
  const refetch = useRefetchPage<DeviceOsUpdatesQueryType>(deviceOsUpdatesQuery, variables);
  useDeviceOsUpdatesRefresh(refetch, { underWay, commandSentAt });
  const changed = () => {
    refresh();
    setCommandSentAt(Date.now());
  };
  if (data.deviceOsState?.platform !== OsPlatform.WINDOWS) return null;
  return (
    <DeviceOsUpdatesSections
      query={data}
      refresh={{ revision, underWay, commandSentAt }}
      onChanged={changed}
      {...props}
    />
  );
}
