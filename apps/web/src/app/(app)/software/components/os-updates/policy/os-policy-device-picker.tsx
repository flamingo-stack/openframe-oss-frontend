'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ErrorBoundary } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMemo, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { osPolicyDevicePickerQuery as OsPolicyDevicePickerQueryType } from '@/__generated__/osPolicyDevicePickerQuery.graphql';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { machineSelectorToDevice } from '@/app/(app)/devices/utils/device-transform';
import { DEVICE_PICKER_TABLE_KEY, DevicePicker } from '@/app/components/shared/device-selector/device-picker';
import { NO_ITEMS } from '@/app/components/shared/no-next-page';
import { pluralize } from '@/lib/pluralize';

/** One read of the devices the policy can name; the picker searches and filters them in the browser. */
export const POLICY_DEVICE_LIMIT = 500;

/**
 * The devices the policy can take (in no policy yet, and manageable) and, for a stored policy, the devices it names:
 * together, every device the form can show. A device of another policy is in neither list: the backend refuses to
 * name a device twice.
 */
const osPolicyDevicePickerQuery = graphql`
  query osPolicyDevicePickerQuery($policyId: ID!, $stored: Boolean!, $first: Int!) {
    osUpdatePolicyAssignableDevices(first: $first) {
      filteredCount
      edges {
        node {
          id
          machineId
          ...deviceSelectorFields_machine
        }
      }
    }
    osUpdatePolicy(id: $policyId) @include(if: $stored) {
      assignedDevices(first: $first) {
        edges {
          node {
            id
            machineId
            ...deviceSelectorFields_machine
          }
        }
      }
    }
  }
`;

/** The policy names devices by `machineId`; a loading row (`loadingPlaceholderRows`) holds its id only. */
const policyDeviceKey = (device: Device) => device.machineId || device.id;

interface OsPolicyDevicePickerProps {
  /** The stored policy's id; null for a new one. */
  policyId: string | null;
  selected: ReadonlySet<string>;
  onSelectionChange: (machineIds: Set<string>) => void;
  disabled?: boolean;
}

/** Device Selection on the policy form (design P2): Available Devices / Selected Devices, search, Add All Devices. */
export function OsPolicyDevicePicker(props: OsPolicyDevicePickerProps) {
  const [retryKey, setRetryKey] = useState(0);
  if (useLoadingScope()) return <LoadingPolicyDevicePicker />;
  return (
    <ErrorBoundary
      key={retryKey}
      fallback={<LoadError message="Couldn't load devices." onRetry={() => setRetryKey(key => key + 1)} />}
    >
      <PolicyDevicePickerBoundary {...props} />
    </ErrorBoundary>
  );
}

/** The picker's read, the whole output of its own component: in its scope the reader draws the picker loading. */
function PolicyDevicePickerBoundary(props: OsPolicyDevicePickerProps) {
  return (
    <LoadingSuspense label="Loading devices" className="contents">
      <PolicyDevicePickerReader {...props} />
    </LoadingSuspense>
  );
}

function LoadingPolicyDevicePicker() {
  return (
    <DevicePicker
      tableStorageKey={DEVICE_PICKER_TABLE_KEY.osUpdatePolicy}
      devices={NO_ITEMS}
      loading
      showSelectionModeRadio={false}
      getDeviceKey={policyDeviceKey}
    />
  );
}

function PolicyDevicePickerReader(props: OsPolicyDevicePickerProps) {
  if (useLoadingScope()) return <LoadingPolicyDevicePicker />;
  return <PolicyDevicePickerQuery {...props} />;
}

function PolicyDevicePickerQuery({ policyId, selected, onSelectionChange, disabled }: OsPolicyDevicePickerProps) {
  const data = useLazyLoadQuery<OsPolicyDevicePickerQueryType>(
    osPolicyDevicePickerQuery,
    { policyId: policyId ?? '', stored: policyId !== null, first: POLICY_DEVICE_LIMIT },
    { fetchPolicy: 'store-and-network' },
  );
  const devices = useMemo(() => {
    const assigned = data.osUpdatePolicy?.assignedDevices.edges ?? [];
    const byId = new Map<string, Device>();
    for (const edge of [...assigned, ...data.osUpdatePolicyAssignableDevices.edges]) {
      if (!byId.has(edge.node.machineId)) byId.set(edge.node.machineId, machineSelectorToDevice(edge.node));
    }
    return [...byId.values()];
  }, [data]);
  const more = data.osUpdatePolicyAssignableDevices.filteredCount - data.osUpdatePolicyAssignableDevices.edges.length;

  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      {more > 0 && (
        <p className="text-ods-text-secondary text-h6">
          {`Showing the first ${pluralize(POLICY_DEVICE_LIMIT, 'device')} OpenFrame can add of ${data.osUpdatePolicyAssignableDevices.filteredCount}.`}
        </p>
      )}
      <DevicePicker
        tableStorageKey={DEVICE_PICKER_TABLE_KEY.osUpdatePolicy}
        devices={devices}
        loading={false}
        disabled={disabled}
        showSelectionModeRadio={false}
        getDeviceKey={policyDeviceKey}
        selectedIds={selected as Set<string>}
        onSelectionChange={onSelectionChange}
      />
    </div>
  );
}
