import { graphql, readInlineData } from 'react-relay';
import type { deviceLogEntry_entry$key } from '@/__generated__/deviceLogEntry_entry.graphql';
import type { Instant } from '@/lib/graphql-scalars';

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

/** One line as the table and the Log Details drawer show it: a copy, so the drawer outlives the list that drew it. */
export interface DeviceLogEntry {
  timestamp: Instant;
  agentTimestamp: Instant | null | undefined;
  /** Upper-cased: the API's level is a free string, in any case. */
  level: string;
  message: string;
  /** The device the line came from; null on lines written before the agent reported one. */
  machineId: string | null | undefined;
  hostname: string | null | undefined;
  count: number | null | undefined;
}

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
