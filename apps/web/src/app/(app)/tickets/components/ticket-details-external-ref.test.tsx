/**
 * The "PSA Ticket" row on the ticket's page (CU-17tkuw6hgtc): right under Ticket Number, and when its read fails the page
 * keeps every other row. Over the real page view, core `PageLayout` and read; the page's other reads and parts are mocked.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn } from '@/app/components/shared/column-crumbs.fixtures';

const api = vi.hoisted(() => ({ post: vi.fn() }));
// What the ticket's own read answers: null while it is out.
const page = vi.hoisted(() => ({ ticket: null as object | null }));
vi.mock('@/lib/api-client', async importOriginal => ({ ...(await importOriginal<object>()), apiClient: api }));

const TICKET = {
  id: 'ticket-1',
  title: 'Outlook asks for the password',
  ticketNumber: 1042,
  organizationName: 'Northwind Dental',
  owner: { type: 'ADMIN', userId: 'user-1' },
  createdAt: '2026-12-09T10:14:00Z',
};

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
vi.mock('@/app/hooks/use-safe-back', () => ({
  useSafeBack: () => () => {},
}));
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
vi.mock('@/app/components/subscription-lock/subscription-guard', async importOriginal => ({
  ...(await importOriginal<object>()),
  useSubscriptionOpen: () => true,
}));
vi.mock('@/app/hooks/use-user-status-map', () => ({ useUserStatusMap: () => ({ isUserDeleted: () => false }) }));
vi.mock('@/components/assignments', () => ({ AssignedItemsView: Nothing, useAssignedItems: () => ({}) }));
vi.mock('../hooks/use-ticket-detail', () => ({
  useTicketDetail: () => ({
    ticket: page.ticket,
    isLoading: page.ticket === null,
    isOffline: false,
    error: null,
    refetch: () => {},
  }),
}));
vi.mock('../email/use-ticket-email-side', () => ({
  useTicketEmailSide: () => ({ gate: 'off', rows: { person: [], origin: [] }, reply: {}, chat: {} }),
}));
vi.mock('../hooks/use-ticket-notes', () => ({
  useAddTicketNote: idleMutation,
  useDeleteTicketNote: idleMutation,
  useUpdateTicketNote: idleMutation,
}));
vi.mock('../hooks/use-assign-ticket', () => ({ useAssignTicket: idleMutation }));
vi.mock('../hooks/use-assignee-options', () => ({ useAssigneeOptions: () => ({ options: [] }) }));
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
// The parts of a loaded ticket's page: not drawn in the failed state.
vi.mock('./ticket-composer', () => ({ TicketComposer: Nothing }));
vi.mock('./ticket-notifications-auto-reader', () => ({ TicketNotificationsAutoReader: Nothing }));
vi.mock('./reopen-ticket-modal', () => ({ ReopenTicketModal: Nothing }));
vi.mock('./take-over-ticket-modal', () => ({ TakeOverTicketModal: Nothing }));
vi.mock('./ticket-attachments-section', () => ({ TicketAttachmentsSection: Nothing }));
vi.mock('./ticket-tags-section', () => ({ TicketTagsSection: Nothing }));
vi.mock('./ticket-description', () => ({ TicketDescription: Nothing }));

import { ticketsQueryKeys } from '../utils/query-keys';
import { TicketDetailsView } from './ticket-details-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  api.post.mockReset();
  page.ticket = TICKET;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function openPage(client = new QueryClient()) {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <InColumn>
          <TicketDetailsView ticketId="ticket-1" />
        </InColumn>
      </QueryClientProvider>,
    ),
  );
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

/** Every Ticket Details card on the page (desktop and mobile), as the text of its rows. */
function details(): string {
  return container.textContent ?? '';
}

describe("the PSA Ticket row on a ticket's page", () => {
  it('is right under Ticket Number', async () => {
    api.post.mockResolvedValue({
      ok: true,
      data: { data: { ticket: { id: 'ticket-1', externalRef: { system: 'halo', externalId: '48213', url: null } } } },
    });
    await openPage();
    expect(details()).toContain('Ticket Number1042PSA Tickethalo #48213CustomerNorthwind Dental');
  });

  it('waits for the ticket itself, also when the reference answers first', async () => {
    api.post.mockResolvedValue({
      ok: true,
      data: { data: { ticket: { id: 'ticket-1', externalRef: { system: 'halo', externalId: '48213', url: null } } } },
    });
    page.ticket = null;
    const client = new QueryClient();
    await openPage(client);
    expect(client.getQueryData(ticketsQueryKeys.externalRef('ticket-1'))).toMatchObject({ externalId: '48213' });
    expect(details()).toContain('Ticket Number');
    expect(details()).not.toContain('PSA Ticket');
    page.ticket = TICKET;
    await openPage(client);
    expect(details()).toContain('Ticket Number1042PSA Tickethalo #48213');
  });

  it('is not there when its read fails, and the other rows are', async () => {
    api.post.mockRejectedValue(new Error('Request failed'));
    await openPage();
    const asked = api.post.mock.calls.map(([, body]) => (body as { query: string }).query);
    expect(asked.filter(query => query.includes('externalRef'))).toHaveLength(1);
    expect(details()).toContain('Ticket Number1042CustomerNorthwind Dental');
    expect(details()).not.toContain('PSA Ticket');
  });
});
