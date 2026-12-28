import { graphql, readInlineData } from 'react-relay';
import type { deviceSelectorFields_machine$key } from '@/__generated__/deviceSelectorFields_machine.graphql';
import type { policyDevice_machine$key } from '@/__generated__/policyDevice_machine.graphql';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { machineSelectorToDevice } from '@/app/(app)/devices/utils/device-transform';
import { type PickerEdges, toPickerRows } from '@/app/components/shared/device-selector/picker-narrowing';
import { pluralize } from '@/lib/pluralize';

/** The policy that names a device now. */
export interface CurrentPolicy {
  readonly id: string;
  readonly name: string;
}

/** A device of the policy's picker: the row every picker draws, and the policy that names it now. */
export type PolicyDevice = Device & {
  /** Null = no policy names it; absent on a loading row. */
  currentPolicy?: CurrentPolicy | null;
};

const policyDeviceFragment = graphql`
  fragment policyDevice_machine on Machine @inline {
    osUpdatePolicy {
      id
      name
    }
  }
`;

type PolicyDeviceRef = deviceSelectorFields_machine$key & policyDevice_machine$key;

function toPolicyDevice(ref: PolicyDeviceRef): PolicyDevice {
  const { osUpdatePolicy } = readInlineData<policyDevice_machine$key>(policyDeviceFragment, ref);
  return { ...machineSelectorToDevice(ref), currentPolicy: osUpdatePolicy ?? null };
}

/** Connection edges → rows of the policy's picker. */
export function toPolicyDevices(edges: PickerEdges<PolicyDeviceRef> | undefined): PolicyDevice[] {
  return toPickerRows(edges, toPolicyDevice);
}

/** Of the devices picked in the form, those another policy names: Save takes them from it. */
export function devicesToMove(added: readonly PolicyDevice[]): PolicyDevice[] {
  return added.filter(device => device.currentPolicy != null);
}

/** "Workstations (2 devices), Servers (1 device)": the policies the devices leave, the most devices first. */
export function policiesLeft(devices: readonly PolicyDevice[]): string {
  const counts = new Map<string, { name: string; count: number }>();
  for (const { currentPolicy } of devices) {
    if (!currentPolicy) continue;
    const count = (counts.get(currentPolicy.id)?.count ?? 0) + 1;
    counts.set(currentPolicy.id, { name: currentPolicy.name, count });
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .map(({ name, count }) => `${name} (${pluralize(count, 'device')})`)
    .join(', ');
}
