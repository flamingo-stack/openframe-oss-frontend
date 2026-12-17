'use client';

import { createContext, useContext } from 'react';
import { graphql } from 'react-relay';
import type { useRowMdmQuery as UseRowMdmQueryType } from '@/__generated__/useRowMdmQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { toGlobalId } from '@/lib/relay-id';
import type { Device } from '../../types/device.types';
import { isWindowsDevice } from '../../utils/device-action-utils';
import { readDeviceMdmMenu } from '../utils/device-mdm-menu-fields';
import type { MdmMenuSource } from '../utils/mdm-presentation';
import { useWindowsMdmGate } from './use-windows-mdm-gate';

// Its own operation, never fields of the list's query: a backend without `Machine.mdm` would refuse the whole list.
const useRowMdmQuery = graphql`
  query useRowMdmQuery($ids: [ID!]!, $list: Boolean!) {
    nodes(ids: $ids) @include(if: $list) {
      ... on Machine {
        machineId
        ...deviceMdmMenuFields_machine
      }
    }
  }
`;

type RowMdmSources = ReadonlyMap<string, MdmMenuSource>;

const NO_SOURCES: RowMdmSources = new Map();

/** A device table's rows' MDM state by machine id, which their row menus read (`useRowMdmSource`). */
export const RowMdmContext = createContext<RowMdmSources>(NO_SOURCES);

/** The MDM state of a row of the device table around it, or null (no table, Windows MDM off, not read yet). */
export function useRowMdmSource(device: Pick<Device, 'machineId'>): MdmMenuSource | null {
  return useContext(RowMdmContext).get(device.machineId) ?? null;
}

interface DevicePage {
  devices: Device[];
  refetch: () => Promise<void>;
}

/**
 * The MDM state of a page of the device table, for the Windows devices on it, while Windows MDM is on
 * (`windows-mdm`) and `active`: one read per page. The page comes back with each row's `mdmStatus`, which draws the
 * lib's lock or eraser after the name, and with a `refetch` (the auto-refresh tick) that reads it again too. A Lock or
 * Wipe sent from a row answers with the device's MDM fields, so the row's mark and menu follow from the store.
 */
export function useRowMdm<TPage extends DevicePage>(
  page: TPage,
  active: boolean,
): { page: TPage; sources: RowMdmSources } {
  const enabled = useWindowsMdmGate() === 'on' && active;
  const ids = enabled
    ? page.devices
        .filter(device => device.machineId && isWindowsDevice(device))
        .map(d => toGlobalId('Machine', d.machineId))
    : [];
  const variables = { ids, list: true };
  const { data } = useNonSuspendingQuery<UseRowMdmQueryType>(useRowMdmQuery, variables, ids.length > 0);
  const refetchMdm = useRefetchPage<UseRowMdmQueryType>(useRowMdmQuery, variables);
  if (ids.length === 0) return { page, sources: NO_SOURCES };

  const sources = new Map<string, MdmMenuSource>();
  for (const node of data.nodes ?? []) {
    const source = node?.machineId ? readDeviceMdmMenu(node) : null;
    if (node?.machineId && source) sources.set(node.machineId, source);
  }
  return {
    page: {
      ...page,
      devices: page.devices.map(device => {
        const mdmStatus = sources.get(device.machineId)?.status;
        return mdmStatus ? { ...device, mdmStatus } : device;
      }),
      refetch: () => Promise.all([page.refetch(), refetchMdm()]).then(() => undefined),
    },
    sources,
  };
}
