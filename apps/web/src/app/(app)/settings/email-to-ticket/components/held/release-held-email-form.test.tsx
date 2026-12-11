'use no memo';

/**
 * Create Ticket from a held email: who the requester is when the email has no sender address (QA MINOR 13), and the
 * suggested person who came without a customer.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeldEmailReason } from '@/generated/schema-enums';
import type { HeldEmailRow } from './held-email-row';

const options = vi.hoisted(() => ({ customers: [] as unknown[], requesters: [] as unknown[] }));

interface PickerProps {
  label: string;
  options: { value: string; label: string }[];
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
  error?: string;
}

// The pickers as plain selects: what they offer, what is picked and what they say are the form's.
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  Autocomplete: ({ label, options: offered, value, onChange, disabled, error }: PickerProps) => (
    <label>
      {label}
      <select value={value ?? ''} disabled={disabled} onChange={event => onChange(event.target.value || null)}>
        <option value="" />
        {offered.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && <span role="alert">{error}</span>}
    </label>
  ),
}));
// The `graphql` tag needs the Relay transform, which vitest lacks.
vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: vi.fn(), useMutation: () => [vi.fn(), false] }));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({ options: options.customers, isLoading: false }),
}));
vi.mock('./use-requester-options', () => ({
  useRequesterOptions: () => ({ options: options.requesters, isLoading: false, error: undefined }),
}));

import { ReleaseHeldEmailForm } from './release-held-email-form';

const ACME = { value: 'acme', label: 'Acme' };
const GLOBEX = { value: 'globex', label: 'Globex' };
const KAI = { value: 'kai', label: 'Kai Moss' };
const ALEX = { accountId: 'alex', displayName: 'Alex Lee', email: 'alex@acme.test' };
const REQUESTER_MISSING = 'Pick the requester: no sender address was found in the email.';

const FROM_ALEX: HeldEmailRow = {
  id: 'held-1',
  subject: 'Printer is down',
  reason: HeldEmailReason.UNKNOWN_SENDER,
  senderAddress: 'alex@acme.test',
};
const NO_SENDER: HeldEmailRow = { ...FROM_ALEX, senderAddress: null };

const onRelease = vi.fn();
let container: HTMLDivElement;
let root: Root;

const show = (email: HeldEmailRow) =>
  act(async () =>
    root.render(<ReleaseHeldEmailForm email={email} onClose={vi.fn()} onRelease={onRelease} releasing={false} />),
  );
const picker = (label: string) =>
  [...container.querySelectorAll('label')]
    .find(element => element.textContent?.startsWith(label))
    ?.querySelector('select') as HTMLSelectElement;
const offered = (label: string) => [...picker(label).options].map(option => option.value).filter(Boolean);
const pick = (label: string, value: string) =>
  act(async () => {
    picker(label).value = value;
    picker(label).dispatchEvent(new Event('change', { bubbles: true }));
  });
const submit = () =>
  act(async () => {
    container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });

beforeEach(() => {
  options.customers = [ACME, GLOBEX];
  options.requesters = [KAI];
  onRelease.mockReset().mockResolvedValue(null);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('a held email with no sender address', () => {
  it('asks for the requester before anything is sent', async () => {
    await show(NO_SENDER);
    expect(container.textContent).toContain('No sender address. The ticket takes');
    expect(container.textContent).not.toContain('From .');
    expect(container.textContent).not.toContain('Requester (optional)');

    await pick('Customer', 'acme');
    await submit();

    expect(onRelease).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(REQUESTER_MISSING);

    await pick('Requester', 'kai');
    await submit();

    expect(onRelease).toHaveBeenCalledWith({
      heldEmailId: 'held-1',
      organizationId: 'acme',
      requesterAccountId: 'kai',
    });
  });

  it('is not asked of an email that names its sender', async () => {
    await show(FROM_ALEX);
    expect(container.textContent).toContain('From alex@acme.test. The ticket takes');
    expect(container.textContent).toContain('Requester (optional)');

    await pick('Customer', 'acme');
    await submit();

    expect(onRelease).toHaveBeenCalledWith({
      heldEmailId: 'held-1',
      organizationId: 'acme',
      requesterAccountId: null,
    });
  });
});

it('calls an empty subject no subject', async () => {
  await show({ ...FROM_ALEX, subject: '' });
  expect(container.textContent).toContain('(no subject)');
});

describe('the suggested person', () => {
  it('without a customer is picked already, stays when the customer is picked, and is sent', async () => {
    await show({ ...FROM_ALEX, reason: HeldEmailReason.NO_CUSTOMER, suggestedPerson: { ...ALEX, organization: null } });
    expect(picker('Requester').value).toBe('alex');

    await pick('Customer', 'acme');
    expect(picker('Requester').value).toBe('alex');
    await submit();

    expect(onRelease).toHaveBeenCalledWith({
      heldEmailId: 'held-1',
      organizationId: 'acme',
      requesterAccountId: 'alex',
    });
  });

  it('without a customer is still offered after the field was cleared or another person picked', async () => {
    await show({ ...FROM_ALEX, reason: HeldEmailReason.NO_CUSTOMER, suggestedPerson: { ...ALEX, organization: null } });
    await pick('Customer', 'acme');
    await pick('Requester', '');
    await pick('Customer', 'globex');
    expect(picker('Requester').value).toBe('');
    expect(offered('Requester')).toEqual(['alex', 'kai']);

    await pick('Requester', 'kai');
    expect(offered('Requester')).toEqual(['alex', 'kai']);
    await pick('Customer', 'acme');
    expect(picker('Requester').value).toBe('');
  });

  it('with a customer is picked with it, and cleared when another customer is picked', async () => {
    await show({ ...FROM_ALEX, suggestedPerson: { ...ALEX, organization: { id: 'acme', name: 'Acme' } } });
    expect(picker('Customer').value).toBe('acme');
    expect(picker('Requester').value).toBe('alex');

    await pick('Customer', 'globex');

    expect(picker('Requester').value).toBe('');
    expect(offered('Requester')).toEqual(['kai']);
  });
});
