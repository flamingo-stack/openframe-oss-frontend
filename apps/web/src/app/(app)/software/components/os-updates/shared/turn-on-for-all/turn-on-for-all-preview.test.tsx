/**
 * Turn On for All for a person limited to some customers (RBAC customer scope, CU-17tkuw6b742). A policy it would make
 * covers every customer, which the backend refuses them, so the button is disabled with the reason; joining the
 * policies there are stays open to them, and a person with every customer sees no difference.
 */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { EVERY_CUSTOMER_REASON } from '@/lib/access';
import { TurnOnForAllPreview } from './turn-on-for-all-preview';

const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
const relay = vi.hoisted(() => ({ data: {} as unknown }));
const turnOn = vi.hoisted(() => vi.fn());

vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
  useLazyLoadQuery: () => relay.data,
}));
vi.mock('../use-turn-on-for-all', () => ({ useTurnOnForAll: () => ({ turnOn, isTurningOn: false }) }));
// The tables are not what this is about.
vi.mock('../cant-manage-devices-table', () => ({ CANT_MANAGE_COLUMNS: [], CantManageDevicesTable: () => null }));
vi.mock('../modal-table', () => ({ ModalTable: () => null }));
vi.mock('./added-device-columns', () => ({
  ADDED_DEVICE_COLUMNS: [],
  addedDeviceHref: () => '',
  addedDeviceRowId: () => '',
  addedDeviceRows: () => [],
  TURN_ON_FOR_ALL_LABEL: 'Turn On for All',
}));
vi.mock('@/app/components/access/requirement-tooltip', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  RequirementTooltip: ({ requires, children }: { requires?: { reason: string }; children: ReactNode }) => (
    <div data-reason={requires?.reason}>{children}</div>
  ),
}));

const NEW_POLICY = { addedDeviceCount: 2, osUpdatePolicy: null, newPolicy: { name: 'Workstations' } };
const JOINED_POLICY = {
  addedDeviceCount: 2,
  osUpdatePolicy: { id: 'p1', name: 'Workstations', enabled: true },
  newPolicy: null,
};

let container: HTMLDivElement;
let root: Root;

function render(target: typeof NEW_POLICY | typeof JOINED_POLICY) {
  relay.data = {
    osUpdatePolicyTurnOnPreview: {
      targets: [target],
      notManageableDeviceCount: 0,
      notManageableDevices: [],
      productTypeNotReportedDeviceCount: 0,
    },
    osUpdateSettings: { addNewDevicesAutomatically: true },
    osUpdatePolicies: [],
  };
  act(() => root.render(<TurnOnForAllPreview organizationIds={[]} onClose={() => {}} onTurnedOn={() => {}} />));
  const button = [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Turn On for All');
  if (!button) throw new Error('Turn On for All is not drawn');
  return button;
}

const reason = () => container.querySelector('[data-reason]')?.getAttribute('data-reason') ?? null;

beforeEach(() => {
  customers.limit = 'every';
  turnOn.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Turn On for All', () => {
  it('is disabled with the reason for a limited person when it would make a policy', () => {
    customers.limit = 'limited';
    const button = render(NEW_POLICY);
    expect(button.disabled).toBe(true);
    expect(reason()).toBe(EVERY_CUSTOMER_REASON);
    act(() => button.click());
    expect(turnOn).not.toHaveBeenCalled();
  });

  it('is open to a limited person when the devices join policies there are', () => {
    customers.limit = 'limited';
    const button = render(JOINED_POLICY);
    expect(button.disabled).toBe(false);
    expect(reason()).toBeNull();
    act(() => button.click());
    expect(turnOn).toHaveBeenCalledTimes(1);
  });

  it('is open to a person with every customer either way', () => {
    expect(render(NEW_POLICY).disabled).toBe(false);
    expect(render(JOINED_POLICY).disabled).toBe(false);
  });
});
