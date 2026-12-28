/**
 * Incident Settings (RBAC, CU-17tkuw6b73x): changing them needs Manage on Incidents. Without it every control is
 * disabled, as it was for a non-admin, and now carries the reason ("Needs Manage on Incidents").
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import type { IncidentSettingsValues } from './incident-settings-fields';

const access = vi.hoisted(() => ({ gate: 'allowed' as PermissionGate }));

/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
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
  customers.limit = 'every';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function switches(
  form = <IncidentSettingsForm settings={SETTINGS} organizationId="customer-1" customerName="Northwind" />,
) {
  act(() => root.render(form));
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

  it("a person limited to some customers changes a customer's settings, not the defaults of every customer", () => {
    customers.limit = 'limited';
    expect(switches().every(control => !control.disabled)).toBe(true);

    const defaults = { ...SETTINGS, organizationId: null };
    const controls = switches(<IncidentSettingsForm settings={defaults} organizationId={null} />);
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every(control => control.disabled)).toBe(true);

    customers.limit = 'every';
    const open = switches(<IncidentSettingsForm settings={defaults} organizationId={null} />);
    expect(open.every(control => !control.disabled)).toBe(true);
  });
});
