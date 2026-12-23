/**
 * The MDM tab's banner while Windows MDM is on: a lock or wipe sent, in force or refused, read in an operation of its
 * own, with the button that leads on (How to Unlock, Try Again, Delete Device); a failed enrollment as an empty state
 * with Windows' reason. A locked or wiped PC has no profiles section. With the flag off nothing of it is asked and the
 * tab draws as before. The page's own read of the MDM state (`useDeviceMdmMenuQuery`) moves the same record under it.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import {
  createOperationDescriptor,
  Environment,
  Network,
  RecordSource,
  type RequestParameters,
  Store,
  type Variables,
} from 'relay-runtime';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import useDeviceMdmMenuQuery from '@/__generated__/useDeviceMdmMenuQuery.graphql';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { formatDateTime } from '@/lib/format-date';
import type { Device } from '../../types/device.types';

// Vitest runs no Relay Babel transform: the tags resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const artifacts: Record<string, unknown> = {
    mdmProfilesTabQuery: (await import('@/__generated__/mdmProfilesTabQuery.graphql')).default,
    useMdmTabBannerQuery: (await import('@/__generated__/useMdmTabBannerQuery.graphql')).default,
    mdmTabBannerFields_machine: (await import('@/__generated__/mdmTabBannerFields_machine.graphql')).default,
    userSummaryFields_user: (await import('@/__generated__/userSummaryFields_user.graphql')).default,
    wipeDeviceDialogMutation: (await import('@/__generated__/wipeDeviceDialogMutation.graphql')).default,
  };
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

const { gate, denied } = vi.hoisted(() => ({ gate: { current: 'on' as FeatureFlagGate }, denied: new Set<string>() }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('../../mdm/hooks/use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => gate.current }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The auto-refresh waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('@/app/(app)/monitoring/profiles/machine-profile-results', () => ({ MachineProfileResults: () => null }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: vi.fn() }),
}));
vi.mock('../../mdm/components/mdm-dialog', () => ({
  MdmDialog: ({
    open,
    title,
    children,
    primary,
  }: {
    open: boolean;
    title: string;
    children: ReactNode;
    primary: { label: string; onClick: () => void; disabled?: boolean };
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
        <button type="button" onClick={primary.onClick} disabled={primary.disabled}>
          {primary.label}
        </button>
      </div>
    ) : null,
}));
vi.mock('@/app/components/shared/confirm-dialog', () => ({
  ConfirmDialog: ({ open, title }: { open: boolean; title: string }) =>
    open ? <div role="alertdialog" aria-label={title} /> : null,
}));

import { MdmProfilesTab } from './mdm-profiles-tab';

const NAME = 'NW-LT-011';
const tabDevice = {
  machineId: 'm-1',
  hostname: NAME,
  osType: 'WINDOWS',
  osVersion: 'Windows 11 Pro 24H2',
  status: 'ONLINE',
} as Device;

const kai = {
  id: 'u-1',
  firstName: 'Kai',
  lastName: 'Novak',
  email: 'kai@example.com',
  status: 'ACTIVE',
  image: null,
};
const sentAt = '2026-11-26T18:25:00Z';
const lockedAt = '2026-11-27T09:40:00Z';
const failedAt = '2026-11-26T18:27:00Z';

const lockOf = (fields: Record<string, unknown>) => ({
  state: 'LOCK_PENDING',
  requestedAt: sentAt,
  lockedAt: null,
  failedAt: null,
  error: null,
  requestedByUser: kai,
  ...fields,
});
const wipeOf = (fields: Record<string, unknown>) => ({
  state: 'WIPE_PENDING',
  requestedAt: sentAt,
  wipedAt: null,
  failedAt: null,
  error: null,
  requestedByUser: kai,
  ...fields,
});
const actions = (...available: string[]) =>
  ['LOCK', 'UNLOCK', 'WIPE'].map(action => ({ action, available: available.includes(action) }));

let requests: string[];
let mutations: Array<{ name: string; variables: Variables }>;
let container: HTMLDivElement;
let root: Root;

/**
 * The tab over a fake network: the tab's own MDM (`tab`), the banner's (`banner`), and a wipe's answer (`wiped`).
 * `bannerGate` is awaited before each of the banner's answers; one that rejects fails the request. Returns `reopen`:
 * the tab closed and opened again, and `pageReads`: the device page's own read of the MDM state landing in the store.
 */
async function renderTab({
  tab,
  banner,
  wiped,
  bannerGate,
}: {
  tab: Record<string, unknown> | null;
  banner?: Record<string, unknown>;
  wiped?: Record<string, unknown>;
  bannerGate?: () => Promise<void>;
}) {
  const machine = (mdm: Record<string, unknown> | undefined) => ({
    id: 'device-1',
    machineId: 'm-1',
    mdm: mdm && {
      status: 'ENROLLED',
      notSupportedReason: null,
      enrollmentError: null,
      // The server fills it from the same device record as the tab's own.
      lastCheckInAt: tab?.lastCheckInAt ?? null,
      actions: actions('LOCK', 'WIPE'),
      lock: null,
      wipe: null,
      ...mdm,
    },
  });
  const environment = new Environment({
    network: Network.create(async (request: RequestParameters, variables: Variables) => {
      requests.push(request.name);
      if (request.name === 'useMdmTabBannerQuery') {
        await bannerGate?.();
        return { data: { device: machine(banner) } as never };
      }
      if (request.name === 'wipeDeviceDialogMutation') {
        mutations.push({ name: request.name, variables });
        return { data: { wipeWindowsDevice: machine(wiped) } as never };
      }
      const mdm = { state: 'MANAGED', status: 'ENROLLED', notSupportedReason: null, otherMdmName: null, profiles: [] };
      const answer = tab && { ...mdm, enrolledAt: null, lastCheckInAt: null, ...tab };
      return { data: { device: { id: 'device-1', mdm: answer } } as never };
    }),
    store: new Store(new RecordSource()),
  });
  const open = () =>
    act(() =>
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <RelayEnvironmentProvider environment={environment}>
            <MdmProfilesTab device={tabDevice} />
          </RelayEnvironmentProvider>
        </QueryClientProvider>,
      ),
    );
  open();
  await settle();
  return {
    pageReads: (mdm: Record<string, unknown> | null) =>
      act(async () => {
        const read = machine(mdm ?? undefined);
        environment.commitPayload(createOperationDescriptor(useDeviceMdmMenuQuery, { machineId: 'm-1', list: true }), {
          device: { ...read, mdm: read.mdm ? { otherMdmName: null, ...read.mdm } : null },
        });
      }),
    reopen: () => {
      act(() => root.unmount());
      root = createRoot(container);
      open();
    },
  };
}

async function settle() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
}

function button(label: string): HTMLButtonElement {
  const found = Array.from(document.querySelectorAll('button')).find(each => each.textContent === label);
  if (!found) throw new Error(`no ${label} button`);
  return found;
}

function type(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  stubLayoutApis();
  gate.current = 'on';
  denied.clear();
  requests = [];
  mutations = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it('draws a lock in force with who sent it, and How to Unlock opens its dialog', async () => {
  await renderTab({
    tab: { status: 'LOCKED' },
    banner: {
      status: 'LOCKED',
      actions: actions('UNLOCK', 'WIPE'),
      lock: lockOf({ state: 'LOCKED', lockedAt }),
    },
  });

  const banner = container.querySelector('[role="status"]');
  expect(banner?.textContent).toContain(`Locked · ${formatDateTime(lockedAt)} by Kai Novak`);
  expect(banner?.textContent).toContain(`Commands can't reach ${NAME} until someone types its BitLocker recovery key.`);

  act(() => button('How to Unlock').click());
  expect(document.querySelector(`[role="dialog"][aria-label="How to unlock ${NAME}"]`)).not.toBeNull();
});

// Figma 6158:251110 and 6158:251194: the banner and the enrollment card are the whole tab.
it.each([
  ['Locked', { status: 'LOCKED' }, { status: 'LOCKED', lock: lockOf({ state: 'LOCKED', lockedAt }) }],
  [
    'Wiped',
    { state: 'WIPED', status: 'WIPED' },
    { status: 'WIPED', wipe: wipeOf({ state: 'WIPED', wipedAt: lockedAt }) },
  ],
])(
  'draws a %s PC without its profiles and dates its last check-in, on a switch back too',
  async (label, tab, banner) => {
    const { reopen } = await renderTab({ tab: { ...tab, lastCheckInAt: lockedAt }, banner });
    const expectClosed = () => {
      expect(container.querySelector('[role="status"]')?.textContent).toContain(`${label} · `);
      expect(container.textContent).toContain(`${formatDateTime(lockedAt)}Last MDM check-in`);
      expect(container.textContent).not.toContain('Profiles on this device');
      expect(container.textContent).not.toContain('Manage Profiles');
    };
    expectClosed();

    reopen();
    expectClosed();
  },
);

it.each([
  ['enrolled', {}],
  ['about to be locked', { status: 'LOCK_PENDING', lock: lockOf({}) }],
  ['about to be wiped', { status: 'WIPE_PENDING', wipe: wipeOf({}) }],
])('keeps the profiles and how long ago the check-in was on a PC that is %s', async (_name, banner) => {
  const lastCheckInAt = new Date(Date.now() - 2 * 60_000).toISOString();
  await renderTab({ tab: { lastCheckInAt }, banner });

  expect(container.textContent).toContain('2m agoLast MDM check-in');
  expect(container.textContent).toContain('Profiles on this device');
});

it('dates the check-in that locked the PC when the page reads the lock first', async () => {
  const { pageReads } = await renderTab({
    tab: { status: 'LOCK_PENDING', lastCheckInAt: sentAt },
    banner: { status: 'LOCK_PENDING', lock: lockOf({}) },
  });

  await pageReads({ status: 'LOCKED', lastCheckInAt: lockedAt, lock: lockOf({ state: 'LOCKED', lockedAt }) });

  expect(container.querySelector('[role="status"]')?.textContent).toContain(`Locked · ${formatDateTime(lockedAt)}`);
  expect(container.textContent).toContain(`${formatDateTime(lockedAt)}Last MDM check-in`);
  expect(container.textContent).not.toContain('Profiles on this device');
});

it('stays as it is through a read that came back without the MDM state', async () => {
  const { pageReads } = await renderTab({
    tab: { status: 'LOCKED', lastCheckInAt: lockedAt },
    banner: { status: 'LOCKED', lock: lockOf({ state: 'LOCKED', lockedAt }) },
  });
  const drawn = container.textContent;

  await pageReads(null);

  expect(container.textContent).toBe(drawn);
});

// The page's read has no profiles: the tab that got no answer of its own must not draw from it.
it('says the enrollment is unavailable, and does not fail, when only the page has read the MDM state', async () => {
  const { pageReads } = await renderTab({ tab: null, banner: undefined });
  expect(container.textContent).toContain('Windows MDM enrollment status is unavailable.');

  await pageReads({ status: 'ENROLLED' });

  expect(container.textContent).toContain('Windows MDM enrollment status is unavailable.');
  expect(container.textContent).not.toContain("Couldn't load Windows MDM.");
});

it('keeps the profiles of a locked PC with Windows MDM off', async () => {
  gate.current = 'off';
  await renderTab({ tab: { status: 'LOCKED', lastCheckInAt: new Date(Date.now() - 2 * 60_000).toISOString() } });

  expect(container.textContent).toContain('2m agoLast MDM check-in');
  expect(container.textContent).toContain('Profiles on this device');
});

it('waits for the banner before it draws the tab, so the banner never pushes it down', async () => {
  let answer = () => {};
  await renderTab({
    tab: {},
    banner: { status: 'WIPE_PENDING', wipe: wipeOf({}) },
    bannerGate: () => new Promise(resolve => (answer = resolve)),
  });
  // The loading form: the enrollment card is there, its values are not.
  expect(container.textContent).toContain('Last MDM check-in');
  expect(container.textContent).not.toContain('Windows 11 Pro 24H2');

  answer();
  await settle();
  expect(container.querySelector('[role="status"]')?.textContent).toContain('Wipe sent');
  expect(container.textContent).toContain('Windows 11 Pro 24H2');
});

it('draws the last banner at once when the tab is opened again, and asks for it again', async () => {
  let held = Promise.resolve();
  const { reopen } = await renderTab({
    tab: {},
    banner: { status: 'WIPE_PENDING', wipe: wipeOf({}) },
    bannerGate: () => held,
  });
  expect(container.querySelector('[role="status"]')?.textContent).toContain('Wipe sent');

  held = new Promise(() => {});
  reopen();
  expect(container.querySelector('[role="status"]')?.textContent).toContain('Wipe sent');
  expect(container.textContent).toContain('Windows 11 Pro 24H2');
  expect(requests.filter(name => name === 'useMdmTabBannerQuery')).toHaveLength(2);
});

it('draws the tab without a banner when the banner cannot be read', async () => {
  await renderTab({ tab: {}, bannerGate: () => Promise.reject(new Error('unreachable')) });

  expect(requests).toContain('useMdmTabBannerQuery');
  expect(container.querySelector('[role="status"]')).toBeNull();
  expect(container.textContent).toContain('Windows 11 Pro 24H2');
});

it('sends a refused wipe again from Try Again and shows it sent from the answer, without asking again', async () => {
  await renderTab({
    tab: {},
    banner: {
      actions: actions('LOCK', 'WIPE'),
      wipe: wipeOf({ state: 'FAILED', requestedAt: '2026-11-26T18:00:00Z', failedAt }),
    },
    wiped: { status: 'WIPE_PENDING', actions: actions(), wipe: wipeOf({ requestedAt: sentAt }) },
  });
  expect(container.querySelector('[role="status"]')?.textContent).toContain(
    `Wipe failed · ${formatDateTime(failedAt)}${NAME} wasn't reset and still has its data.`,
  );

  act(() => button('Try Again').click());
  const dialog = document.querySelector(`[role="dialog"][aria-label="Wipe ${NAME}?"]`);
  const input = dialog?.querySelector('input');
  if (!input) throw new Error('no name field');
  act(() => type(input, NAME));
  act(() => button('Wipe Device').click());
  await settle();

  expect(mutations).toEqual([
    { name: 'wipeDeviceDialogMutation', variables: { input: { machineId: 'm-1', confirmation: NAME } } },
  ]);
  expect(container.querySelector('[role="status"]')?.textContent).toContain(
    `Wipe sent · ${formatDateTime(sentAt)} by Kai Novak`,
  );
  expect(requests.filter(name => name === 'useMdmTabBannerQuery')).toHaveLength(1);
});

it('offers Delete Device on a wiped PC', async () => {
  await renderTab({
    tab: { status: 'WIPED' },
    banner: { status: 'WIPED', actions: actions(), wipe: wipeOf({ state: 'WIPED', wipedAt: lockedAt }) },
  });
  expect(container.querySelector('[role="status"]')?.textContent).toContain(
    `Wiped · ${formatDateTime(lockedAt)} by Kai Novak`,
  );

  act(() => button('Delete Device').click());
  expect(document.querySelector('[role="alertdialog"][aria-label="Delete Device"]')).not.toBeNull();
});

it('disables the banner actions with the reason for a role without Manage on Devices', async () => {
  denied.add('DEVICES_MANAGE');
  await renderTab({
    tab: { status: 'WIPED' },
    banner: { status: 'WIPED', actions: actions(), wipe: wipeOf({ state: 'WIPED', wipedAt: lockedAt }) },
  });

  expect(button('Delete Device').disabled).toBe(true);
  act(() => button('Delete Device').click());
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
});

it('draws a failed enrollment as an empty state with the reason Windows gave', async () => {
  await renderTab({
    tab: { state: 'ENROLLMENT_FAILED', status: 'ENROLLMENT_FAILED' },
    banner: { status: 'ENROLLMENT_FAILED', enrollmentError: "it's already managed by another MDM" },
  });

  expect(container.textContent).toContain('MDM enrollment failed');
  expect(container.textContent).toContain(
    `${NAME} couldn't enroll: it's already managed by another MDM. Profiles, disk encryption, Lock and Wipe aren't available.`,
  );
  expect(container.textContent).not.toContain('Profiles on this device');
});

it('asks nothing of it with Windows MDM off: the tab draws as before', async () => {
  gate.current = 'off';
  await renderTab({ tab: { state: 'ENROLLMENT_FAILED', status: 'ENROLLMENT_FAILED' } });

  expect(requests).toEqual(['mdmProfilesTabQuery']);
  expect(container.querySelector('[role="status"]')).toBeNull();
  expect(container.textContent).toContain('Enrollment failed');
  expect(container.textContent).toContain('Profiles on this device');
});

it('holds a failed enrollment in the loading form while the Windows MDM flag is unanswered, never the flag-off tab', async () => {
  gate.current = 'loading';
  await renderTab({ tab: { state: 'ENROLLMENT_FAILED', status: 'ENROLLMENT_FAILED' } });

  expect(requests).toEqual(['mdmProfilesTabQuery']);
  expect(container.textContent).not.toContain('Enrollment failed');
  expect(container.textContent).not.toContain('MDM enrollment failed');
});

it('asks nothing of it for a PC that cannot enroll', async () => {
  await renderTab({ tab: { state: 'NOT_SUPPORTED', status: 'NOT_SUPPORTED', notSupportedReason: 'WINDOWS_SERVER' } });
  expect(requests).toEqual(['mdmProfilesTabQuery']);
});
