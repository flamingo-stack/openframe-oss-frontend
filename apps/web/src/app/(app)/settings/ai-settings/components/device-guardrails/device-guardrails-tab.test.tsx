/**
 * The Device Guardrails tab reads the tenant's remote access policy only once its page's loading scope is over: on
 * Settings › Device Guardrails (CU-17tkuw6h6ep) that scope is the wait for `remote-access-approval`, so nothing asks
 * the approval API before the flag says on. Meanwhile the policy card draws itself as loading.
 */

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const policyQuery = vi.hoisted(() => vi.fn());

vi.mock('@/app/(app)/devices/hooks/use-remote-access-policy', () => ({
  useTenantRemoteAccessPolicy: (options: { enabled?: boolean }) => {
    policyQuery(options);
    return options.enabled === false
      ? { data: undefined, isPending: true, error: null, refetch: vi.fn() }
      : { data: { mode: 'APPROVAL_REQUIRED' }, isPending: false, error: null, refetch: vi.fn() };
  },
  useUpdateTenantRemoteAccessPolicy: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('@/app/components/shared/policy-value-card', () => ({
  PolicyValueCard: ({ label, value }: { label: string; value: string | null }) => (
    <p data-testid="policy">{`${label}: ${value ?? 'loading'}`}</p>
  ),
}));

import { DeviceGuardrailsTab } from './device-guardrails-tab';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  policyQuery.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(loading: boolean) {
  act(() =>
    root.render(
      <LoadingWhen loading={loading}>
        <DeviceGuardrailsTab isEditMode={false} onSaved={() => {}} />
      </LoadingWhen>,
    ),
  );
}

const policy = () => container.querySelector('[data-testid="policy"]')?.textContent;

describe('DeviceGuardrailsTab', () => {
  it("waits for its page's loading scope before it reads the policy", () => {
    render(true);
    expect(policyQuery).toHaveBeenCalled();
    expect(policyQuery.mock.calls.every(([options]) => options.enabled === false)).toBe(true);
    expect(policy()).toBe('Default Remote Access Permission: loading');
  });

  it('reads it once the scope is over', () => {
    render(true);
    render(false);
    expect(policyQuery).toHaveBeenLastCalledWith({ enabled: true });
    expect(policy()).toBe('Default Remote Access Permission: Approval Required');
  });
});
