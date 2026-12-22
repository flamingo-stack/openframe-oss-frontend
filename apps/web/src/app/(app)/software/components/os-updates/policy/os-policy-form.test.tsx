'use no memo';

/**
 * The policy form on a stored policy: Delete Policy only asks (it must not save the form), Save saves once, and a
 * restart deadline the form does not offer (set by Mingo or the API) is shown and saved as stored.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storedPolicy } from './os-policy-fixture';
import { OsPolicyForm } from './os-policy-form';
import { toFormValues } from './os-policy-stored-fields';

const save = vi.hoisted(() => vi.fn());

// vitest runs without the Relay transform: the graphql tags must not run.
vi.mock('react-relay', () => ({ graphql: () => null, readInlineData: (_fragment: unknown, ref: unknown) => ref }));
vi.mock('./use-save-os-policy', () => ({
  useSaveOsPolicy: () => ({ save, saving: false, leaving: false, conflict: null }),
}));
vi.mock('./use-delete-os-policy', () => ({
  useDeleteOsPolicy: () => ({ remove: vi.fn(), deleting: false, leaving: false }),
}));
vi.mock('@/app/(app)/monitoring/profiles/profile-ticket-fields', () => ({ ProfileTicketFields: () => null }));
vi.mock('./os-policy-scope-fields', () => ({ OsPolicyScopeFields: () => null }));
vi.mock('./os-policy-device-picker', () => ({ OsPolicyDevicePicker: () => null }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => vi.fn() }));

let container: HTMLDivElement;
let root: Root;

async function render(overrides: Parameters<typeof storedPolicy>[0] = {}) {
  const policy = storedPolicy(overrides);
  await act(async () => {
    root.render(
      <OsPolicyForm policyId={policy.id} initialValues={toFormValues(policy)} initialMachineIds={policy.machineIds} />,
    );
  });
}

async function click(label: string) {
  const button = [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
  if (!button) throw new Error(`no button ${label}`);
  await act(async () => button.click());
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  save.mockClear();
});

describe('OsPolicyForm', () => {
  it('asks before deleting and saves nothing', async () => {
    await render();
    await click('Delete Policy');
    expect(document.body.textContent).toContain('Delete Workstations?');
    expect(save).not.toHaveBeenCalled();
  });

  it('saves once', async () => {
    await render();
    await click('Save');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('shows and saves a deadline and a countdown it does not offer', async () => {
    await render({ restartDeadlineSeconds: 172800, restartCountdownSeconds: 120 });
    expect(container.textContent).toContain('2 days after the first ask');
    expect(container.textContent).toContain('2 minutes');
    await click('Save');
    expect(save.mock.calls[0]?.[0]).toMatchObject({ restartDeadline: '172800', countdown: '120' });
  });
});
