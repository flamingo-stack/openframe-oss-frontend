/**
 * The New Ticket page opened by Create Ticket on an incident (CU-17tkuw6fcge): the incident's group reaches the form
 * from the URL, and Save waits while the group's devices load, so a quick click cannot create the ticket without them.
 */

import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '@/lib/routes';
import { CreateEditTicketPage } from './create-edit-ticket-page';

const page = vi.hoisted(() => ({
  search: new URLSearchParams(),
  formOptions: [] as unknown[],
  isLoadingIncidentDevices: false,
  isLoadingAccess: false,
}));

vi.mock('next/navigation', () => ({ useSearchParams: () => page.search }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => vi.fn() }));
vi.mock('./ticket-form-fields', () => ({ TicketFormFields: () => null }));
vi.mock('../../hooks/use-create-ticket-form', () => ({
  useCreateTicketForm: (options: unknown) => {
    page.formOptions.push(options);
    return {
      form: {},
      ticket: undefined,
      isEditMode: false,
      isLoadingTicket: false,
      ticketLoaded: false,
      isLoadingIncidentDevices: page.isLoadingIncidentDevices,
      isLoadingAccess: page.isLoadingAccess,
      isSubmitting: false,
      handleSave: vi.fn(),
      tempAttachments: {},
      isFaeForm: false,
    };
  },
}));

interface Action {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  PageLayout: ({ actions, children }: { actions: Action[]; children: ReactNode }) => (
    <>
      {actions.map(action => (
        <button key={action.label} type="button" disabled={action.disabled} onClick={action.onClick}>
          {action.label}
        </button>
      ))}
      {children}
    </>
  ),
  LoadingWhen: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  page.formOptions = [];
  page.isLoadingIncidentDevices = false;
  page.isLoadingAccess = false;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function open(href: string) {
  page.search = new URL(href, 'http://localhost').searchParams;
  act(() => root.render(<CreateEditTicketPage />));
}

const saveButton = () =>
  [...container.querySelectorAll('button')].find(button => button.textContent === 'Save Ticket') ?? null;

const FROM_GROUP = routes.tickets.new({ title: 'Disk space low', insightId: 'i-1', insightGroupId: 'group-1' });

describe('New Ticket page from an incident group', () => {
  it("hands the form the incident's group from the URL", () => {
    open(FROM_GROUP);

    expect(page.formOptions.at(-1)).toEqual({
      ticketId: null,
      prefill: expect.objectContaining({ insightId: 'i-1', insightGroupId: 'group-1' }),
    });
  });

  it("keeps Save disabled while the incident's devices load", () => {
    page.isLoadingIncidentDevices = true;
    open(FROM_GROUP);
    expect(saveButton()?.disabled).toBe(true);

    page.isLoadingIncidentDevices = false;
    open(FROM_GROUP);
    expect(saveButton()?.disabled).toBe(false);
  });
});

it('keeps Save disabled until it is known whether the ticket needs a customer (RBAC customer scope)', () => {
  page.isLoadingAccess = true;
  open(routes.tickets.new());
  expect(saveButton()?.disabled).toBe(true);

  page.isLoadingAccess = false;
  open(routes.tickets.new());
  expect(saveButton()?.disabled).toBe(false);
});
