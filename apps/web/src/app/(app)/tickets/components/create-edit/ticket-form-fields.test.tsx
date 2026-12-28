'use no memo';
/**
 * Edit Ticket on a ticket the Fae form created (17tkuw6hrej): its customer, device and status are the form's own and
 * stay locked, while the requester can still be set.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useForm } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { useTempAttachments } from '../../hooks/use-temp-attachments';
import type { CreateTicketFormData } from '../../types/create-ticket.types';
import type { Ticket } from '../../types/ticket.types';
import { TicketFormFields } from './ticket-form-fields';

interface FieldProps {
  placeholder?: string;
  disabled?: boolean;
}

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<object>()),
  graphql: () => ({}),
  useLazyLoadQuery: () => ({ profiles: { edges: [] } }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  Autocomplete: ({ placeholder, disabled }: FieldProps) => <input placeholder={placeholder} disabled={disabled} />,
  FileUpload: () => null,
}));
vi.mock('@/app/components/shared/lazy-markdown', () => ({ lazyMarkdownEditor: () => () => null }));
vi.mock('@/components/assignments', () => ({ AssignmentsField: () => null }));
vi.mock('./ticket-tags-manager', () => ({ TicketTagsManager: () => null }));
vi.mock('../../hooks/use-assignee-options', () => ({ useAssigneeOptions: () => ({ options: [], isLoading: false }) }));
vi.mock('../../hooks/use-ticket-options', () => ({
  useDeviceOptions: () => ({ options: [], isLoading: false }),
  useOrganizationOptions: () => ({ options: [], isLoading: false }),
}));
vi.mock('../../statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({ data: undefined, isLoading: false }),
}));
vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => 'on',
}));
vi.mock('../../requester/use-ticket-requester', () => ({
  useTicketRequester: () => ({
    data: { requesterPerson: null },
    dataUpdatedAt: Number.POSITIVE_INFINITY,
    isPending: false,
    isPaused: false,
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  }),
}));
const TICKET = { id: 't-1', organizationId: 'org-nw', deviceId: null, creationSource: 'FAE_FORM' } as unknown as Ticket;

function Form() {
  const form = useForm<CreateTicketFormData>({ defaultValues: { title: 'Printer', organizationId: 'org-nw' } });
  return (
    <TicketFormFields
      form={form}
      tempAttachments={{ files: [] } as unknown as ReturnType<typeof useTempAttachments>}
      isFaeForm
      isEditMode
      ticketLoaded
      ticket={TICKET}
    />
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const isDisabled = (placeholder: string) =>
  container.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)?.disabled;

describe('TicketFormFields on a Fae form ticket', () => {
  it('locks the customer, the device and the status, and leaves the requester open', () => {
    act(() => root.render(<Form />));

    expect(isDisabled('Select Customer')).toBe(true);
    expect(isDisabled('Select Device')).toBe(true);
    expect(isDisabled('Select Status')).toBe(true);
    expect(isDisabled('Search people at this customer')).toBe(false);
  });
});
