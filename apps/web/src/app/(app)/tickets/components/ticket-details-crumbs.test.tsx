/**
 * A ticket's header breadcrumbs (CU-17tkuw6gf7m): Tickets / <customer> / <ticket> for a ticket opened over its
 * customer's page, so a technician going through one customer's tickets is one click from that customer's list; from
 * anywhere else Tickets / <ticket> (CU-17tkuw6gty9). Over the real page view and the real core `PageLayout`, with the
 * reads mocked. And the header's Track Time, which follows the time tracker.
 */

import { stepsBackToCrumb } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { historyOf, noHistory } from '@/lib/history-entries.fixtures';
import { routes } from '@/lib/routes';

const record = vi.hoisted(() => ({
  current: {
    ticket: null as unknown,
    isLoading: false,
    isOffline: false,
    error: null as Error | null,
    refetch: () => {},
  },
}));

/** The time tracker the page is under; `null` when the timer could not be read (`TimeTrackerHostProvider`). */
const timeTracker = vi.hoisted(() => ({ current: null as { status: string } | null }));

function Nothing() {
  return null;
}

function idleMutation() {
  return { isPending: false, mutate: () => {} };
}

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/tickets/dialog',
  useSearchParams: () => new URLSearchParams('id=ticket-1'),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async importOriginal => ({
  ...(await importOriginal<object>()),
  useOptionalTimeTracker: () => timeTracker.current,
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
// Tests run without the Relay compiler's transform: a `graphql` tag the page's modules hold is an object here, and the
// page's one Relay hook (start a timer) is idle.
vi.mock('react-relay', () => ({ graphql: () => ({}), useMutation: () => [() => {}, false] }));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => undefined }));
vi.mock('@/app/(app)/mingo/attachments/use-sent-chat-files', () => ({ useSentChatFiles: () => ({}) }));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-supported-models', () => ({
  getProviderModelLabel: () => '',
  useSupportedModels: () => ({ modelsByProvider: {} }),
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-organization-ai-config', () => ({
  useOrganizationClientAiConfig: () => ({ config: null }),
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-client-view', () => ({ useClientView: () => ({ view: null }) }));
vi.mock('@/app/(app)/devices/hooks/use-device-details', () => ({
  useDeviceDetails: () => ({ deviceDetails: null, isLoading: false }),
}));
vi.mock('@/app/(app)/devices/hooks/use-device-actions-menu', () => ({ useDeviceActionsMenu: () => ({ items: {} }) }));
vi.mock('@/app/(app)/devices/mdm/hooks/use-device-mdm-menu', () => ({ useLiveDeviceMdmSource: () => null }));
vi.mock('@/app/hooks/use-user-status-map', () => ({ useUserStatusMap: () => ({ isUserDeleted: () => false }) }));
vi.mock('@/components/assignments', () => ({ AssignedItemsView: Nothing, useAssignedItems: () => ({}) }));
vi.mock('../hooks/use-ticket-detail', () => ({ useTicketDetail: () => record.current }));
vi.mock('../email/use-ticket-email-side', () => ({
  useTicketEmailSide: () => ({ gate: 'off', rows: { person: [], origin: [] } }),
}));
vi.mock('../hooks/use-ticket-notes', () => ({
  useAddTicketNote: idleMutation,
  useDeleteTicketNote: idleMutation,
  useUpdateTicketNote: idleMutation,
}));
vi.mock('../hooks/use-assign-ticket', () => ({ useAssignTicket: idleMutation }));
vi.mock('../hooks/use-assignee-options', () => ({ useAssigneeOptions: () => ({ options: [], isLoading: false }) }));
vi.mock('../hooks/use-direct-chat', () => ({
  useDirectChat: () => ({ isDirectMode: false, isStartingDirectChat: false, startDirectChat: () => {} }),
}));
vi.mock('../hooks/use-transition-ticket', () => ({ useTransitionTicket: idleMutation }));
vi.mock('../statuses/hooks/use-ticket-statuses-query', () => ({ useTicketStatusesQuery: () => ({ data: undefined }) }));
vi.mock('../hooks/use-ticket-client-chat', () => ({
  useTicketClientChat: () => ({
    messages: [],
    streamingPhase: 'idle',
    hasMoreMessages: false,
    currentProvider: null,
    currentModelLabel: null,
  }),
}));
// Below the header: not what is under test, and their modules read the network.
vi.mock('./ticket-composer', () => ({ TicketComposer: Nothing }));
vi.mock('./ticket-notifications-auto-reader', () => ({ TicketNotificationsAutoReader: Nothing }));
vi.mock('./reopen-ticket-modal', () => ({ ReopenTicketModal: Nothing }));
vi.mock('./take-over-ticket-modal', () => ({ TakeOverTicketModal: Nothing }));
vi.mock('./ticket-attachments-section', () => ({ TicketAttachmentsSection: Nothing }));
vi.mock('./ticket-tags-section', () => ({ TicketTagsSection: Nothing }));
vi.mock('./ticket-description', () => ({ TicketDescription: Nothing }));

import { TicketDetailsView } from './ticket-details-view';

const TICKET = {
  id: 'ticket-1',
  title: 'Printer is offline',
  ticketNumber: 7,
  statusKind: 'TECH_REQUIRED',
  owner: { type: 'ADMIN' },
};
const CUSTOMER = { organizationId: 'org-1', organizationName: 'Acme' };
const TICKET_PAGE = '/tickets/dialog/?id=ticket-1';
const TICKETS_TAB = '/customers/details/?id=org-1&tab=tickets';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  record.current = { ...record.current, ticket: null, isLoading: false };
  historyOf(TICKETS_TAB, TICKET_PAGE);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  noHistory();
  vi.unstubAllGlobals();
});

function render() {
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <InColumn>
          <TicketDetailsView ticketId="ticket-1" />
        </InColumn>
      </QueryClientProvider>,
    ),
  );
}

describe("a ticket's header breadcrumbs (CU-17tkuw6gf7m)", () => {
  it("opened from the customer's page: the customer above the ticket, linking to its Tickets tab", () => {
    record.current.ticket = { ...TICKET, ...CUSTOMER };
    render();
    expect(readCrumbs(container)).toEqual({
      title: 'Printer is offline',
      titleLoading: false,
      parents: [{ label: 'Acme', href: routes.customers.details('org-1', { tab: 'tickets' }) }],
    });
  });

  it.each([
    ['the Tickets list', ['/customers/details/?id=org-1', '/tickets/?search=printer', TICKET_PAGE]],
    ["another customer's page", ['/customers/details/?id=org-2&tab=tickets', TICKET_PAGE]],
    ['a device', ['/devices/details/?id=machine-1&tab=tickets', TICKET_PAGE]],
    ['a direct link', [TICKET_PAGE]],
  ])('opened from %s: no customer (CU-17tkuw6gty9)', (_name, pages) => {
    historyOf(...pages);
    record.current.ticket = { ...TICKET, ...CUSTOMER };
    render();
    expect(readCrumbs(container)).toEqual({ title: 'Printer is offline', titleLoading: false, parents: [] });
  });

  it('a browser that does not list its history: the customer, wherever the ticket was opened from', () => {
    noHistory();
    record.current.ticket = { ...TICKET, ...CUSTOMER };
    render();
    expect(readCrumbs(container)?.parents).toEqual([
      { label: 'Acme', href: routes.customers.details('org-1', { tab: 'tickets' }) },
    ]);
  });

  it("the customer is a bar while the ticket is read, only over a customer's page", () => {
    record.current.isLoading = true;
    render();
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: routes.customers.list(), loading: true }]);
  });

  it('no bar while a ticket opened from the Tickets list is read', () => {
    historyOf('/tickets/', TICKET_PAGE);
    record.current.isLoading = true;
    render();
    expect(readCrumbs(container)?.parents).toEqual([]);
  });

  it('a ticket with no customer has no level of its own for one', () => {
    record.current.ticket = TICKET;
    render();
    expect(readCrumbs(container)).toEqual({ title: 'Printer is offline', titleLoading: false, parents: [] });
  });

  it("a customer whose name did not come with the ticket has no level, not its device's organization id", () => {
    record.current.ticket = {
      ...TICKET,
      organizationId: 'org-1',
      owner: { type: 'CLIENT', machineId: 'machine-1', machine: { organizationId: 'org-1' } },
    };
    render();
    expect(readCrumbs(container)?.parents).toEqual([]);
  });

  it("finds the customer's Tickets tab the ticket was opened from, its search and filters with it", () => {
    record.current.ticket = { ...TICKET, ...CUSTOMER };
    render();
    const customer = readCrumbs(container)?.parents[0]?.href ?? '';
    const base = 'https://tenant.example/';
    const stepsFrom = (...pages: string[]) => {
      const entries = pages.map(page => ({ url: new URL(page, base).href }));
      return stepsBackToCrumb(customer, entries, entries.length - 1, base);
    };
    const tab = '/customers/details/?id=org-1&tab=tickets&ticketsSearch=printer&ticketsType=INCIDENT';
    const ticket = '/tickets/dialog/?id=ticket-1';
    expect(stepsFrom(tab, ticket)).toBe(1);
    // A tab change on the ticket's own page is the same page.
    expect(stepsFrom(tab, ticket, `${ticket}&tab=chat`)).toBe(2);
    // Opened from elsewhere, the crumb opens the customer's Tickets tab.
    expect(stepsFrom('/tickets/?search=printer', ticket)).toBeNull();
    expect(stepsFrom('/customers/details/?id=org-2&tab=tickets', ticket)).toBeNull();
  });
});

describe("a ticket's Track Time (CU-17tkuw6h97f)", () => {
  it.each([
    ['no timer running', { status: 'ready' }, false],
    ['a timer running', { status: 'tracking' }, true],
    ['the timer not read', null, true],
  ])('with %s', (_name, tracker, disabled) => {
    timeTracker.current = tracker;
    record.current.ticket = TICKET;
    render();
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Track Time"]');
    expect(button?.disabled).toBe(disabled);
  });
});
