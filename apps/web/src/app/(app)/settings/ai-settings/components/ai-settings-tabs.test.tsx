/**
 * Pins the AI Settings tab set: the one the flag's answer gives, and before the answer the one the loaded page keeps, so
 * no tab appears on SaaS and none disappears on a self-hosted tenant.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { useVisibleAiSettingsTabs } from './ai-settings-tabs';

const { gates } = vi.hoisted(() => ({
  gates: { remoteAccess: 'loading' as FeatureFlagGate, saas: true },
}));

vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => gates.saas,
}));

vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval-gate', () => ({
  useRemoteAccessApprovalGate: () => gates.remoteAccess,
}));

function Probe() {
  const { tabs, loading } = useVisibleAiSettingsTabs();
  return <span data-tabs={`${loading ? 'loading: ' : ''}${tabs.map(tab => tab.id).join(',')}`} />;
}

let root: Root;
let container: HTMLDivElement;

function render() {
  act(() => root.render(<Probe />));
  return container.querySelector('span')?.getAttribute('data-tabs');
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  gates.saas = true;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('useVisibleAiSettingsTabs', () => {
  it('draws the full set on SaaS while the flag is still loading', () => {
    gates.remoteAccess = 'loading';
    expect(render()).toBe('loading: mingo,customer,guardrails,device-guardrails');
  });

  it('draws no device guardrails tab on a self-hosted tenant while the flag is still loading', () => {
    gates.saas = false;
    gates.remoteAccess = 'loading';
    expect(render()).toBe('loading: mingo,customer,guardrails');
  });

  it('answers the full set once the flag is on', () => {
    gates.remoteAccess = 'on';
    expect(render()).toBe('mingo,customer,guardrails,device-guardrails');
  });

  it('leaves out the device guardrails tab when the flag is off', () => {
    gates.remoteAccess = 'off';
    expect(render()).toBe('mingo,customer,guardrails');
  });
});
