/**
 * Pins how the id of the user who added a device travels from the GraphQL node
 * to the device the page renders, how an OS below Fleet's minimum decides
 * whether Fleet is read at all, that Fleet is read for the Owner and Admins only and
 * MeshCentral for whoever has Remote sessions Manage, and that a failed background
 * refresh keeps the loaded device on screen instead of turning the page into an error.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import type { DeviceGraphQlNode, ToolConnection } from '../types/device.types';
import { createDevice, fetchDeviceDetails, useDeviceDetails } from './use-device-details';

const api = vi.hoisted(() => ({ fetchDeviceNode: vi.fn(), fetchDeviceUnsupportedTools: vi.fn() }));
const fleet = vi.hoisted(() => ({ getHost: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
const mesh = vi.hoisted(() => ({ getMeshCentralDeviceInfo: vi.fn() }));
/** The Owner and Admins' gate, which Fleet follows, and the one of Remote sessions Manage, which MeshCentral does. */
const role = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied' }));
const remoteSessions = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied' }));

/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
// The real modules carry graphql tags, which need the Relay babel plugin vitest does not run.
vi.mock('../queries/devices-api', () => ({ fetchDeviceNode: api.fetchDeviceNode }));
vi.mock('./device-unsupported-tools', () => ({ fetchDeviceUnsupportedTools: api.fetchDeviceUnsupportedTools }));
vi.mock('@/lib/fleet-api-client', () => ({ fleetApiClient: fleet }));
vi.mock('@/lib/feature-flags', () => ({ featureFlags: { softwareManagement: { enabled: () => false } } }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAdminRoleGate: () => role.gate,
  usePermissionGate: (permission: string) => (permission === 'REMOTE_SESSIONS_MANAGE' ? remoteSessions.gate : 'denied'),
}));
vi.mock('@/lib/meshcentral/meshcentral-api', () => ({
  getMeshCentralDeviceInfo: mesh.getMeshCentralDeviceInfo,
  parseMeshCentralDeviceStatus: vi.fn(),
  parseMeshCentralLastSeen: vi.fn(),
}));

const NODE: DeviceGraphQlNode = {
  id: 'node-1',
  machineId: 'machine-1',
  hostname: 'workstation-23',
  nickname: null,
  status: 'ONLINE',
};

const toDevice = (node: DeviceGraphQlNode) => createDevice(node, null, null, null, { fleet: 'skipped-pending' });

describe('createDevice', () => {
  it('carries the id of the user who added the device', () => {
    expect(toDevice({ ...NODE, userId: 'user-1' }).addedByUserId).toBe('user-1');
  });

  it.each([null, undefined, ''])('leaves it out for a device enrolled without one (%j)', userId => {
    expect(toDevice({ ...NODE, userId }).addedByUserId).toBeUndefined();
  });
});

describe('fetchDeviceDetails on an OS below the Fleet minimum', () => {
  const FLEET_UNSUPPORTED = [{ toolType: 'FLEET_MDM', minOsVersion: '13.0', osVersion: '11.7.10' }];
  const liveFleet: ToolConnection = {
    id: 'tc-fleet',
    machineId: 'machine-1',
    toolType: 'FLEET_MDM',
    agentToolId: '23',
    status: 'CONNECTED',
  };

  beforeEach(() => {
    api.fetchDeviceNode.mockReset();
    api.fetchDeviceUnsupportedTools.mockReset();
    fleet.getHost.mockReset();
    fleet.getHost.mockResolvedValue({ ok: true, data: { host: { id: 23, hostname: 'workstation-23' } } });
  });

  it('skips the Fleet read and marks the source unsupported when no Fleet is live', async () => {
    api.fetchDeviceNode.mockResolvedValue({ ...NODE, toolConnections: [] });
    api.fetchDeviceUnsupportedTools.mockResolvedValue(FLEET_UNSUPPORTED);

    const device = await fetchDeviceDetails('machine-1');

    expect(device.sources).toEqual({ fleet: 'skipped-unsupported' });
    expect(device.unsupportedTools).toEqual(FLEET_UNSUPPORTED);
    expect(fleet.getHost).not.toHaveBeenCalled();
  });

  it('still reads a live Fleet, so a Fleet that runs keeps its data on screen', async () => {
    api.fetchDeviceNode.mockResolvedValue({ ...NODE, toolConnections: [liveFleet] });
    api.fetchDeviceUnsupportedTools.mockResolvedValue(FLEET_UNSUPPORTED);

    const device = await fetchDeviceDetails('machine-1');

    expect(fleet.getHost).toHaveBeenCalledWith(23, expect.anything());
    expect(device.sources).toEqual({ fleet: 'ok' });
    expect(device.unsupportedTools).toEqual(FLEET_UNSUPPORTED);
  });

  it("keeps today's pending state when nothing is unsupported (unknown version, or a backend without the field)", async () => {
    api.fetchDeviceNode.mockResolvedValue({ ...NODE, toolConnections: [] });
    api.fetchDeviceUnsupportedTools.mockResolvedValue([]);

    const device = await fetchDeviceDetails('machine-1');

    expect(device.sources).toEqual({ fleet: 'skipped-pending' });
    expect(device.unsupportedTools).toEqual([]);
  });

  it('asks for the device and its unsupported tools side by side', async () => {
    api.fetchDeviceNode.mockResolvedValue({ ...NODE, toolConnections: [] });
    api.fetchDeviceUnsupportedTools.mockResolvedValue([]);

    await fetchDeviceDetails('machine-1');

    expect(api.fetchDeviceNode).toHaveBeenCalledWith('machine-1');
    expect(api.fetchDeviceUnsupportedTools).toHaveBeenCalledWith('machine-1');
  });
});

describe('fetchDeviceDetails for a person the tool proxies refuse', () => {
  const live = (toolType: ToolConnection['toolType'], agentToolId: string): ToolConnection => ({
    id: `tc-${toolType}`,
    machineId: 'machine-1',
    toolType,
    agentToolId,
    status: 'CONNECTED',
  });

  beforeEach(() => {
    api.fetchDeviceNode.mockReset();
    api.fetchDeviceUnsupportedTools.mockReset();
    api.fetchDeviceUnsupportedTools.mockResolvedValue([]);
    fleet.getHost.mockReset();
    fleet.getHost.mockResolvedValue({ ok: true, data: { host: { id: 23, hostname: 'workstation-23' } } });
    mesh.getMeshCentralDeviceInfo.mockReset();
  });

  it('asks neither Fleet nor MeshCentral, and says why the Fleet tabs are empty', async () => {
    api.fetchDeviceNode.mockResolvedValue({
      ...NODE,
      toolConnections: [live('FLEET_MDM', '23'), live('MESHCENTRAL', 'node//abc')],
    });

    const device = await fetchDeviceDetails('machine-1', { fleet: false, mesh: false });

    expect(fleet.getHost).not.toHaveBeenCalled();
    expect(mesh.getMeshCentralDeviceInfo).not.toHaveBeenCalled();
    expect(device.sources).toEqual({ fleet: 'skipped-no-access' });
    expect(device.hostname).toBe('workstation-23');
  });

  it('keeps the deploying state while Fleet is not live yet: nothing would be read anyway', async () => {
    api.fetchDeviceNode.mockResolvedValue({ ...NODE, toolConnections: [] });

    const device = await fetchDeviceDetails('machine-1', { fleet: false, mesh: false });

    expect(device.sources).toEqual({ fleet: 'skipped-pending' });
  });

  it('reads MeshCentral without Fleet, and Fleet without MeshCentral: each follows its own answer', async () => {
    api.fetchDeviceNode.mockResolvedValue({
      ...NODE,
      toolConnections: [live('FLEET_MDM', '23'), live('MESHCENTRAL', 'node//abc')],
    });

    const withMesh = await fetchDeviceDetails('machine-1', { fleet: false, mesh: true });
    expect(mesh.getMeshCentralDeviceInfo).toHaveBeenCalledExactlyOnceWith('node//abc');
    expect(fleet.getHost).not.toHaveBeenCalled();
    expect(withMesh.sources).toEqual({ fleet: 'skipped-no-access' });

    const withFleet = await fetchDeviceDetails('machine-1', { fleet: true, mesh: false });
    expect(mesh.getMeshCentralDeviceInfo).toHaveBeenCalledOnce();
    expect(fleet.getHost).toHaveBeenCalledOnce();
    expect(withFleet.sources).toEqual({ fleet: 'ok' });
  });

  it('reads both for a role they let through, as before', async () => {
    api.fetchDeviceNode.mockResolvedValue({
      ...NODE,
      toolConnections: [live('FLEET_MDM', '23'), live('MESHCENTRAL', 'node//abc')],
    });

    const device = await fetchDeviceDetails('machine-1');

    expect(fleet.getHost).toHaveBeenCalledWith(23, expect.anything());
    expect(mesh.getMeshCentralDeviceInfo).toHaveBeenCalledWith('node//abc');
    expect(device.sources).toEqual({ fleet: 'ok' });
  });
});

describe('useDeviceDetails when a read fails', () => {
  const LOADED_NODE: DeviceGraphQlNode = { ...NODE, toolConnections: [] };
  // The hook's `retryDelay`: a failed read is retried once, this long after, before the failure is reported.
  const RETRY_DELAY_MS = 1_000;

  let container: HTMLDivElement;
  let root: Root;
  let client: QueryClient;
  let read: ReturnType<typeof useDeviceDetails>;

  function Probe() {
    const value = useDeviceDetails('machine-1');
    useEffect(() => {
      read = value;
    });
    return null;
  }

  const advance = async (ms: number) => {
    await act(async () => vi.advanceTimersByTimeAsync(ms));
    // react-query tells React on a 0 ms timer, which fake timers move 1 ms on when it is set during a tick.
    await act(async () => vi.advanceTimersByTimeAsync(1));
  };

  const mount = async () => {
    await act(async () => {
      root.render(createElement(QueryClientProvider, { client }, createElement(Probe)));
    });
    await advance(0);
  };

  // The read a poll makes, over the loaded device.
  const refresh = async () => {
    await act(async () => {
      void read.refetch();
    });
    await advance(RETRY_DELAY_MS);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    role.gate = 'allowed';
    remoteSessions.gate = 'allowed';
    customers.limit = 'every';
    fleet.getHost.mockReset();
    mesh.getMeshCentralDeviceInfo.mockReset();
    api.fetchDeviceNode.mockReset();
    api.fetchDeviceUnsupportedTools.mockReset();
    api.fetchDeviceUnsupportedTools.mockResolvedValue([]);
    toast.mockReset();
    client = new QueryClient();
    container = document.createElement('div');
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    client.clear();
    vi.useRealTimers();
  });

  it('reports an error, and no device, when the first read fails', async () => {
    api.fetchDeviceNode.mockRejectedValue(new Error('Failed to fetch'));

    await mount();
    await advance(RETRY_DELAY_MS);

    expect(read.deviceDetails).toBeNull();
    expect(read.error).toBe('Failed to fetch');
    expect(read.refreshError).toBeNull();
    expect(toast).toHaveBeenCalledOnce();
  });

  it("a device out of a limited person's reach is missing, with no toast; to anybody else it is an error", async () => {
    const outside = Object.assign(new Error('Access denied'), {
      source: { errors: [{ path: ['device'], extensions: { code: 'FORBIDDEN' } }] },
    });
    api.fetchDeviceNode.mockRejectedValue(outside);
    customers.limit = 'limited';
    await mount();
    expect(read).toMatchObject({ missing: true, deviceDetails: null });
    expect(toast).not.toHaveBeenCalled();

    customers.limit = 'every';
    await mount();
    expect(read.missing).toBe(false);
    expect(toast).toHaveBeenCalledOnce();
  });

  it('keeps the loaded device when a refresh fails, until a refresh works again', async () => {
    api.fetchDeviceNode.mockResolvedValue(LOADED_NODE);
    await mount();
    expect(read.deviceDetails?.hostname).toBe('workstation-23');

    api.fetchDeviceNode.mockRejectedValue(new Error('Internal Server Error'));
    await refresh();

    expect(read.deviceDetails?.hostname).toBe('workstation-23');
    expect(read.error).toBeNull();
    expect(read.refreshError).toBe('Internal Server Error');
    expect(toast).not.toHaveBeenCalled();

    api.fetchDeviceNode.mockResolvedValue(LOADED_NODE);
    await refresh();

    expect(read.deviceDetails?.hostname).toBe('workstation-23');
    expect(read.error).toBeNull();
    expect(read.refreshError).toBeNull();
  });

  it('a refresh refused to a limited person keeps the loaded device: it must not close an open remote session', async () => {
    customers.limit = 'limited';
    api.fetchDeviceNode.mockResolvedValue(LOADED_NODE);
    await mount();

    api.fetchDeviceNode.mockRejectedValue(
      Object.assign(new Error('Access denied'), { source: { errors: [{ extensions: { code: 'FORBIDDEN' } }] } }),
    );
    await refresh();

    expect(read).toMatchObject({ missing: false, error: null, refreshError: 'Access denied' });
    expect(read.deviceDetails?.hostname).toBe('workstation-23');
  });

  it('reads the device again at once without Fleet when the role turns out to be refused', async () => {
    role.gate = 'loading';
    api.fetchDeviceNode.mockResolvedValue({
      ...LOADED_NODE,
      toolConnections: [
        { id: 'tc-fleet', machineId: 'machine-1', toolType: 'FLEET_MDM', agentToolId: '23', status: 'CONNECTED' },
      ],
    });
    fleet.getHost.mockResolvedValue({ ok: false, error: 'Forbidden', status: 403 });
    await mount();
    expect(read.deviceDetails?.sources).toEqual({ fleet: 'error' });

    role.gate = 'denied';
    await mount();

    expect(fleet.getHost).toHaveBeenCalledOnce();
    expect(api.fetchDeviceNode).toHaveBeenCalledTimes(2);
    expect(read.deviceDetails?.sources).toEqual({ fleet: 'skipped-no-access' });
  });

  it('asks MeshCentral until the permission is known, and reads again without it when it is missing', async () => {
    remoteSessions.gate = 'loading';
    api.fetchDeviceNode.mockResolvedValue({
      ...LOADED_NODE,
      toolConnections: [
        { id: 'tc-mesh', machineId: 'machine-1', toolType: 'MESHCENTRAL', agentToolId: 'node//1', status: 'CONNECTED' },
      ],
    });
    await mount();
    expect(mesh.getMeshCentralDeviceInfo).toHaveBeenCalledOnce();

    remoteSessions.gate = 'denied';
    await mount();

    expect(api.fetchDeviceNode).toHaveBeenCalledTimes(2);
    expect(mesh.getMeshCentralDeviceInfo).toHaveBeenCalledOnce();
  });

  it('leaves Fleet out of the read for a role the gate denies', async () => {
    role.gate = 'denied';
    api.fetchDeviceNode.mockResolvedValue({
      ...LOADED_NODE,
      toolConnections: [
        { id: 'tc-fleet', machineId: 'machine-1', toolType: 'FLEET_MDM', agentToolId: '23', status: 'CONNECTED' },
      ],
    });

    await mount();

    expect(fleet.getHost).not.toHaveBeenCalled();
    expect(read.deviceDetails?.sources).toEqual({ fleet: 'skipped-no-access' });
  });

  it.each([
    ['a Technician with Remote sessions Manage', 'denied', 'allowed', 0, 1],
    ['a role with neither', 'denied', 'denied', 0, 0],
    ['the Owner or an Admin', 'allowed', 'allowed', 1, 1],
  ] as const)(
    'for %s: Fleet follows the role, MeshCentral the permission',
    async (_who, admin, remote, hosts, nodes) => {
      role.gate = admin;
      remoteSessions.gate = remote;
      fleet.getHost.mockResolvedValue({ ok: true, data: { host: { id: 23, hostname: 'workstation-23' } } });
      api.fetchDeviceNode.mockResolvedValue({
        ...LOADED_NODE,
        toolConnections: [
          { id: 'tc-fleet', machineId: 'machine-1', toolType: 'FLEET_MDM', agentToolId: '23', status: 'CONNECTED' },
          {
            id: 'tc-mesh',
            machineId: 'machine-1',
            toolType: 'MESHCENTRAL',
            agentToolId: 'node//1',
            status: 'CONNECTED',
          },
        ],
      });

      await mount();

      expect(fleet.getHost).toHaveBeenCalledTimes(hosts);
      expect(mesh.getMeshCentralDeviceInfo).toHaveBeenCalledTimes(nodes);
    },
  );
});
