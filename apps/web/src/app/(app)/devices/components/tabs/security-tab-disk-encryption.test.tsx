/**
 * The Security tab's encryption section on a Windows PC while Windows MDM is on: the MDM Disk Encryption card replaces
 * the device's own encryption row (never both), and its Show reveals the recovery key in its dialog. Off Windows, with
 * the flag off, or for a PC MDM does not manage, the row stays and nothing is asked. The page's own read of the MDM
 * state (`useDeviceMdmMenuQuery`) moves the same record under the card. Show needs Manage on Devices (RBAC): without
 * it, it is disabled with the reason.
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import {
  createOperationDescriptor,
  Environment,
  Network,
  Observable,
  RecordSource,
  type RequestParameters,
  Store,
} from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useDeviceMdmMenuQuery from '@/__generated__/useDeviceMdmMenuQuery.graphql';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import type { Device } from '../../types/device.types';

// Vitest runs no Relay Babel transform: the tags resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const artifacts: Record<string, unknown> = {
    useDiskEncryptionCardQuery: (await import('@/__generated__/useDiskEncryptionCardQuery.graphql')).default,
    recoveryKeyDialogRevealMutation: (await import('@/__generated__/recoveryKeyDialogRevealMutation.graphql')).default,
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

const { gate, toast, denied } = vi.hoisted(() => ({
  gate: { current: 'on' as FeatureFlagGate },
  toast: vi.fn(),
  denied: new Set<string>(),
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('../../mdm/hooks/use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => gate.current }));
vi.mock('@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate', () => ({
  useWindowsMdmProfilesGate: () => 'on',
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('../../mdm/components/mdm-dialog', () => ({
  MdmDialog: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    ) : null,
}));

import { SecurityTab } from './security-tab';

// The lib measures text for truncation tooltips; jsdom has no ResizeObserver.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

window.matchMedia ??= ((query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const KEY = '123456-234567-345678-456789-567890-678901-789012-890123';

const encryption = (overrides: Record<string, unknown> = {}) => ({
  state: 'ENCRYPTED',
  bitLockerOn: true,
  error: null,
  drive: null,
  protectors: [],
  keyProtectorId: '3F2A9C1D-7B44-4E1A-9D0C-2B8E61F05A77',
  recoveryKeyStored: true,
  recoveryKeyStoredAt: '2026-11-20T17:02:00Z',
  recoveryKeyLastViewedAt: null,
  recoveryKeyLastViewedBy: null,
  ...overrides,
});

function machine(diskEncryption: Record<string, unknown>, machineId = 'machine-7') {
  return {
    id: `node-${machineId}`,
    machineId,
    mdm: {
      status: 'ENROLLED',
      actions: [{ action: 'VIEW_RECOVERY_KEY', available: diskEncryption.recoveryKeyStored === true }],
      wipe: null,
      diskEncryption,
    },
  };
}

const device = (osType: string, machineId = 'machine-7') =>
  ({
    id: `node-${machineId}`,
    machineId,
    hostname: 'NW-LT-007',
    osType,
    organization: 'Summit Law',
    disk_encryption_enabled: false,
  }) as unknown as Device;

let container: HTMLDivElement;
let root: Root;
let environment: Environment;
let requests: RequestParameters[];
/** The answers in flight: a test lands one with `land`. */
let pending: Array<{ name: string; land: (data: unknown) => void }>;

function createEnvironment(answer: ReturnType<typeof machine> | null, { hold = false, holdAfterFirst = false } = {}) {
  requests = [];
  pending = [];
  environment = new Environment({
    network: Network.create(request => {
      requests.push(request);
      if (request.name === 'recoveryKeyDialogRevealMutation' || (holdAfterFirst && requests.length > 1)) {
        return Observable.create(sink => {
          pending.push({
            name: request.name,
            land: data => {
              sink.next({ data } as never);
              sink.complete();
            },
          });
        });
      }
      if (hold) return Observable.create(() => undefined);
      return Observable.from({ data: { device: answer } });
    }),
    store: new Store(new RecordSource()),
  });
}

async function render(target: Device) {
  await act(async () => {
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <SecurityTab device={target} />
      </RelayEnvironmentProvider>,
    );
  });
}

/** The device page's own read of the MDM state landing in the store: `mdm` null came back without it. */
async function pageReads(status: string | null) {
  const mdm = status && {
    status,
    notSupportedReason: null,
    otherMdmName: null,
    enrollmentError: null,
    lastCheckInAt: null,
    actions: [],
    lock: null,
    wipe: null,
  };
  await act(async () => {
    environment.commitPayload(
      createOperationDescriptor(useDeviceMdmMenuQuery, { machineId: 'machine-7', list: true }),
      { device: { id: 'node-machine-7', machineId: 'machine-7', mdm } },
    );
  });
}

const text = () => container.textContent ?? '';
const showButton = () =>
  [...container.querySelectorAll('button')].find(button => button.textContent === 'Show') as HTMLButtonElement;

beforeEach(() => {
  gate.current = 'on';
  denied.clear();
  toast.mockReset();
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('SecurityTab disk encryption on a Windows PC in MDM', () => {
  it('replaces the device’s own encryption row with the MDM card', async () => {
    createEnvironment(machine(encryption()));
    await render(device('WINDOWS'));

    expect(requests.map(request => request.name)).toEqual(['useDiskEncryptionCardQuery']);
    expect(text()).toContain('Disk Encryption');
    expect(text()).toContain('3F2A9C1D-7B44-4E1A-9D0C-2B8E61F05A77');
    expect(text()).toContain('Required by');
    expect(container.querySelector('a[href="/monitoring/profiles/disk-encryption"]')?.textContent).toBe(
      'Disk encryption',
    );
    expect(text()).not.toContain('Not Encrypted');
    expect(container.querySelectorAll('h3')[0]?.textContent).toBe('Encryption');
  });

  it('keeps the card when the page’s own read comes back without the MDM state', async () => {
    createEnvironment(machine(encryption()));
    await render(device('WINDOWS'));
    const drawn = text();

    await pageReads(null);

    expect(text()).toBe(drawn);
  });

  // The page's read has no encryption: a card drawn from it would say nothing was reported.
  it('keeps the device’s own row when only the page has read the MDM state', async () => {
    createEnvironment({ ...machine(encryption()), mdm: null } as never);
    await render(device('WINDOWS'));
    expect(text()).toContain('Not Encrypted');

    await pageReads('ENROLLED');

    expect(text()).toContain('Not Encrypted');
    expect(text()).not.toContain('Required by');
  });

  it('draws the card in its loading form until the answer lands', async () => {
    createEnvironment(null, { hold: true });
    await render(device('WINDOWS'));

    expect(text()).toContain('Required by');
    expect(text()).not.toContain('Not Encrypted');
    expect(text()).not.toContain('Encrypted');
  });

  it('reveals the key in its dialog from Show', async () => {
    createEnvironment(machine(encryption()));
    await render(device('WINDOWS'));

    await act(async () => showButton().click());
    expect(requests.at(-1)?.name).toBe('recoveryKeyDialogRevealMutation');
    expect(showButton().disabled).toBe(true);

    await act(async () =>
      pending[0]?.land({
        revealRecoveryKey: {
          key: KEY,
          keyProtectorId: '3F2A9C1D-7B44-4E1A-9D0C-2B8E61F05A77',
          drive: 'C:',
          storedAt: '2026-11-20T17:02:00Z',
        },
      }),
    );

    expect(container.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('BitLocker recovery key');
    expect(text()).toContain(KEY);
    // Its Last viewed is this view: the card is read again.
    expect(requests.map(request => request.name)).toEqual([
      'useDiskEncryptionCardQuery',
      'recoveryKeyDialogRevealMutation',
      'useDiskEncryptionCardQuery',
    ]);
  });

  it('disables Show with the reason for a role without Manage on Devices', async () => {
    denied.add('DEVICES_MANAGE');
    createEnvironment(machine(encryption()));
    await render(device('WINDOWS'));

    expect(showButton().disabled).toBe(true);
    await act(async () => showButton().click());
    expect(requests.map(request => request.name)).toEqual(['useDiskEncryptionCardQuery']);
    expect(showButton().closest('span[tabindex="0"]')).not.toBeNull();
  });

  it('reads the card again on every visit, drawing the last answer until the new one lands', async () => {
    createEnvironment(machine(encryption()), { holdAfterFirst: true });
    await render(device('WINDOWS'));
    act(() => root.unmount());
    root = createRoot(container);
    await render(device('WINDOWS'));

    expect(requests.map(request => request.name)).toEqual(['useDiskEncryptionCardQuery', 'useDiskEncryptionCardQuery']);
    expect(text()).toContain('3F2A9C1D-7B44-4E1A-9D0C-2B8E61F05A77');

    await act(async () =>
      pending[0]?.land({ device: machine(encryption({ state: 'FAILED', error: 'No TPM found' })) }),
    );
    expect(text()).toContain('No TPM found');
  });

  it('never shows a key on the device the page moved to before it landed', async () => {
    createEnvironment(machine(encryption()));
    await render(device('WINDOWS'));
    await act(async () => showButton().click());

    await render(device('WINDOWS', 'machine-8'));
    await act(async () =>
      pending[0]?.land({
        revealRecoveryKey: { key: KEY, keyProtectorId: null, drive: 'C:', storedAt: '2026-11-20T17:02:00Z' },
      }),
    );

    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(text()).not.toContain(KEY);
  });

  it('puts the failure above the card', async () => {
    createEnvironment(machine(encryption({ state: 'FAILED', error: 'No TPM found', recoveryKeyStored: false })));
    await render(device('WINDOWS'));

    expect(text()).toContain("BitLocker couldn't start");
    expect(text()).toContain('No TPM found');
    expect(showButton()).toBeUndefined();
  });

  it('keeps the device’s own row for a PC MDM does not manage', async () => {
    createEnvironment(machine(encryption({ state: 'NOT_MANAGED', recoveryKeyStored: false })));
    await render(device('WINDOWS'));

    expect(text()).toContain('Not Encrypted');
    expect(text()).not.toContain('Required by');
  });

  it('asks nothing off Windows or with the flag off', async () => {
    createEnvironment(machine(encryption()));
    await render(device('MACOS'));
    expect(requests).toEqual([]);
    expect(text()).toContain('Not Encrypted');

    gate.current = 'off';
    await render(device('WINDOWS'));
    expect(requests).toEqual([]);
    expect(text()).toContain('Not Encrypted');
  });
});
