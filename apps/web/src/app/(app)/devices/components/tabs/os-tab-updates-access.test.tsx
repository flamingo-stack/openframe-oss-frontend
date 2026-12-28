/**
 * RBAC (CU-17tkuw6b73x): a device's OS updates are read under Software, not Devices, so the OS tab has them only for a
 * person with View on Software; the rest of the tab stays.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import type { Device } from '../../types/device.types';
import { OsTabUpdates } from './os-tab-updates';

// The real permission gates over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('@/app/(app)/software/components/os-updates/shared/use-os-patching-gate', () => ({
  useOsPatchingGate: () => 'on',
}));
vi.mock('@/app/(app)/software/components/os-updates/device/device-os-updates', () => ({
  DeviceOsUpdates: () => <p>updates</p>,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  person.me = everythingBut();
  useFeatureFlagsStore.setState({ flags: { roles: true }, isLoaded: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

const DEVICE = { machineId: 'machine-1', hostname: 'win-1', osType: 'WINDOWS' } as Device;

it.each([
  ['with View on Software', everythingBut(), 'updates'],
  ['without it', everythingBut('SOFTWARE_VIEW'), ''],
  ['while /me is read', null, ''],
])('%s', (_name, me, drawn) => {
  person.me = me;
  act(() => root.render(<OsTabUpdates device={DEVICE} noticeSlot={null} />));
  expect(container.textContent).toBe(drawn);
});
