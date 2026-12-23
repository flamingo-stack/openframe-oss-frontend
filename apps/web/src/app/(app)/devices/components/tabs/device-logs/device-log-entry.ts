import { graphql, readInlineData } from 'react-relay';
import type { deviceLogEntry_entry$data, deviceLogEntry_entry$key } from '@/__generated__/deviceLogEntry_entry.graphql';

const deviceLogEntryFragment = graphql`
  fragment deviceLogEntry_entry on DeviceLogEntry @inline {
    timestamp
    agentTimestamp
    level
    message
    machineId
    hostname
    count
  }
`;

/**
 * One line as the table and the Log Details drawer show it: a copy, so the drawer outlives the list that drew it.
 * `level` is upper-cased: the API's is a free string, in any case.
 */
export type DeviceLogEntry = Omit<deviceLogEntry_entry$data, ' $fragmentType'>;

export function toDeviceLogEntry(ref: deviceLogEntry_entry$key): DeviceLogEntry {
  const data = readInlineData(deviceLogEntryFragment, ref);
  return {
    timestamp: data.timestamp,
    agentTimestamp: data.agentTimestamp,
    level: data.level.trim().toUpperCase(),
    message: data.message,
    machineId: data.machineId,
    hostname: data.hostname,
    count: data.count,
  };
}
