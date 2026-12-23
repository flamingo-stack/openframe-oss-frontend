/**
 * Incident Settings (RBAC, CU-17tkuw6b73x): changing them needs Manage on Incidents. Without it every control is
 * disabled, as it was for a non-admin, and now carries the reason ("Needs Manage on Incidents").
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import type { IncidentSettingsValues } from './incident-settings-fields';

const access = vi.hoisted(() => ({ gate: 'allowed' as PermissionGate }));

vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionOrAdminGate: () => access.gate,
  usePermissionRequirement: (permission: string) => ({ met: access.gate !== 'denied', reason: `Needs ${permission}` }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('./use-incident-settings-actions', () => ({
  useIncidentSettingsActions: () => ({
    isSaving: false,
    saveResponseTimes: vi.fn(),
    saveTickets: vi.fn(),
    restoreDefaults: vi.fn(),
  }),
}));

import { IncidentSettingsForm } from './incident-settings-form';

const SETTINGS: IncidentSettingsValues = {
  organizationId: 'customer-1',
  responseTimes: { own: true, lasts: [{ severity: 'HIGH', minutes: 60 }] },
  tickets: { own: true, minSeverity: 'HIGH' },
} as IncidentSettingsValues;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  access.gate = 'allowed';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function switches() {
  act(() =>
    root.render(<IncidentSettingsForm settings={SETTINGS} organizationId="customer-1" customerName="Northwind" />),
  );
  return [...container.querySelectorAll<HTMLButtonElement>('[role="switch"]')];
}

describe('IncidentSettingsForm', () => {
  it('lets Manage on Incidents change the settings', () => {
    const controls = switches();
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every(control => !control.disabled)).toBe(true);
    expect(container.querySelector('span[tabindex="0"]')).toBeNull();
  });

  it('disables every switch with the reason without it', () => {
    access.gate = 'denied';
    const controls = switches();
    expect(controls.every(control => control.disabled)).toBe(true);
    expect(controls.every(control => control.closest('span[tabindex="0"]') !== null)).toBe(true);
  });
});
