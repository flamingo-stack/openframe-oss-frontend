import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { markSessionHealthy, markSessionPaused, resetSessionHealth } from '@/lib/session-health';
import { resumeSessionPolls, sessionInterval } from '@/lib/session-poll';
import { MDM_PROFILES_QUERY_KEY } from './profile-contract';
import { useMachineProfiles, useProfileDevices, useProfiles, useRetryProfile } from './use-profiles';

const commit = vi.hoisted(() => vi.fn());
const fetchProfiles = vi.hoisted(() => vi.fn());
vi.mock('react-relay', () => ({ fetchQuery: fetchProfiles, graphql: vi.fn() }));
vi.mock('@/lib/relay', () => ({ getRelayEnvironment: vi.fn() }));
vi.mock('@/lib/relay/commit-mutation', () => ({ commitMutationPromise: commit }));

it('pauses profile polling and retries until the gateway session recovers', async () => {
  vi.useFakeTimers();
  markSessionPaused('rejected');
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  const root = createRoot(document.createElement('div'));
  const stop = resumeSessionPolls(client);
  const profilePollingIntervalMs = 15_000;
  fetchProfiles.mockImplementation(() => ({
    toPromise: async () => {
      throw new Error('Rejected gateway session');
    },
  }));

  function Probe() {
    useProfiles();
    useProfileDevices('profile-1', [], null, sessionInterval(profilePollingIntervalMs));
    useMachineProfiles('PC-1');
    return null;
  }

  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Probe />
        </QueryClientProvider>,
      ),
    );
    await act(async () => vi.advanceTimersByTimeAsync(profilePollingIntervalMs * 2));
    expect(fetchProfiles).toHaveBeenCalledTimes(3);

    fetchProfiles.mockImplementation(() => ({
      toPromise: async () => ({
        mdmProfiles: [],
        mdmProfileDevices: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
        device: { mdm: null },
      }),
    }));
    await act(async () => markSessionHealthy());
    expect(fetchProfiles).toHaveBeenCalledTimes(6);
    await act(async () => vi.advanceTimersByTimeAsync(profilePollingIntervalMs));
    expect(fetchProfiles).toHaveBeenCalledTimes(9);
  } finally {
    stop();
    await act(async () => root.unmount());
    client.clear();
    fetchProfiles.mockReset();
    resetSessionHealth();
    vi.useRealTimers();
  }
});

it('uses the retry response immediately in both views and removes the PC from Failed results', async () => {
  const client = new QueryClient();
  const root = createRoot(document.createElement('div'));
  const allDevices = [...MDM_PROFILES_QUERY_KEY, 'devices', 'profile-1', [], null];
  const failedDevices = [...MDM_PROFILES_QUERY_KEY, 'devices', 'profile-1', ['FAILED'], null];
  const machine = [...MDM_PROFILES_QUERY_KEY, 'machine', 'PC-1'];
  const device = { node: { machine: { machineId: 'PC-1' }, status: 'FAILED', detail: 'Refused' } };
  const unrelated = { node: { machine: { machineId: 'PC-2' }, status: 'FAILED', detail: 'Still failed' } };
  const resultPage = { edges: [device, unrelated], pageInfo: { hasNextPage: false, endCursor: null } };
  const updatedAt = '2026-12-01T22:00:00Z';
  client.setQueryData(allDevices, resultPage);
  client.setQueryData(failedDevices, resultPage);
  client.setQueryData(machine, {
    profiles: [
      { profileId: 'profile-1', status: 'FAILED', detail: 'Refused' },
      { profileId: 'profile-2', status: 'VERIFIED', detail: null },
    ],
  });
  commit.mockResolvedValueOnce({ retryMdmProfile: { status: 'PENDING', updatedAt } });

  let retry: ReturnType<typeof useRetryProfile>['mutateAsync'] | undefined;
  function Probe() {
    const { mutateAsync } = useRetryProfile();
    useEffect(() => {
      retry = mutateAsync;
    }, [mutateAsync]);
    return null;
  }

  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Probe />
        </QueryClientProvider>,
      ),
    );
    expect(retry).toBeDefined();
    await act(async () => {
      await retry?.({ profileId: 'profile-1', machineId: 'PC-1' });
    });

    expect(client.getQueryData(allDevices)).toEqual({
      ...resultPage,
      edges: [{ node: { ...device.node, status: 'PENDING', detail: null, updatedAt } }, unrelated],
    });
    expect(client.getQueryData(failedDevices)).toEqual({ ...resultPage, edges: [unrelated] });
    expect(client.getQueryData(machine)).toEqual({
      profiles: [
        { profileId: 'profile-1', status: 'PENDING', detail: null, updatedAt },
        { profileId: 'profile-2', status: 'VERIFIED', detail: null },
      ],
    });
  } finally {
    await act(async () => root.unmount());
    client.clear();
  }
});
