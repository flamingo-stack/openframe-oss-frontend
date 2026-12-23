import type { deviceSelectorFields_machine$key } from '@/__generated__/deviceSelectorFields_machine.graphql';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { machineSelectorToDevice } from '@/app/(app)/devices/utils/device-transform';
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

type PolicyDeviceEdges = ReadonlyArray<
  | {
      readonly node?:
        (deviceSelectorFields_machine$key & { readonly osUpdatePolicy: CurrentPolicy | null | undefined }) | null;
    }
  | null
  | undefined
> | null;

/** Connection edges → picker rows, skipping any dangling (store-evicted) edge. */
export function toPolicyDevices(edges: PolicyDeviceEdges | undefined): PolicyDevice[] {
  return (edges ?? []).flatMap(edge =>
    edge?.node ? [{ ...machineSelectorToDevice(edge.node), currentPolicy: edge.node.osUpdatePolicy ?? null }] : [],
  );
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
