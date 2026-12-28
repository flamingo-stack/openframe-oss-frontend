/**
 * The customer's device guardrails while `remote-access-approval` is read: the edit page's block and the details tab
 * are kept in place in a loading scope, and neither asks the policy API before the flag says on. The page's own read
 * (the customer) is no reason to wait: the policy is asked beside it.
 */

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  getTenantPolicy: vi.fn(() => Promise.resolve({ mode: 'APPROVAL_REQUIRED' })),
  getOrganizationPolicy: vi.fn(() => Promise.resolve({ mode: null, effectiveMode: 'APPROVAL_REQUIRED' })),
}));

const flag = vi.hoisted(() => ({ gate: 'loading' as 'loading' | 'on' | 'off' }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval-gate', () => ({
  useRemoteAccessApprovalGate: () => flag.gate,
}));
// The client reads over Relay, and its neighbours carry Relay tags, which need a transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
  useMutation: () => [vi.fn(), false],
}));
vi.mock('@/app/hooks/use-non-suspending-query', () => ({
  useNonSuspendingQuery: () => ({ data: {}, isLoading: false, refetch: vi.fn() }),
}));
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/(app)/devices/services/remote-access-policy-api-service', () => ({
  remoteAccessPolicyApiService: service,
}));

import { CustomerDeviceGuardrailsSettings } from './customer-device-guardrails-settings';
import { CustomerDeviceGuardrailsTab } from './details-tabs/customer-device-guardrails-tab';

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

beforeEach(() => {
  vi.clearAllMocks();
  flag.gate = 'loading';
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
});

const render = async (loading: boolean, panel: ReactNode) => {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <LoadingWhen loading={loading}>{panel}</LoadingWhen>
      </QueryClientProvider>,
    );
    await new Promise(resolve => setTimeout(resolve, 10));
  });
};

describe.each([
  { name: 'the edit page block', panel: <CustomerDeviceGuardrailsSettings organizationId="org-1" /> },
  { name: 'the details tab', panel: <CustomerDeviceGuardrailsTab organizationId="org-1" /> },
])('$name', ({ panel }) => {
  it('draws its form and asks nothing while the flag is read, then reads the policy', async () => {
    await render(true, panel);
    expect(container.textContent).toContain('Remote Access Permission');
    expect(service.getTenantPolicy).not.toHaveBeenCalled();
    expect(service.getOrganizationPolicy).not.toHaveBeenCalled();

    flag.gate = 'on';
    await render(false, panel);
    expect(service.getOrganizationPolicy).toHaveBeenCalledExactlyOnceWith('org-1');
    expect(container.textContent).not.toContain("Couldn't load");
  });

  it('asks for the policy while the page around it still reads its customer', async () => {
    flag.gate = 'on';
    await render(true, panel);
    expect(container.textContent).toContain('Remote Access Permission');
    expect(service.getOrganizationPolicy).toHaveBeenCalledExactlyOnceWith('org-1');
  });
});
