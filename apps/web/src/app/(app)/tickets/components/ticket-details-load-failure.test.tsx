/**
 * A ticket's page whose ticket failed to load or is not there (CU-17tkuw6egnj): the error card under "Ticket", so the
 * column's header keeps the section as a link back to the list and draws the page's crumb after it. Over the real page
 * view and the real core `PageLayout`; every read and every part the failed state does not draw is mocked.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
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

/** Every fallback a `useSafeBack` on the page was given: where its Back goes when nothing is behind. */
const safeBack = vi.hoisted(() => ({ fallbacks: [] as string[] }));

function Nothing() {
  return null;
}

function idleMutation() {
  return { isPending: false, mutate: () => {} };
}

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/tickets/dialog',
  useSearchParams: () => new URLSearchParams('id=missing'),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({
  useSafeBack: (fallback: string) => {
    safeBack.fallbacks.push(fallback);
    return () => {};
  },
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
vi.mock('@/app/(app)/devices/mdm/hooks/use-device-mdm-menu', () => ({ useDeviceMdmSource: () => ({ source: null }) }));
vi.mock('@/app/hooks/use-user-status-map', () => ({ useUserStatusMap: () => ({ isUserDeleted: () => false }) }));
vi.mock('@/components/assignments', () => ({ AssignedItemsView: Nothing, useAssignedItems: () => ({}) }));
vi.mock('../hooks/use-ticket-detail', () => ({ useTicketDetail: () => record.current }));
vi.mock('../email/use-ticket-email-side', () => ({ useTicketEmailSide: () => ({ gate: 'off' }) }));
vi.mock('../hooks/use-ticket-notes', () => ({
  useAddTicketNote: idleMutation,
  useDeleteTicketNote: idleMutation,
  useUpdateTicketNote: idleMutation,
}));
vi.mock('../hooks/use-assign-ticket', () => ({ useAssignTicket: idleMutation }));
vi.mock('../hooks/use-assignee-options', () => ({ useAssigneeOptions: () => ({}) }));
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

import { TicketDetailsView } from './ticket-details-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  safeBack.fallbacks = [];
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(view: ReactNode) {
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <InColumn>{view}</InColumn>
      </QueryClientProvider>,
    ),
  );
}

describe("a ticket's page that failed to load (CU-17tkuw6egnj)", () => {
  it('the error under "Ticket": the header keeps the section and its crumb, Back to the tickets', () => {
    record.current = { ...record.current, ticket: null, isOffline: false, error: new Error('Request failed') };
    render(<TicketDetailsView ticketId="missing" />);
    expect(readCrumbs(container)).toEqual({ title: 'Ticket', titleLoading: false, parents: [] });
    expect(container.textContent).toContain("Couldn't load this ticket.");
    expect(new Set(safeBack.fallbacks)).toEqual(new Set([routes.tickets.list]));
  });

  it('a ticket that is not there: "Ticket not found" under "Ticket"', () => {
    record.current = { ...record.current, ticket: null, isOffline: false, error: null };
    render(<TicketDetailsView ticketId="missing" />);
    expect(readCrumbs(container)).toEqual({ title: 'Ticket', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Ticket not found');
    expect(new Set(safeBack.fallbacks)).toEqual(new Set([routes.tickets.list]));
  });
});
