import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { useWindowsMdmGate } from './use-windows-mdm-gate';

const env = vi.hoisted(() => ({ appMode: 'saas-tenant' }));

vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { appMode: () => env.appMode } }));

let container: HTMLDivElement;
let root: Root;
let committed: string[];

function Probe() {
  const gate = useWindowsMdmGate();
  useEffect(() => {
    committed.push(gate);
  });
  return null;
}

function mount() {
  act(() => root.render(<Probe />));
}

describe('useWindowsMdmGate', () => {
  beforeEach(() => {
    env.appMode = 'saas-tenant';
    committed = [];
    useFeatureFlagsStore.getState().reset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('is loading until the flags answer, then the flag', () => {
    mount();
    expect(committed.at(-1)).toBe('loading');
    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm', enabled: true }]));
    expect(committed.at(-1)).toBe('on');
  });

  it('is off where the flag is absent', () => {
    useFeatureFlagsStore.getState().setFlags([]);
    mount();
    expect(committed.at(-1)).toBe('off');
  });

  it.each(['oss-tenant', 'saas-shared'])('is off in %s whatever the flag says: no MDM schema there', mode => {
    env.appMode = mode;
    mount();
    expect(committed.at(-1)).toBe('off');
    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm', enabled: true }]));
    expect(committed.at(-1)).toBe('off');
  });
});
