/**
 * The Fleet-fed tabs on a Mac below Fleet's minimum with no live Fleet (`sources.fleet === 'skipped-unsupported'`):
 * the section will never fill there, so each says the macOS version is unsupported instead of "still deploying".
 * Hardware, OS and Security have their own test files; this one covers the tabs that only gained the placeholder.
 * Every Fleet-fed tab also says who can see it when the person's role may not read Fleet (`'skipped-no-access'`).
 */
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Device, DeviceDataSources } from '../../types/device.types';

// Both are read over Relay, which vitest does not compile; these devices have neither.
vi.mock('./os-tab-updates', () => ({ OsTabUpdates: () => null }));
vi.mock('../../mdm/hooks/use-disk-encryption-card', () => ({
  useDiskEncryptionCard: () => ({ card: null, dialogs: null }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
import { HardwareTab } from './hardware-tab';
import { NetworkTab } from './network-tab';
import { OsTab } from './os-tab';
import { PoliciesTab } from './policies-tab';
import { SecurityTab } from './security-tab';
import { TabAdminOnlyEmptyState } from './tab-admin-only-empty-state';
import { TabUnsupportedEmptyState } from './tab-unsupported-empty-state';
import { UsersTab } from './users-tab';

// The lib measures text for truncation tooltips; jsdom has no ResizeObserver.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

// The lib reads the breakpoint for per-width line counts; jsdom has no matchMedia.
window.matchMedia ??= ((query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const deviceWith = (fleet: DeviceDataSources['fleet']) => ({ id: 'd1', machineId: 'm1', sources: { fleet } }) as Device;

const TABS: [string, (device: Device) => ReactNode][] = [
  ['Network', device => <NetworkTab device={device} />],
  ['Users', device => <UsersTab device={device} />],
];

describe.each(TABS)('%s tab', (_name, renderTab) => {
  it('says the macOS version is unsupported when Fleet does not run on it', () => {
    act(() => root.render(renderTab(deviceWith('skipped-unsupported'))));

    expect(container.textContent).toContain('Not available on this macOS version');
    expect(container.textContent).not.toContain('finishes deploying');
  });

  it('keeps the deploying copy while a supported Fleet is still installing', () => {
    act(() => root.render(renderTab(deviceWith('skipped-pending'))));

    expect(container.textContent).toContain('finishes deploying');
    expect(container.textContent).not.toContain('Not available on this macOS version');
  });
});

const FLEET_TABS: [string, (device: Device) => ReactNode][] = [
  ...TABS,
  ['Hardware', device => <HardwareTab device={device} />],
  ['OS', device => <OsTab device={device} />],
  ['Security', device => <SecurityTab device={device} />],
  ['Policies', device => <PoliciesTab device={device} />],
];

describe.each(FLEET_TABS)('%s tab for a role that may not read Fleet', (_name, renderTab) => {
  it('says only the Owner and Admins can see it, not that the device is deploying or empty', () => {
    act(() => root.render(renderTab(deviceWith('skipped-no-access'))));

    expect(container.textContent).toContain('Owner and Admins only');
    expect(container.textContent).not.toContain('finishes deploying');
    expect(container.textContent).not.toContain('Not available on this macOS version');
  });
});

describe('TabAdminOnlyEmptyState', () => {
  it('says who can see the section and where it comes from', () => {
    act(() => root.render(<TabAdminOnlyEmptyState icon={null} />));

    expect(container.textContent).toContain('Owner and Admins only');
    expect(container.textContent).toContain('only the Owner and Admins can read for now');
  });
});

describe('TabUnsupportedEmptyState', () => {
  it('says why the section is empty and how it fills', () => {
    act(() => root.render(<TabUnsupportedEmptyState icon={null} />));

    expect(container.textContent).toContain('Not available on this macOS version');
    expect(container.textContent).toContain('Upgrade macOS and Fleet installs automatically.');
  });
});
