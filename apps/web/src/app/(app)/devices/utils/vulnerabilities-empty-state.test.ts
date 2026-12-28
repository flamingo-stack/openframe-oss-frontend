import { describe, expect, it } from 'vitest';
import type { Device, DeviceDataSources, ToolConnection } from '../types/device.types';
import { getVulnerabilitiesEmptyReason, isVulnerabilityScanPending } from './vulnerabilities-empty-state';

function fleetConn(vulnerabilitiesUpdatedAt: string | null | undefined): ToolConnection {
  return {
    id: 'tc-1',
    machineId: 'm-1',
    toolType: 'FLEET_MDM',
    agentToolId: '23',
    status: 'online',
    vulnerabilitiesUpdatedAt,
  };
}

function device(overrides: Partial<Device> & { fleet?: DeviceDataSources['fleet'] }): Device {
  const { fleet, ...rest } = overrides;
  return {
    id: 'd-1',
    machineId: 'm-1',
    hostname: 'host',
    displayName: 'host',
    status: 'ONLINE',
    ...(fleet && { sources: { fleet } }),
    ...rest,
  } as Device;
}

describe('getVulnerabilitiesEmptyReason', () => {
  it('reports the fleet fan-out outcome first', () => {
    expect(getVulnerabilitiesEmptyReason(device({ fleet: 'error' }))).toBe('error');
    expect(getVulnerabilitiesEmptyReason(device({ fleet: 'skipped-disconnected' }))).toBe('disconnected');
    expect(getVulnerabilitiesEmptyReason(device({ fleet: 'skipped-unsupported' }))).toBe('unsupported');
    expect(getVulnerabilitiesEmptyReason(device({ fleet: 'skipped-no-access' }))).toBe('no-access');
    expect(getVulnerabilitiesEmptyReason(device({ fleet: 'skipped-pending' }))).toBe('collecting');
  });

  it('is collecting until the host completes a software inventory scan', () => {
    expect(getVulnerabilitiesEmptyReason(device({ fleet: 'ok' }))).toBe('collecting');
    expect(getVulnerabilitiesEmptyReason(device({ fleet: 'ok', software_updated_at: '0001-01-01T00:00:00Z' }))).toBe(
      'collecting',
    );
  });

  it('is scan-pending while matching never completed or ran before the current inventory', () => {
    // The exact live case from the BE spec: inventory newer than the last completed run.
    const spec = device({
      fleet: 'ok',
      software_updated_at: '2026-09-01T15:06:01Z',
      toolConnections: [fleetConn('2026-09-01T14:31:24Z')],
    });
    expect(getVulnerabilitiesEmptyReason(spec)).toBe('scan-pending');

    const neverMatched = device({
      fleet: 'ok',
      software_updated_at: '2026-09-01T15:06:01Z',
      toolConnections: [fleetConn(null)],
    });
    expect(getVulnerabilitiesEmptyReason(neverMatched)).toBe('scan-pending');
  });

  it('is clean only when the last completed run covered the current inventory', () => {
    const covered = device({
      fleet: 'ok',
      software_updated_at: '2026-09-01T15:06:01Z',
      toolConnections: [fleetConn('2026-09-01T16:00:00Z')],
    });
    expect(getVulnerabilitiesEmptyReason(covered)).toBe('clean');

    const equal = device({
      fleet: 'ok',
      software_updated_at: '2026-09-01T15:06:01Z',
      toolConnections: [fleetConn('2026-09-01T15:06:01Z')],
    });
    expect(getVulnerabilitiesEmptyReason(equal)).toBe('clean');
  });

  it('falls back to the timestamp comparison when sources is absent (stale cache shape)', () => {
    const noSources = device({
      software_updated_at: '2026-09-01T15:06:01Z',
      toolConnections: [fleetConn('2026-09-01T16:00:00Z')],
    });
    expect(getVulnerabilitiesEmptyReason(noSources)).toBe('clean');
  });
});

describe('isVulnerabilityScanPending', () => {
  it('is pending when the inventory is newer than the last matching run, or matching never ran', () => {
    const staleRun = device({
      fleet: 'ok',
      software_updated_at: '2026-09-01T15:06:01Z',
      toolConnections: [fleetConn('2026-09-01T14:31:24Z')],
    });
    expect(isVulnerabilityScanPending(staleRun)).toBe(true);

    const neverRan = device({
      fleet: 'ok',
      software_updated_at: '2026-09-01T15:06:01Z',
      toolConnections: [fleetConn(null)],
    });
    expect(isVulnerabilityScanPending(neverRan)).toBe(true);
  });

  it('is not pending once the run covers the inventory', () => {
    const covered = device({
      fleet: 'ok',
      software_updated_at: '2026-09-01T15:06:01Z',
      toolConnections: [fleetConn('2026-09-01T16:00:00Z')],
    });
    expect(isVulnerabilityScanPending(covered)).toBe(false);
  });

  it('is not pending in earlier pipeline stages (nothing to match against yet)', () => {
    expect(isVulnerabilityScanPending(device({ fleet: 'error' }))).toBe(false);
    expect(isVulnerabilityScanPending(device({ fleet: 'skipped-disconnected' }))).toBe(false);
    expect(isVulnerabilityScanPending(device({ fleet: 'skipped-pending' }))).toBe(false);
    expect(isVulnerabilityScanPending(device({ fleet: 'skipped-unsupported' }))).toBe(false);
    // A role that may not read Fleet: whatever the connection carries, there is no sync window to report.
    expect(
      isVulnerabilityScanPending(
        device({
          fleet: 'skipped-no-access',
          software_updated_at: '2026-12-01T10:00:00Z',
          toolConnections: [fleetConn(null)],
        }),
      ),
    ).toBe(false);
    // Inventory never scanned (missing or Fleet sentinel) → collecting, not syncing.
    expect(isVulnerabilityScanPending(device({ fleet: 'ok' }))).toBe(false);
    expect(isVulnerabilityScanPending(device({ fleet: 'ok', software_updated_at: '0001-01-01T00:00:00Z' }))).toBe(
      false,
    );
  });
});
