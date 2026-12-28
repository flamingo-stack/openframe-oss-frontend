/**
 * The Monitoring onboarding step sends nothing to Fleet without a query: Fleet answers a blank one with a 400, so
 * "Add Policy" stops at the form and says what is missing. And it reads nothing from Fleet for a person the Fleet proxy
 * refuses (the Owner and Admins only, RBAC): they get the reason and Mark as Complete; Add Policy needs Manage on
 * Monitoring.
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';

const mocks = vi.hoisted(() => ({ createPolicy: vi.fn(), toast: vi.fn(), usePolicies: vi.fn() }));
/** The access answers (RBAC): the Fleet role gate, and the permissions the role lacks. */
const access = vi.hoisted(() => ({ fleet: 'allowed' as 'allowed' | 'denied' | 'loading', denied: new Set<string>() }));

vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAdminRoleGate: () => access.fleet,
  usePermissionRequirement: (permission: string) => ({
    met: !access.denied.has(permission),
    reason: `Needs ${permission}`,
  }),
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: mocks.toast }),
}));

// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/onboarding',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('../../monitoring/hooks/use-policies', () => ({
  usePolicies: () => {
    mocks.usePolicies();
    return { createPolicy: mocks.createPolicy, isCreating: false };
  },
}));
vi.mock('../../monitoring/policy/hooks/use-policy-devices', () => ({
  usePolicyDevices: () => ({ devices: [], isLoading: false }),
}));
vi.mock('../../monitoring/policy/hooks/use-policy-hosts', () => ({
  useReplacePolicyHosts: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/app/components/shared/device-selector/device-picker', () => ({
  DEVICE_PICKER_TABLE_KEY: { onboardingPolicy: 'onboarding-policy' },
  DevicePicker: () => null,
}));
// The SQL editor stands in as a textarea: the step only reads its value and onChange.
vi.mock('../../scripts/shared/components/script-editor', () => ({
  ScriptEditor: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea aria-label="Query" value={value} onChange={event => onChange(event.target.value)} />
  ),
}));

import { MONITORING_STEP_REFUSED, MonitoringStep } from './monitoring-step';

const settle = async () => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
};

function typeInto(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function found<T>(element: T | null | undefined, what: string): T {
  if (!element) throw new Error(`${what} is not rendered`);
  return element;
}

async function addPolicy(container: HTMLElement, { name, query }: { name: string; query: string }) {
  typeInto(found(container.querySelector<HTMLInputElement>('input[placeholder="Enter Policy Name"]'), 'Name'), name);
  typeInto(found(container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Query"]'), 'Query'), query);
  const button = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Add Policy'));
  act(() => found(button, 'Add Policy').click());
  await settle();
}

describe('MonitoringStep', () => {
  beforeEach(() => {
    mocks.createPolicy.mockReset();
    mocks.toast.mockReset();
    mocks.usePolicies.mockReset();
    access.fleet = 'allowed';
    access.denied.clear();
  });
  afterEach(unmountAll);

  it.each([
    ['empty', ''],
    ['whitespace-only', '  \n '],
  ])('stops the form when the query is %s', async (_, query) => {
    const { container } = mount(<MonitoringStep />);

    await addPolicy(container, { name: 'Disk space', query });

    expect(mocks.createPolicy).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Cannot add policy yet', description: 'Please enter a query' }),
    );
  });

  it('creates the policy once there is a query', async () => {
    const { container } = mount(<MonitoringStep />);

    await addPolicy(container, { name: 'Disk space', query: 'SELECT 1;' });

    expect(mocks.toast).not.toHaveBeenCalled();
    expect(mocks.createPolicy).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Disk space', query: 'SELECT 1;' }),
      expect.anything(),
    );
  });

  it('reads nothing from Fleet for a person the Fleet proxy refuses, and still lets them complete the step', () => {
    access.fleet = 'denied';
    const onComplete = vi.fn();
    const { container } = mount(<MonitoringStep onComplete={onComplete} />);

    expect(mocks.usePolicies).not.toHaveBeenCalled();
    expect(container.querySelector('input[placeholder="Enter Policy Name"]')).toBeNull();
    expect(container.textContent).toContain(MONITORING_STEP_REFUSED);
    const complete = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Mark as Complete'));
    act(() => found(complete, 'Mark as Complete').click());
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('reads nothing from Fleet while access is read, and draws only the introduction', () => {
    access.fleet = 'loading';
    const { container } = mount(<MonitoringStep onComplete={vi.fn()} />);

    expect(mocks.usePolicies).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Policies are rule sets');
    expect(container.textContent).not.toContain(MONITORING_STEP_REFUSED);
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });

  it('draws Add Policy disabled with the reason without Manage on Monitoring, and creates nothing', async () => {
    access.denied.add('MONITORING_MANAGE');
    const { container } = mount(<MonitoringStep />);

    const button = found(
      [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Add Policy')),
      'Add Policy',
    );
    expect(button.disabled).toBe(true);
    await addPolicy(container, { name: 'Disk space', query: 'SELECT 1;' });
    expect(mocks.createPolicy).not.toHaveBeenCalled();
  });
});
