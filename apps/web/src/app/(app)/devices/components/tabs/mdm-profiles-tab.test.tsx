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

it.each([
  [{ osType: 'MACOS' }, null, "macOS can't enroll in MDM yet"],
  [{ osVersion: 'Windows Server 2022 Datacenter' }, 'NOT_SUPPORTED', "Windows Server can't enroll in MDM"],
  [{ osVersion: 'Windows 11 Home' }, 'NOT_SUPPORTED', "Windows Home can't enroll in MDM"],
  [{}, 'OTHER_MDM', 'Another MDM manages this device'],
])('says why a device cannot enroll: %o %s', (fields, state, title) => {
  useMachineProfiles.mockReturnValue({ data: state ? { state, profiles: [] } : undefined, isSuccess: true });
  const html = renderToString(<MdmProfilesTab device={device(fields)} />).replaceAll('&#x27;', "'");
  expect(html).toContain(title);
  expect(html).not.toContain('Profiles on this device');
});
