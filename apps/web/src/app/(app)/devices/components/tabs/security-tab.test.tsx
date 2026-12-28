/**
 * The Security tab's agent cards on a Mac below Fleet's minimum: Orbit is installed there but never starts, so its
 * status says Not supported (as the Tools tab does), never Active. And the whole tab of a PC wiped through MDM, whose
 * readings are about the Windows the wipe erased (Figma 6158:253144).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MdmStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import type { MdmMenuSource } from '../../mdm/utils/mdm-presentation';
import type { Device } from '../../types/device.types';

// The MDM disk encryption card is read over Relay (security-tab-disk-encryption.test.tsx); these devices have none.
vi.mock('../../mdm/hooks/use-disk-encryption-card', () => ({
  useDiskEncryptionCard: () => ({ card: null, dialogs: null }),
}));

import { SecurityTab } from './security-tab';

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

const withOrbit = {
  id: 'd1',
  machineId: 'm1',
  installedAgents: [
    { id: 'a1', machineId: 'm1', agentType: 'fleetmdm-agent', version: '4.70.0', createdAt: '', updatedAt: '' },
  ],
} as unknown as Device;

function orbitCard(): string {
  const text = container.textContent ?? '';
  return text.slice(text.indexOf('Orbit'));
}

describe('SecurityTab agent cards', () => {
  it('marks Orbit Not supported on an OS below the Fleet minimum', () => {
    act(() =>
      root.render(
        <SecurityTab
          device={{
            ...withOrbit,
            unsupportedTools: [{ toolType: 'FLEET_MDM', minOsVersion: '13.0', osVersion: '11.7.10' }],
          }}
        />,
      ),
    );

    expect(orbitCard()).toContain('4.70.0');
    expect(orbitCard()).toContain('Not supported');
    expect(orbitCard()).not.toContain('Active');
  });

  it('keeps Orbit Active otherwise', () => {
    act(() => root.render(<SecurityTab device={{ ...withOrbit, unsupportedTools: [] }} />));

    expect(orbitCard()).toContain('Active');
    expect(orbitCard()).not.toContain('Not supported');
  });
});

describe('SecurityTab on a wiped PC', () => {
  const windowsPc = {
    ...withOrbit,
    osType: 'WINDOWS',
    osquery_version: '5.12.0',
    failingPoliciesCount: 3,
    totalIssuesCount: 7,
  } as unknown as Device;
  const mdm = (status: string): MdmMenuSource => ({ status, notSupportedReason: null, actions: [] });

  const text = () => container.textContent ?? '';

  it('shows no status and no counts, and keeps the versions', () => {
    act(() => root.render(<SecurityTab device={windowsPc} mdm={mdm(MdmStatus.WIPED)} />));

    expect(text()).not.toContain('Active');
    expect(text().split(`Status${EMPTY_VALUE}`)).toHaveLength(3);
    expect(text()).toContain(`Failing Policies${EMPTY_VALUE}`);
    expect(text()).toContain(`Total Issues${EMPTY_VALUE}`);
    expect(text()).toContain('5.12.0');
    expect(text()).toContain('4.70.0');
  });

  // With Windows MDM off the page reads no MDM state, so the tab gets null.
  it.each<[string, MdmMenuSource | null | undefined]>([
    ['enrolled', mdm(MdmStatus.ENROLLED)],
    ['locked', mdm(MdmStatus.LOCKED)],
    ['about to be wiped', mdm(MdmStatus.WIPE_PENDING)],
    ['not read, or Windows MDM is off', null],
  ])('keeps the readings of a PC that is %s', (_name, source) => {
    act(() => root.render(<SecurityTab device={windowsPc} mdm={source} />));

    expect(text().split('StatusActive')).toHaveLength(3);
    expect(text()).toContain('Failing Policies3');
    expect(text()).toContain('Total Issues7');
  });
});
