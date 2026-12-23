/**
 * The check that opened an incident (RBAC, CU-17tkuw6b73x): a check is part of Monitoring, so without View on it the
 * cell names the missing access. It used to say "Open check" and link to a page the person may not open.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IncidentCheckLinkCell } from './incident-check-link-cell';

const monitoring = vi.hoisted(() => ({
  view: 'allowed',
  read: vi.fn(() => ({ insightCheck: { title: 'Disk space' } })),
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: (permission: string) => (permission === 'MONITORING_VIEW' ? monitoring.view : 'denied'),
}));
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<object>()),
  graphql: () => ({}),
  useLazyLoadQuery: monitoring.read,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
  monitoring.read.mockClear();
});

afterEach(() => act(() => root.unmount()));

const draw = (view: string) => {
  monitoring.view = view;
  act(() => root.render(<IncidentCheckLinkCell check="disk-space" />));
};

it('is the name of the check, linking to its page, with View on Monitoring', () => {
  draw('allowed');
  expect(container.querySelector('a')?.textContent).toBe('Disk space');
  expect(container.querySelector('a')?.getAttribute('href')).toContain('disk-space');
});

it('says there is no access without it: no link, and the refused name is not asked for', () => {
  draw('denied');
  expect(container.textContent).toBe('No access to MonitoringCheck');
  expect(container.querySelector('a')).toBeNull();
  expect(monitoring.read).not.toHaveBeenCalled();
});

it('draws its loading form while the permission is read', () => {
  draw('loading');
  expect(container.textContent).toBe('Check');
  expect(container.querySelector('a')).toBeNull();
  expect(monitoring.read).not.toHaveBeenCalled();
});
