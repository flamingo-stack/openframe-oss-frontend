import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
// Pins which picker entries a module's flag brings: an Incident is offered only
// while `insights` holds, Software/Vulnerability only while `software-management`
// does, and "not answered yet" reads as absent, never as present. Fleet's kinds
// (Policy, Query) go for a role the Fleet proxy refuses.
import type { ChatContextEntityType } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { MINGO_CONTEXT_ENTITY_TYPES, useMingoContextEntityTypes, useMingoViewEntityTypes } from './context-sources';
import { AUDIT_EVENT_CONTEXT_KIND, MDM_PROFILE_CONTEXT_KIND } from './context-types';

const role = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied' }));
vi.mock('@/app/hooks/use-permission-gate', async () => ({
  ...(await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
  useAdminRoleGate: () => role.gate,
}));

let container: HTMLDivElement;
let root: Root;
let latest: ChatContextEntityType[] | null = null;
let latestView: readonly ChatContextEntityType[] | null = null;

function Probe() {
  const types = useMingoContextEntityTypes();
  const viewTypes = useMingoViewEntityTypes();
  // Recorded after the commit, never during render (react-hooks/globals).
  useEffect(() => {
    latest = types;
    latestView = viewTypes;
  });
  return null;
}

const kinds = () => latest?.map(t => t.type) ?? [];

/** The kinds a module's flag brings — everything else is always offered. */
const GATED = new Set<string>([
  OPENFRAME_RECORD_KIND.INSIGHT,
  OPENFRAME_RECORD_KIND.SOFTWARE,
  OPENFRAME_RECORD_KIND.VULNERABILITY,
  MDM_PROFILE_CONTEXT_KIND,
]);
const ALWAYS_ON = MINGO_CONTEXT_ENTITY_TYPES.map(t => t.type).filter(kind => !GATED.has(kind));

describe('useMingoContextEntityTypes', () => {
  beforeEach(() => {
    role.gate = 'allowed';
    window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'oss-tenant' } as typeof window.__ENV;
    useFeatureFlagsStore.getState().reset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(<Probe />);
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    latest = null;
    latestView = null;
    window.__ENV = { NODE_ENV: 'test' };
  });

  it('offers only the always-on kinds until the flags have answered', () => {
    expect(kinds()).toEqual(ALWAYS_ON);
  });

  it('keeps the picker entries stable across renders while feature flags stay the same', () => {
    window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' } as typeof window.__ENV;
    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]));
    const entries = latest;

    act(() => root.render(<Probe />));

    expect(latest).toBe(entries);
  });

  it('adds Incident with `insights` alone', () => {
    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'insights', enabled: true }]));
    expect(kinds()).toEqual([...ALWAYS_ON, OPENFRAME_RECORD_KIND.INSIGHT]);
  });

  it('adds Software and Vulnerability with `software-management` alone', () => {
    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'software-management', enabled: true }]));
    expect(kinds()).toEqual([...ALWAYS_ON, OPENFRAME_RECORD_KIND.SOFTWARE, OPENFRAME_RECORD_KIND.VULNERABILITY]);
  });

  it('offers the full list, in picker order, with both flags on', () => {
    act(() =>
      useFeatureFlagsStore.getState().setFlags([
        { name: 'insights', enabled: true },
        { name: 'software-management', enabled: true },
      ]),
    );
    expect(kinds()).toEqual(
      MINGO_CONTEXT_ENTITY_TYPES.map(t => t.type).filter(type => type !== MDM_PROFILE_CONTEXT_KIND),
    );
  });

  it('offers configuration profiles only in SaaS tenant mode with the flag enabled', () => {
    expect(kinds()).not.toContain(MDM_PROFILE_CONTEXT_KIND);
    window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' } as typeof window.__ENV;
    act(() => root.render(<Probe />));
    expect(kinds()).not.toContain(MDM_PROFILE_CONTEXT_KIND);

    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]));
    expect(kinds()).toContain(MDM_PROFILE_CONTEXT_KIND);

    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: false }]));
    expect(kinds()).not.toContain(MDM_PROFILE_CONTEXT_KIND);
  });

  it("names an audit event as a page's record while the audit log is on, and never offers one in the picker", () => {
    const viewKinds = () => latestView?.map(t => t.type) ?? [];
    window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' } as typeof window.__ENV;
    act(() => root.render(<Probe />));
    expect(viewKinds()).not.toContain(AUDIT_EVENT_CONTEXT_KIND);

    act(() =>
      useFeatureFlagsStore.getState().setFlags([
        { name: 'audit-log', enabled: true },
        { name: 'data-table-grid', enabled: true },
      ]),
    );
    expect(viewKinds()).toEqual([...kinds(), AUDIT_EVENT_CONTEXT_KIND]);
    expect(kinds()).not.toContain(AUDIT_EVENT_CONTEXT_KIND);
  });

  it('drops Policy and Query for a role the Fleet proxy refuses, and only those', () => {
    const fleetKinds: string[] = [OPENFRAME_RECORD_KIND.POLICY, OPENFRAME_RECORD_KIND.QUERY];
    role.gate = 'denied';
    act(() => root.render(<Probe />));
    expect(kinds()).toEqual(ALWAYS_ON.filter(kind => !fleetKinds.includes(kind)));

    role.gate = 'loading';
    act(() => root.render(<Probe />));
    expect(kinds()).toEqual(ALWAYS_ON);
  });

  it('drops Incident again on an explicit server "off"', () => {
    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'insights', enabled: true }]));
    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'insights', enabled: false }]));
    expect(kinds()).toEqual(ALWAYS_ON);
  });
});
