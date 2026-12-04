import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { formatDateTime } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import { MdmProfilesTab } from './mdm-profiles-tab';

vi.mock('@/app/(app)/monitoring/profiles/profile-device-results', () => ({ ProfileResultsTable: () => null }));
const enrolledAt = vi.hoisted(() => '2026-12-01T22:00:00Z');
const useMachineProfiles = vi.hoisted(() => vi.fn());
vi.mock('@/app/(app)/monitoring/profiles/use-profiles', () => ({
  useMachineProfiles,
}));
vi.mock('@/app/components/shared', () => ({ SectionLoadError: () => null }));

it('shows enrollment and links from the device to all configuration profiles', () => {
  useMachineProfiles.mockReturnValue({ data: { state: 'MANAGED', enrolledAt, profiles: [] }, isSuccess: true });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    expect(renderToString(<MdmProfilesTab device={null} />)).not.toContain(formatDateTime(enrolledAt));
    act(() => root.render(<MdmProfilesTab device={null} />));

    expect(container.querySelector('dd')?.textContent).toBe('Enrolled');
    expect(container.textContent).toContain(formatDateTime(enrolledAt));
    const manageProfiles = Array.from(container.querySelectorAll('a')).find(
      link => link.textContent === 'Manage Profiles',
    );
    expect(manageProfiles?.getAttribute('href')).toBe(routes.monitoring.root({ tab: 'profiles' }));
  } finally {
    act(() => root.unmount());
  }
});

it('distinguishes an unavailable enrollment state from a confirmed unenrolled device', () => {
  useMachineProfiles.mockReturnValue({ data: null, isSuccess: true });
  expect(renderToString(<MdmProfilesTab device={null} />)).toContain('Windows MDM enrollment status is unavailable.');

  useMachineProfiles.mockReturnValue({ data: { state: 'UNENROLLED', profiles: [] }, isSuccess: true });
  expect(renderToString(<MdmProfilesTab device={null} />)).toContain('Not enrolled');
});
