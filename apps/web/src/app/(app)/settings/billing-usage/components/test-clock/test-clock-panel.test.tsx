import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { TestClockPanel } from './test-clock-panel';

const provisioning = vi.hoisted(() => ({
  current: { status: null as { state: string; message: string } | null, failed: false, restart: () => undefined },
}));

// Who may change billing, over the real gates.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
const VIEW_ONLY = everythingBut('BILLING_MANAGE');
const roles = (enabled: boolean) =>
  act(() =>
    useFeatureFlagsStore.getState().setFlags([
      { name: 'roles', enabled },
      { name: 'test-clock', enabled: true },
    ]),
  );
const read = vi.hoisted(() => vi.fn(() => ({ testClockTime: null })));
vi.mock('react-relay', () => ({ graphql: () => ({}), useLazyLoadQuery: read }));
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
    person.me = everythingBut();
    roles(true);
    provisioning.current = { status: null, failed: false, restart: () => undefined };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    useFeatureFlagsStore.getState().reset();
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

  // The backend asks for Billing Manage even to read the clock.
  it.each([
    ['without Billing Manage', VIEW_ONLY],
    ['while the role is not known', null],
  ])('is not drawn and reads nothing %s', (_when, me) => {
    read.mockClear();
    person.me = me;
    render();

    expect(container.childElementCount).toBe(0);
    expect(read).not.toHaveBeenCalled();
  });

  it('is drawn with roles off, whatever the role', () => {
    person.me = VIEW_ONLY;
    roles(false);
    render();

    expect(provisioningLine()).not.toBeNull();
  });
});
