/**
 * The primary user of a device on its Overview (17tkuw6e7w4; CONTRACT.md 0.15 t6, "Device"): the person and how the
 * device became theirs, or what it is with nobody (spare, shared, nobody decided); Mark as Spare / Shared only on a
 * device with no primary user; nothing at all while the client identity gate is off. Marking needs Manage on Devices
 * (RBAC).
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { commit, toast, answers, gate, denied } = vi.hoisted(() => ({
  denied: new Set<string>(),
  commit: vi.fn(),
  toast: vi.fn(),
  answers: { current: {} as Record<string, unknown> },
  gate: { value: 'on' as 'on' | 'off' | 'loading' },
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => ({
      name: /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '',
    }),
    useLazyLoadQuery: (query: { name: string }) => answers.current[query.name],
    useMutation: () => [commit, false],
  };
});
vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => gate.value,
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));

import { DevicePrimaryUserSection } from './device-primary-user-section';

const machine = (overrides: Record<string, unknown> = {}) => ({
  id: 'Machine:m-1',
  machineId: 'm-1',
  nickname: null,
  displayName: 'NW-LT-0455',
  hostname: null,
  use: 'PRIMARY_USER',
  spareSince: null,
  organization: { name: 'Northwind Logistics' },
  primaryUser: {
    source: 'DIRECTORY',
    setAt: null,
    setBy: null,
    person: { id: 'p-priya', displayName: 'Priya Shah' },
  },
  ...overrides,
});

let container: HTMLDivElement;
let root: Root;

async function render(device: unknown) {
  answers.current = { devicePrimaryUserSectionQuery: { device } };
  await act(async () => {
    root.render(<DevicePrimaryUserSection machineId="m-1" />);
  });
}
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === label);

beforeEach(() => {
  gate.value = 'on';
  denied.clear();
  commit.mockReset();
  toast.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('DevicePrimaryUserSection', () => {
  it('names the primary user, links to them and says how the device became theirs', async () => {
    await render(machine());

    const text = container.textContent ?? '';
    expect(text).toContain('Primary User');
    expect(text).toContain('Priya Shah');
    expect(text).toContain('The directory names this person as the primary user.');
    expect(container.querySelector('a')?.getAttribute('href')).toContain('p-priya');
  });

  it('offers neither Spare nor Shared while the device has a primary user', async () => {
    await render(machine());

    expect(button('Mark as Spare')).toBeUndefined();
    expect(button('Mark as Shared')).toBeUndefined();
  });

  it('offers both on a device nobody decided on, and marks it spare', async () => {
    await render(machine({ use: 'UNASSIGNED', primaryUser: null }));

    expect(container.textContent).toContain('Nobody decided, and the directory names nobody.');
    expect(button('Mark as Shared')).toBeDefined();
    act(() => button('Mark as Spare')?.click());
    expect(commit.mock.calls[0]?.[0].variables).toEqual({ input: { machineId: 'm-1', use: 'SPARE' } });

    act(() => commit.mock.calls[0]?.[0].onCompleted({ setMachineUse: { userErrors: [] } }));
    expect(toast).toHaveBeenCalledWith({
      title: 'Marked as spare',
      description: 'NW-LT-0455 waits for a person now.',
      variant: 'success',
    });
  });

  it('disables both marks with the reason for a role without Manage on Devices', async () => {
    denied.add('DEVICES_MANAGE');
    await render(machine({ use: 'UNASSIGNED', primaryUser: null }));

    expect(button('Mark as Spare')?.disabled).toBe(true);
    expect(button('Mark as Shared')?.disabled).toBe(true);
    act(() => button('Mark as Spare')?.click());
    expect(commit).not.toHaveBeenCalled();
  });

  it('offers only the other mark on a spare, and tells a refusal', async () => {
    await render(machine({ use: 'SPARE', primaryUser: null }));

    expect(container.textContent).toContain('Spare at Northwind Logistics');
    expect(button('Mark as Spare')).toBeUndefined();
    act(() => button('Mark as Shared')?.click());
    act(() =>
      commit.mock.calls[0]?.[0].onCompleted({
        setMachineUse: { userErrors: [{ code: 'MACHINE_HAS_PRIMARY_USER', message: '', field: null }] },
      }),
    );
    expect(toast).toHaveBeenCalledWith({
      title: 'Could not change the device',
      description: 'This device already belongs to someone else.',
      variant: 'destructive',
    });
  });

  it('says a shared device is nobody’s on purpose', async () => {
    await render(machine({ use: 'SHARED', primaryUser: null }));

    expect(container.textContent).toContain('Shared on purpose');
    expect(button('Mark as Spare')).toBeDefined();
    expect(button('Mark as Shared')).toBeUndefined();
  });

  it('draws nothing while the gate is off, and its loading frame while the gate is unanswered', async () => {
    gate.value = 'off';
    await render(machine());
    expect(container.textContent).toBe('');

    gate.value = 'loading';
    await render(machine());
    expect(container.textContent).toContain('Primary User');
    expect(container.textContent).not.toContain('Priya Shah');
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });
});
