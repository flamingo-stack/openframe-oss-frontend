import type { deviceSelectorFields_machine$key } from '@/__generated__/deviceSelectorFields_machine.graphql';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { machineSelectorToDevice } from '@/app/(app)/devices/utils/device-transform';

/** How many devices each half of a server-driven picker loads per page. */
export const DEVICE_PICKER_PAGE_SIZE = 20;

export type PickerEdges<Ref> = ReadonlyArray<{ readonly node?: Ref | null } | null | undefined> | null;

/** Connection edges → table rows, skipping any dangling (store-evicted) edge. */
export function toPickerRows<Ref, Row>(edges: PickerEdges<Ref> | undefined, toRow: (node: Ref) => Row): Row[] {
  return (edges ?? []).flatMap(edge => (edge?.node ? [toRow(edge.node)] : []));
}

/** Connection edges → device rows. */
export function toDevices(edges: PickerEdges<deviceSelectorFields_machine$key> | undefined): Device[] {
  return toPickerRows(edges, machineSelectorToDevice);
}
