import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { formatDate } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import type { Device } from '../../types/device.types';
import { MdmProfilesTab } from './mdm-profiles-tab';

vi.mock('@/app/(app)/monitoring/profiles/machine-profile-results', () => ({ MachineProfileResults: () => null }));
const enrolledAt = vi.hoisted(() => '2026-12-01T22:00:00Z');
const useMachineProfiles = vi.hoisted(() => vi.fn());
vi.mock('@/app/(app)/monitoring/profiles/use-profiles', () => ({
  useMachineProfiles,
}));
vi.mock('@/app/components/shared', () => ({
  SectionLoadError: () => null,
  EmptyState: ({ title, description }: { title: string; description: string }) => (
    <p>
      {title} / {description}
    </p>
  ),
}));

const windows = { machineId: 'm-1', osType: 'WINDOWS', osVersion: 'Windows 11 Pro 24H2', osBuild: '26100.2314' };

function device(fields: Partial<Device>): Device {
  return { ...windows, ...fields } as Device;
}

it('shows enrollment, the Windows build and a link to all configuration profiles', () => {
  useMachineProfiles.mockReturnValue({ data: { state: 'MANAGED', enrolledAt, profiles: [] }, isSuccess: true });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    expect(renderToString(<MdmProfilesTab device={device({})} />)).not.toContain(formatDate(enrolledAt));
    act(() => root.render(<MdmProfilesTab device={device({})} />));

    expect(container.textContent).toContain('Enrolled');
    expect(container.textContent).toContain(formatDate(enrolledAt));
    expect(container.textContent).toContain('Windows 11 Pro 24H2 · build 26100.2314');
    const manageProfiles = Array.from(container.querySelectorAll('a')).find(
      link => link.textContent === 'Manage Profiles',
    );
    expect(manageProfiles?.getAttribute('href')).toBe(routes.monitoring.profiles);
  } finally {
    act(() => root.unmount());
  }
});

it('distinguishes an unavailable enrollment state from a confirmed unenrolled device', () => {
  useMachineProfiles.mockReturnValue({ data: null, isSuccess: true });
  expect(renderToString(<MdmProfilesTab device={device({})} />)).toContain(
    'Windows MDM enrollment status is unavailable.',
  );

  useMachineProfiles.mockReturnValue({ data: { state: 'UNENROLLED', profiles: [] }, isSuccess: true });
  expect(renderToString(<MdmProfilesTab device={device({})} />)).toContain('Not enrolled');
});

it('reads a lock from the status over the enrollment state', () => {
  useMachineProfiles.mockReturnValue({
    data: { state: 'MANAGED', status: 'LOCKED', profiles: [] },
    isSuccess: true,
  });
  expect(renderToString(<MdmProfilesTab device={device({})} />)).toContain('Locked');
});

it.each([
  [{ osType: 'MACOS' }, undefined, "macOS can't enroll in MDM yet"],
  [
    {},
    { state: 'NOT_SUPPORTED', status: 'NOT_SUPPORTED', notSupportedReason: 'WINDOWS_SERVER' },
    "Windows Server can't enroll in MDM",
  ],
  [
    {},
    { state: 'NOT_SUPPORTED', status: 'NOT_SUPPORTED', notSupportedReason: 'WINDOWS_HOME' },
    "Windows Home can't enroll in MDM",
  ],
  [
    {},
    { state: 'OTHER_MDM', status: 'OTHER_MDM', otherMdmName: 'Microsoft Intune' },
    'Microsoft Intune manages this device',
  ],
  [{}, { state: 'OTHER_MDM', status: null }, "Another MDM manages this device, so OpenFrame doesn't enroll it"],
  [
    {},
    { state: 'NOT_SUPPORTED', status: null, notSupportedReason: 'WINDOWS_HOME' },
    "Windows Home can't enroll in MDM",
  ],
])('says why a device cannot enroll: %o %o', (fields, mdm, text) => {
  useMachineProfiles.mockReturnValue({ data: mdm && { ...mdm, profiles: [] }, isSuccess: true });
  const html = renderToString(<MdmProfilesTab device={device(fields)} />).replaceAll('&#x27;', "'");
  expect(html).toContain(text);
  expect(html).not.toContain('Profiles on this device');
});
