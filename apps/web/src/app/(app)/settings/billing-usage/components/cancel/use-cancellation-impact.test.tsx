/**
 * The cancel flow's "what you'll lose" counts: Fleet's policies and queries are asked only for a role its proxy lets
 * through (the Owner and Admins until 17tkuw6b737); for any other role they read 0, which hides their rows.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ExternalCancellationImpact, useCancellationImpact } from './use-cancellation-impact';

const fleet = vi.hoisted(() => ({ getPoliciesCount: vi.fn(), getQueriesCount: vi.fn() }));
const api = vi.hoisted(() => ({ post: vi.fn() }));
const role = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied' }));

vi.mock('@/lib/fleet-api-client', () => ({ fleetApiClient: fleet }));
vi.mock('@/lib/api-client', () => ({ apiClient: api }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => role.gate }));

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
let impact: ExternalCancellationImpact | undefined;

function Probe() {
  const value = useCancellationImpact();
  useEffect(() => {
    impact = value;
  });
  return null;
}

const mount = async () => {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
  });
  await vi.waitFor(() => expect(impact).toBeDefined());
};

beforeEach(() => {
  role.gate = 'allowed';
  impact = undefined;
  api.post.mockReset();
  api.post.mockResolvedValue({ ok: true, data: { data: { ticketStatistics: { totalCount: 12 } } } });
  fleet.getPoliciesCount.mockReset();
  fleet.getPoliciesCount.mockResolvedValue({ ok: true, data: { count: 4 } });
  fleet.getQueriesCount.mockReset();
  fleet.getQueriesCount.mockResolvedValue({ ok: true, data: { count: 3 } });
  client = new QueryClient();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
});

describe('useCancellationImpact', () => {
  it("leaves Fleet out for a role its proxy refuses: its counts read 0, the tickets' still load", async () => {
    role.gate = 'denied';

    await mount();

    expect(fleet.getPoliciesCount).not.toHaveBeenCalled();
    expect(fleet.getQueriesCount).not.toHaveBeenCalled();
    expect(impact).toEqual({ tickets: 12, monitoringPolicies: 0, savedQueries: 0 });
  });

  it('counts Fleet policies and queries for a role it lets through', async () => {
    await mount();

    expect(impact).toEqual({ tickets: 12, monitoringPolicies: 4, savedQueries: 3 });
  });
});
