'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ErrorBoundary } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useReducer, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { deviceOsUpdatesQuery as DeviceOsUpdatesQueryType } from '@/__generated__/deviceOsUpdatesQuery.graphql';
import { OsPlatform } from '@/generated/schema-enums';
import { type DeviceOsUpdatesTarget, DeviceOsUpdatesSections } from './device-os-updates-sections';

const deviceOsUpdatesQuery = graphql`
  query deviceOsUpdatesQuery($machineId: String!) {
    deviceOsState(machineId: $machineId) {
      platform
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
  if (useLoadingScope()) return <DeviceOsUpdatesSections query={null} onChanged={NOOP} {...props} />;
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
  if (useLoadingScope()) return <DeviceOsUpdatesSections query={null} onChanged={NOOP} {...props} />;
  return <DeviceOsUpdatesQuery {...props} />;
}

function DeviceOsUpdatesQuery(props: DeviceOsUpdatesTarget) {
  // A change on the device (Turn On, an install sent) reads the sections again.
  const [revision, refresh] = useReducer((value: number) => value + 1, 0);
  const data = useLazyLoadQuery<DeviceOsUpdatesQueryType>(
    deviceOsUpdatesQuery,
    { machineId: props.machineId },
    { fetchPolicy: 'store-and-network', fetchKey: revision },
  );
  if (data.deviceOsState?.platform !== OsPlatform.WINDOWS) return null;
  return <DeviceOsUpdatesSections query={data} onChanged={refresh} {...props} />;
}
