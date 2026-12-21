'use no memo';

/**
 * The policy form's "When an Update Goes Wrong": the incident and ticket switches are offered only where incidents are
 * grouped (`incident-groups`), and never before the flags answer.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useForm } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { OsPolicyIncidentFields } from './os-policy-incident-fields';
import { NEW_POLICY_VALUES, type OsPolicyFormValues } from './os-policy-schema';

// vitest runs without the Relay transform: the incident fragment's graphql tag must not run.
vi.mock('react-relay', () => ({ graphql: () => null, readInlineData: (_fragment: unknown, ref: unknown) => ref }));

let container: HTMLDivElement;
let root: Root;

function Form({ values }: { values: Partial<OsPolicyFormValues> }) {
  const form = useForm<OsPolicyFormValues>({ defaultValues: { ...NEW_POLICY_VALUES, ...values } });
  return <OsPolicyIncidentFields control={form.control} disabled={false} />;
}

async function render(values: Partial<OsPolicyFormValues>) {
  await act(async () => {
    root.render(<Form values={values} />);
  });
}

const offersIncident = () => container.textContent?.includes('Create an incident') ?? false;
const offersTicket = () => container.textContent?.includes('Create a ticket') ?? false;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.setState({ flags: {}, isLoaded: false });
});

describe('OsPolicyIncidentFields', () => {
  it('offers the incident and a ticket with it where incidents are grouped', async () => {
    useFeatureFlagsStore.setState({ flags: { [INCIDENT_GROUPS_FLAG]: true }, isLoaded: true });
    await render({ createIncident: true });
    expect(offersIncident()).toBe(true);
    expect(offersTicket()).toBe(true);
  });

  it('offers neither the incident nor the ticket where incidents are not grouped', async () => {
    useFeatureFlagsStore.setState({ flags: { [INCIDENT_GROUPS_FLAG]: false }, isLoaded: true });
    await render({ createIncident: true });
    expect(offersIncident()).toBe(false);
    expect(offersTicket()).toBe(false);
  });

  it('offers neither before the flags answer', async () => {
    useFeatureFlagsStore.setState({ flags: {}, isLoaded: false });
    await render({ createIncident: true });
    expect(offersIncident()).toBe(false);
    expect(offersTicket()).toBe(false);
  });

  it('offers no ticket without an incident', async () => {
    useFeatureFlagsStore.setState({ flags: { [INCIDENT_GROUPS_FLAG]: true }, isLoaded: true });
    await render({ createIncident: false });
    expect(offersIncident()).toBe(true);
    expect(offersTicket()).toBe(false);
  });
});
