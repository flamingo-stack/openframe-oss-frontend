import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { formatDate } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import type { Device } from '../../types/device.types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The auto-refresh waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('@/app/(app)/monitoring/profiles/machine-profile-results', () => ({ MachineProfileResults: () => null }));
// Vitest runs no Relay Babel transform, so the tag resolves to its compiled artifact, as the transform makes it.
vi.mock('react-relay', async importOriginal => {
  const artifact = (await import('@/__generated__/mdmProfilesTabQuery.graphql')).default;
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return { ...actual.default, ...actual, graphql: () => artifact };
});

import { MdmProfilesTab } from './mdm-profiles-tab';

const enrolledAt = '2026-12-01T22:00:00Z';
// As Fleet sends them: the full version number in `os_version`, the build alone without its revision.
const windows = {
  machineId: 'm-1',
  osType: 'WINDOWS',
  osVersion: 'Windows 11 Pro 24H2 10.0.26100.2314',
  osBuild: '26100',
};

function device(fields: Partial<Device>): Device {
  return { ...windows, ...fields } as Device;
}

let requests = 0;
let container: HTMLDivElement;
let root: Root;

/** The tab over a fake network answering the device's MDM with `mdm` (null: the device has no MDM record). */
async function renderTab(tabDevice: Device, mdm: Record<string, unknown> | null) {
  const environment = new Environment({
    network: Network.create(async () => {
      requests += 1;
      const answer = mdm && {
        state: 'MANAGED',
        status: null,
        notSupportedReason: null,
        otherMdmName: null,
        enrolledAt: null,
        lastCheckInAt: null,
        profiles: [],
        ...mdm,
      };
      return { data: { device: { id: 'device-1', mdm: answer } } as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <MdmProfilesTab device={tabDevice} />
      </RelayEnvironmentProvider>,
    ),
  );
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
}

beforeEach(() => {
  stubLayoutApis();
  requests = 0;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it('shows enrollment, the Windows build and a link to all configuration profiles', async () => {
  await renderTab(device({}), { state: 'MANAGED', enrolledAt });

  expect(container.textContent).toContain('Enrolled');
  expect(container.textContent).toContain(formatDate(enrolledAt));
  expect(container.textContent).toContain('Windows 11 Pro 24H2 · build 26100.2314');
  const manageProfiles = Array.from(container.querySelectorAll('a')).find(
    link => link.textContent === 'Manage Profiles',
  );
  expect(manageProfiles?.getAttribute('href')).toBe(routes.monitoring.profiles);
});

it.each<[string, Partial<Device>, string]>([
  [
    'Fleet, with a release name',
    { osVersion: 'Windows 11 Pro 26H2 10.0.26300.9457', osBuild: '26300' },
    'Windows 11 Pro 26H2 · build 26300.9457',
  ],
  [
    'Fleet, without one',
    { osVersion: 'Windows 10 Enterprise 10.0.17763.2183', osBuild: '17763' },
    'Windows 10 Enterprise · build 17763.2183',
  ],
  [
    'no version number in the name',
    { osVersion: 'Windows 11 Pro 24H2', osBuild: '26100.2314' },
    'Windows 11 Pro 24H2 · build 26100.2314',
  ],
  // The agent, on a PC Fleet knows nothing about.
  ['the version number alone', { osVersion: '10.0.22631', osBuild: '22631.3007' }, 'Windows · build 22631.3007'],
  ['the version number alone, no build', { osVersion: '10.0.22631', osBuild: undefined }, 'Windows · build 22631'],
  ['no build at all', { osVersion: 'Windows 11 Pro 24H2', osBuild: undefined }, 'Windows 11 Pro 24H2'],
])('writes the Windows version with its build once: %s', async (_name, os, text) => {
  await renderTab(device(os), {});

  const line = Array.from(container.querySelectorAll('*')).find(element => element.textContent === text);
  expect(line).toBeDefined();
});

it('distinguishes an unavailable enrollment state from a confirmed unenrolled device', async () => {
  await renderTab(device({}), null);
  expect(container.textContent).toContain('Windows MDM enrollment status is unavailable.');

  await renderTab(device({}), { state: 'UNENROLLED' });
  expect(container.textContent).toContain('Not enrolled');
});

it('reads a lock from the status over the enrollment state', async () => {
  await renderTab(device({}), { state: 'MANAGED', status: 'LOCKED' });
  expect(container.textContent).toContain('Locked');
});

it("asks nothing for a Mac, which can't enroll", async () => {
  await renderTab(device({ osType: 'MACOS' }), null);
  expect(container.textContent).toContain("macOS can't enroll in MDM yet");
  expect(requests).toBe(0);
});

it.each([
  [
    { state: 'NOT_SUPPORTED', status: 'NOT_SUPPORTED', notSupportedReason: 'WINDOWS_SERVER' },
    "Windows Server can't enroll in MDM",
  ],
  [
    { state: 'NOT_SUPPORTED', status: 'NOT_SUPPORTED', notSupportedReason: 'WINDOWS_HOME' },
    "Windows Home can't enroll in MDM",
  ],
  [
    { state: 'OTHER_MDM', status: 'OTHER_MDM', otherMdmName: 'Microsoft Intune' },
    'Microsoft Intune manages this device',
  ],
  [{ state: 'OTHER_MDM', status: null }, "Another MDM manages this device, so OpenFrame doesn't enroll it"],
  [{ state: 'NOT_SUPPORTED', status: null, notSupportedReason: 'WINDOWS_HOME' }, "Windows Home can't enroll in MDM"],
])('says why a device cannot enroll: %o', async (mdm, text) => {
  await renderTab(device({}), mdm);
  expect(container.textContent).toContain(text);
  expect(container.textContent).not.toContain('Profiles on this device');
});
