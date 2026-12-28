/**
 * Settings › Device Guardrails' address (CU-17tkuw6h6ep). A SaaS tenant: the page while `remote-access-approval` is
 * on, the page in its loading state while the flag is read (nowhere else: a wrong early answer would send it away for
 * good), Settings once it is off. An OSS tenant keeps the Settings card's tab: the address opens it, in edit mode when
 * asked.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureFlagGate } from '@/lib/feature-flags';

const { replace, state } = vi.hoisted(() => ({
  replace: vi.fn<(href: string) => void>(),
  state: { saas: true, gate: 'on' as FeatureFlagGate, search: '' },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(state.search),
  usePathname: () => '/settings/device-guardrails',
}));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => state.saas,
}));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval-gate', () => ({
  useRemoteAccessApprovalGate: () => state.gate,
}));
// Who may open and edit it is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
vi.mock('./device-guardrails-view', () => ({
  DeviceGuardrailsView: ({ loading }: { loading?: boolean }) => <p>device guardrails{loading ? ' loading' : ''}</p>,
}));

import DeviceGuardrailsPage from './page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  replace.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function renderAt({ saas, gate, search = '' }: { saas: boolean; gate: FeatureFlagGate; search?: string }) {
  Object.assign(state, { saas, gate, search });
  act(() => root.render(<DeviceGuardrailsPage />));
}

describe('a SaaS tenant', () => {
  it('shows the page while the flag is on', () => {
    renderAt({ saas: true, gate: 'on' });
    expect(container.textContent).toBe('device guardrails');
    expect(replace).not.toHaveBeenCalled();
  });

  it('draws the page in its loading state while the flag is read, and goes nowhere', () => {
    renderAt({ saas: true, gate: 'loading', search: 'edit=true' });
    expect(container.textContent).toBe('device guardrails loading');
    renderAt({ saas: true, gate: 'on', search: 'edit=true' });
    expect(container.textContent).toBe('device guardrails');
    expect(replace).not.toHaveBeenCalled();
  });

  it('opens Settings once the flag is off', () => {
    renderAt({ saas: true, gate: 'loading' });
    renderAt({ saas: true, gate: 'off' });
    expect(container.textContent).toBe('');
    expect(replace).toHaveBeenCalledExactlyOnceWith('/settings');
  });
});

describe('an OSS tenant', () => {
  it("opens the Settings card's Device Guardrails tab", () => {
    renderAt({ saas: false, gate: 'on' });
    expect(container.textContent).toBe('');
    expect(replace).toHaveBeenLastCalledWith('/settings/ai-settings?tab=device-guardrails');
  });

  it('in edit mode when asked', () => {
    renderAt({ saas: false, gate: 'loading', search: 'edit=true' });
    expect(replace).toHaveBeenLastCalledWith('/settings/ai-settings?tab=device-guardrails&edit=true');
  });
});
