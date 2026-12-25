import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMingoContextStore } from '@/app/(app)/mingo/stores/mingo-context-store';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { AUDIT_EVENT_CONTEXT_KIND, type ContextRefWithLabel, MDM_PROFILE_CONTEXT_KIND } from './context-types';
import { type MingoContextMemory, useMingoContextMemory } from './use-context-memory';

vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);

vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => true,
}));

const device: ContextRefWithLabel = { type: 'DEVICE', id: 'd-1', label: 'MacBook' };
const profile: ContextRefWithLabel = { type: MDM_PROFILE_CONTEXT_KIND, id: 'p-1', label: 'BitLocker' };
const auditEvent: ContextRefWithLabel = { type: AUDIT_EVENT_CONTEXT_KIND, id: 'ev-1', label: 'Script run' };

const probe = { memory: null as MingoContextMemory | null };
function Harness() {
  const memory = useMingoContextMemory();
  useEffect(() => {
    probe.memory = memory;
  });
  return null;
}

let container: HTMLDivElement;
let root: Root;
const render = () => act(() => root.render(<Harness />));
const labels = () => probe.memory?.items.map(item => item.label);

describe('useMingoContextMemory while the flags are read', () => {
  beforeEach(() => {
    useFeatureFlagsStore.getState().reset();
    useMingoContextStore.setState({ openView: null, recentViews: [], openViewPending: false });
    container = document.createElement('div');
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    useFeatureFlagsStore.getState().reset();
  });

  it('draws a memory holding a profile in its loading form, then whole once the flag is on', () => {
    useMingoContextStore.setState({ recentViews: [device, profile] });
    render();
    expect(probe.memory).toMatchObject({ items: [], pending: true });

    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]));
    expect(labels()).toEqual(['MacBook', 'BitLocker']);
    expect(probe.memory?.pending).toBe(false);
  });

  it('drops the profile once the flag answers off', () => {
    useMingoContextStore.setState({ recentViews: [device, profile] });
    render();
    act(() => useFeatureFlagsStore.getState().setFlags([]));
    expect(labels()).toEqual(['MacBook']);
    expect(probe.memory?.pending).toBe(false);
  });

  it('waits for the audit log the same way for a memory holding an audit event', () => {
    useMingoContextStore.setState({ openView: auditEvent, recentViews: [device] });
    render();
    expect(probe.memory).toMatchObject({ items: [], pending: true });

    act(() =>
      useFeatureFlagsStore.getState().setFlags([
        { name: 'audit-log', enabled: true },
        { name: 'data-table-grid', enabled: true },
      ]),
    );
    expect(labels()).toEqual(['Script run', 'MacBook']);

    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'data-table-grid', enabled: true }]));
    expect(labels()).toEqual(['MacBook']);
    expect(probe.memory?.pending).toBe(false);
  });

  it('lists a memory without a profile or an audit event at once', () => {
    useMingoContextStore.setState({ recentViews: [device] });
    render();
    expect(labels()).toEqual(['MacBook']);
    expect(probe.memory?.pending).toBe(false);
  });
});
