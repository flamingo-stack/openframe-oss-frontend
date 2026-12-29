/**
 * RBAC (CU-17tkuw6b73x): a read the backend refuses is asked once, through the app's own client. Each of these reads goes
 * out as a raw POST or counts its own retries, so each could lose the refusal's code, or ask again in spite of it.
 */
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, Component, type ReactNode, Suspense } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCustomersOverview } from '@/app/(app)/dashboard/hooks/use-customers-overview';
import { useDevicesOverview, useTicketsOverview } from '@/app/(app)/dashboard/hooks/use-dashboard-stats';
import { useDevicePackageManagers } from '@/app/(app)/devices/hooks/device-package-managers';
import { useDeviceDetails } from '@/app/(app)/devices/hooks/use-device-details';
import { useDeviceOrganizations } from '@/app/(app)/devices/hooks/use-device-organizations';
import { useHasOrganizations } from '@/app/(app)/devices/hooks/use-has-organizations';
import { useLiveSession, useSessionRecording } from '@/app/(app)/devices/hooks/use-session-recordings';
import { useLatestIncidentDialog } from '@/app/(app)/incidents/hooks/use-incident-dialogs';
import { useLogFilters, useLogs } from '@/app/(app)/logs-page/hooks/use-logs';
import { ChatReferenceChip } from '@/app/(app)/mingo/context/mention-chips/chat-reference-chip';
import { TicketItems } from '@/app/(app)/mingo/context/rest-items';
import { useLiveCampaign } from '@/app/(app)/monitoring/hooks/use-live-campaign';
import { useOrganizationGuardrails } from '@/app/(app)/settings/ai-settings/components/guardrails/use-organization-guardrails';
import { useAdminAiConfig, useClientAiConfig } from '@/app/(app)/settings/ai-settings/hooks/use-agent-ai-config';
import { useClientView } from '@/app/(app)/settings/ai-settings/hooks/use-client-view';
import { useOrganizationClientAiConfig } from '@/app/(app)/settings/ai-settings/hooks/use-organization-ai-config';
import { useBranding } from '@/app/(app)/settings/branding/hooks/use-branding';
import { useTenantInfo } from '@/app/(app)/settings/hooks/use-tenant-info';
import { useResolvedCount } from '@/app/(app)/tickets/hooks/use-resolved-count';
import { approvalApproversQuery } from '@/app/components/approvals/approval-approvers';
import { useAssignedItems } from '@/components/assignments/use-assigned-items';
import { isAccessRefusal } from './access';
import { getQueryClient } from './query-client';

const backend = vi.hoisted(() => {
  const errors = () => [{ message: 'Access denied', extensions: { code: 'FORBIDDEN', permission: 'DEVICES_VIEW' } }];
  return {
    errors,
    post: vi.fn(async () => ({ ok: true, status: 200, data: { data: null, errors: errors() } })),
    relayFetch: () => ({
      toPromise: () => Promise.reject(Object.assign(new Error('Refused'), { source: { errors: errors() } })),
    }),
  };
});
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
vi.mock('@/lib/api-client', () => ({ REQUEST_TIMEOUT_MS: 30_000, apiClient: { post: backend.post } }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => true,
}));
vi.mock('@/app/(auth)/auth/stores/auth-store', () => ({
  useAuthStore: (select: (state: { isAuthenticated: boolean }) => unknown) => select({ isAuthenticated: true }),
}));
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => {
  const toast = vi.fn();
  return { ...(await importOriginal<object>()), useToast: () => ({ toast }) };
});
// The modules under the hooks carry Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<object>()),
  graphql: () => ({}),
  fetchQuery: backend.relayFetch,
}));
vi.mock('@/lib/relay/environment', () => ({ getRelayEnvironment: () => ({}) }));
vi.mock('relay-runtime', async importOriginal => ({
  ...(await importOriginal<object>()),
  fetchQuery: backend.relayFetch,
}));

class Caught extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

let root: Root;

beforeEach(() => {
  root = createRoot(document.createElement('div'));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  act(() => root.unmount());
  getQueryClient().clear();
  vi.restoreAllMocks();
});

/** A component that makes the read, whatever it does with the answer. */
function read<Args extends unknown[]>(useRead: (...args: Args) => unknown, ...args: Args): ReactNode {
  function Reader() {
    useRead(...args);
    return null;
  }
  return <Reader />;
}

const none = new Set<string>();
const reads: Record<string, ReactNode> = {
  "the dashboard's customers": read(useCustomersOverview),
  "the dashboard's device counts": read(useDevicesOverview),
  "the dashboard's ticket figures": read(useTicketsOverview),
  'a device': read(useDeviceDetails, 'machine-1'),
  "a device's package managers": read(useDevicePackageManagers, 'machine-1'),
  'a recording': read(useSessionRecording, 'recording-1'),
  'a running remote session': read(useLiveSession, 'session-1'),
  'the customers to pick from': read(useDeviceOrganizations),
  'whether there is a customer': read(useHasOrganizations),
  "an incident's chat": read(useLatestIncidentDialog, 'incident-1'),
  'the logs': read(useLogs),
  "the logs' filters": read(useLogFilters),
  'the Monitoring token': read(useLiveCampaign),
  "a customer's guardrails": read(useOrganizationGuardrails, 'org-1'),
  "Mingo's settings": read(useAdminAiConfig),
  "Fae's settings": read(useClientAiConfig),
  "Fae's look": read(useClientView),
  "a customer's Fae settings": read(useOrganizationClientAiConfig, 'org-1'),
  'the branding': read(useBranding),
  "the number of the archive's dialog": read(useResolvedCount, {
    resolvedStatusId: 's-resolved',
    filter: {},
    opening: 1,
    enabled: true,
  }),
  'the organization': read(useTenantInfo),
  'the assigned items': read(useAssignedItems, { itemId: 'ticket-1', itemType: 'TICKET' }),
  'who can approve a request': read(() => useQuery(approvalApproversQuery('request-1'))),
  "a chat's title": <ChatReferenceChip id="chat-1" />,
  "Mingo's ticket picker": <TicketItems query="" selectedKeys={none} onToggle={() => undefined} atLimit={false} />,
};

describe('a read the backend refuses', () => {
  it.each(Object.keys(reads))('is asked once: %s', async name => {
    await act(async () => {
      root.render(
        <QueryClientProvider client={getQueryClient()}>
          <Caught>
            <Suspense>{reads[name]}</Suspense>
          </Caught>
        </QueryClientProvider>,
      );
    });
    const states = () =>
      getQueryClient()
        .getQueryCache()
        .getAll()
        .map(query => query.state);
    // Well under the first retry's wait (a second): a read that will be asked again is still pending by then.
    await act(async () => {
      await vi.waitFor(() => expect([...new Set(states().map(state => state.status))]).toEqual(['error']), {
        timeout: 500,
      });
    });
    for (const state of states()) {
      expect(isAccessRefusal(state.error)).toBe(true);
      expect(state.fetchFailureCount).toBe(1);
    }
  });
});
