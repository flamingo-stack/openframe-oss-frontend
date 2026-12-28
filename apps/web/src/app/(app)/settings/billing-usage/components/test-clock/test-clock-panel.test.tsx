import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestClockPanel } from './test-clock-panel';

const provisioning = vi.hoisted(() => ({
  current: { status: null as { state: string; message: string } | null, failed: false, restart: () => undefined },
}));

vi.mock('react-relay', () => ({ graphql: () => ({}), useLazyLoadQuery: () => ({ testClockTime: null }) }));
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlag: () => true }));
vi.mock('./use-billing-provisioning-status', () => ({ useBillingProvisioningStatus: () => provisioning.current }));
vi.mock('./use-test-clock', () => ({
  useAdvanceTestClock: () => ({ mutate: vi.fn(), isPending: false }),
  useResetTestClock: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('./use-seed-test-usage', () => ({ useSeedTestUsage: () => ({ mutate: vi.fn(), isPending: false }) }));

let container: HTMLDivElement;
let root: Root;

function render() {
  act(() => root.render(<TestClockPanel onClockChanged={vi.fn()} />));
}

/** The provisioning line, found by its label: present from the first frame, so its answer moves nothing. */
function provisioningLine(): string | null {
  const line = [...container.querySelectorAll('p')].find(p => p.textContent?.startsWith('Provisioning:'));
  return line ? line.textContent : null;
}

describe('TestClockPanel provisioning line', () => {
  beforeEach(() => {
    provisioning.current = { status: null, failed: false, restart: () => undefined };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('holds its place before the first answer', () => {
    render();

    expect(provisioningLine()).toBe('Provisioning: ');
  });

  it('states the answer in the same line', () => {
    provisioning.current = {
      ...provisioning.current,
      status: { state: 'READY', message: 'Billing is fully provisioned.' },
    };
    render();

    expect(provisioningLine()).toBe('Provisioning: Billing is fully provisioned.');
  });

  it('says the state is unknown when every poll failed', () => {
    provisioning.current = { ...provisioning.current, failed: true };
    render();

    expect(provisioningLine()).toBe('Provisioning: unknown');
  });
});
