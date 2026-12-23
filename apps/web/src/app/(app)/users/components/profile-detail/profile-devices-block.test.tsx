/**
 * The person's devices on the user page (17tkuw6e7w4; prototype tab 2, Accounts and devices): each device with how it
 * became theirs, Change to one of the customer's spares (the old one goes back to spare) or to no device, and Add
 * Device, which is not offered for a person marked Not a person or deprovisioned. The primary user is the device's:
 * without Manage on Devices (RBAC) Change and Add Device are drawn disabled with the reason.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { commit, toast, markListChanged, refreshProfile, answers } = vi.hoisted(() => ({
  commit: vi.fn(),
  toast: vi.fn(),
  markListChanged: vi.fn(),
  refreshProfile: vi.fn(),
  answers: { current: {} as Record<string, unknown> },
}));
/** The permissions the role lacks (RBAC): none unless a test takes one away. */
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/users/details',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
// The components read plain data: a fragment key is its data, and a query answers from `answers` by its name.
vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => ({
      name: /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '',
    }),
    useFragment: (_fragment: unknown, key: unknown) => key,
    useLazyLoadQuery: (query: { name: string }) => answers.current[query.name],
    useMutation: () => [commit, false],
  };
});
vi.mock('@/lib/list-refresh', () => ({ markListChanged }));
vi.mock('./use-refresh-profile', () => ({ useRefreshProfile: () => refreshProfile }));

import { ProfileDevicesBlock } from './profile-devices-block';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const NORTHWIND = { organizationId: 'org-nw', name: 'Northwind Logistics' };

const laptop = {
  source: 'TECHNICIAN',
  setAt: null,
  setBy: { firstName: 'Kai', lastName: 'Novak', email: null },
  machine: {
    id: 'Machine:m-1',
    machineId: 'm-1',
    nickname: null,
    displayName: 'NW-LT-0455',
    hostname: null,
    use: 'PRIMARY_USER',
    organization: NORTHWIND,
  },
};

const profile = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 'p-priya',
    displayName: 'Priya Shah',
    notAPerson: false,
    deprovisionedSince: null,
    customers: [NORTHWIND],
    devices: [laptop],
    ...overrides,
  }) as never;

const SPARES = {
  changeDeviceModalQuery: {
    spareMachines: {
      totalCount: 1,
      edges: [
        {
          node: {
            id: 'Machine:m-7',
            machineId: 'm-7',
            nickname: null,
            displayName: 'NW-LT-0507',
            hostname: null,
            use: 'SPARE',
            spareSince: null,
          },
        },
      ],
    },
  },
};

let container: HTMLDivElement;
let root: Root;

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
async function render(element: React.ReactElement) {
  act(() => root.render(element));
  await settle();
}
const button = (label: string) =>
  [...document.body.querySelectorAll('button')].find(
    element => element.textContent?.trim() === label || element.getAttribute('aria-label') === label,
  );
async function click(label: string) {
  const target = button(label);
  if (!target) throw new Error(`No button "${label}"`);
  act(() => target.click());
  await settle();
}

beforeEach(() => {
  answers.current = SPARES;
  commit.mockReset();
  toast.mockReset();
  markListChanged.mockReset();
  refreshProfile.mockReset();
  denied.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('ProfileDevicesBlock', () => {
  it('lists each device with its mark, its customer and how it became theirs', async () => {
    await render(<ProfileDevicesBlock profile={profile()} />);

    const text = container.textContent ?? '';
    expect(text).toContain('NW-LT-0455');
    expect(text).toContain('Primary user');
    expect(text).toContain('Northwind Logistics');
    expect(text).toContain('Set by a technician by Kai Novak. The directory sync does not change it.');
    expect(container.querySelector('a')?.getAttribute('href')).toContain('m-1');
  });

  it('says so when the person has no device', async () => {
    await render(<ProfileDevicesBlock profile={profile({ devices: [] })} />);

    expect(container.textContent).toContain('Priya Shah is not the primary user of any device.');
    expect(button('Add Device')).toBeDefined();
  });

  it('does not offer Add Device for a person marked Not a person or deprovisioned', async () => {
    await render(<ProfileDevicesBlock profile={profile({ notAPerson: true })} />);
    expect(button('Add Device')).toBeUndefined();

    await render(<ProfileDevicesBlock profile={profile({ deprovisionedSince: '2026-11-01T00:00:00Z' })} />);
    expect(button('Add Device')).toBeUndefined();
  });

  it('draws Change and Add Device disabled with the reason without Manage on Devices', async () => {
    denied.add('DEVICES_MANAGE');
    await render(<ProfileDevicesBlock profile={profile()} />);

    const change = button('Change NW-LT-0455');
    expect(change?.disabled).toBe(true);
    expect(button('Add Device')?.disabled).toBe(true);
    act(() => change?.click());
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    act(() => (change?.parentElement as HTMLElement).focus());
    expect(document.body.textContent).toContain('Needs DEVICES_MANAGE');
  });

  it("assigns a spare in the old device's place, which goes back to spare", async () => {
    await render(<ProfileDevicesBlock profile={profile()} />);
    await click('Change NW-LT-0455');

    const dialog = document.body.textContent ?? '';
    expect(dialog).toContain("Priya Shah's Device");
    expect(dialog).toContain('Current');
    expect(dialog).toContain('NW-LT-0507');
    expect(dialog).toContain('NW-LT-0455 goes back to spare.');

    await click('Assign NW-LT-0507');
    expect(commit).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { input: { machineId: 'm-7', personId: 'p-priya', releaseMachineId: 'm-1' } },
      }),
    );

    act(() => commit.mock.calls[0]?.[0].onCompleted({ setMachinePrimaryUser: { userErrors: [] } }));
    await settle();
    expect(refreshProfile).toHaveBeenCalledWith('p-priya');
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(toast).toHaveBeenCalledWith({
      title: 'Device changed',
      description: 'Priya Shah is the primary user of NW-LT-0507 now. The old device is a spare.',
      variant: 'success',
    });
    expect(document.body.textContent).not.toContain("Priya Shah's Device");
  });

  it('adds a device without releasing any', async () => {
    await render(<ProfileDevicesBlock profile={profile({ devices: [] })} />);
    await click('Add Device');

    expect(document.body.textContent).toContain('Add a Device for Priya Shah');
    expect(button('Clear')).toBeUndefined();
    await click('Assign NW-LT-0507');
    expect(commit.mock.calls[0]?.[0].variables).toEqual({
      input: { machineId: 'm-7', personId: 'p-priya', releaseMachineId: null },
    });
  });

  it('clears the device, which becomes a spare', async () => {
    await render(<ProfileDevicesBlock profile={profile()} />);
    await click('Change NW-LT-0455');
    await click('Clear');

    expect(commit.mock.calls[0]?.[0].variables).toEqual({ input: { machineId: 'm-1' } });
    act(() => commit.mock.calls[0]?.[0].onCompleted({ clearMachinePrimaryUser: { userErrors: [] } }));
    expect(toast).toHaveBeenCalledWith({
      title: 'Device cleared',
      description: 'NW-LT-0455 is a spare now.',
      variant: 'success',
    });
  });

  it('tells a refusal, keeps the dialog open and reads the person again', async () => {
    await render(<ProfileDevicesBlock profile={profile()} />);
    await click('Change NW-LT-0455');
    await click('Assign NW-LT-0507');

    act(() =>
      commit.mock.calls[0]?.[0].onCompleted({
        setMachinePrimaryUser: { userErrors: [{ code: 'MACHINE_HAS_PRIMARY_USER', message: '', field: null }] },
      }),
    );
    await settle();
    expect(toast).toHaveBeenCalledWith({
      title: "Could not change the person's device",
      description: 'This device already belongs to someone else.',
      variant: 'destructive',
    });
    expect(refreshProfile).toHaveBeenCalledWith('p-priya');
    expect(document.body.textContent).toContain("Priya Shah's Device");
  });
});
