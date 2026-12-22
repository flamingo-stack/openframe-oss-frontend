/**
 * A ticket's page for a role without Manage on Tickets (RBAC, CU-17tkuw6b73x): the page stays readable, and each change
 * on it is drawn disabled with the reason: the assignee picker, the composer, the requester, attachments and tags, the
 * direct-chat offer, and the client chat's ask and suggestion cards. Over the real page view, with the reads mocked.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn } from '@/app/components/shared/column-crumbs.fixtures';
import { noHistory } from '@/lib/history-entries.fixtures';

type Requirement = { met: boolean; reason: string };

const record = vi.hoisted(() => ({
  current: {
    ticket: null as unknown,
    isLoading: false,
    isOffline: false,
    error: null as Error | null,
    refetch: () => {},
  },
}));
// What the role lacks, and what each part of the page was given.
const access = vi.hoisted(() => ({ missing: new Set<string>() }));
const seen = vi.hoisted(() => ({
  composer: undefined as Requirement | undefined,
  attachments: undefined as Requirement | undefined,
  tags: undefined as Requirement | undefined,
  requester: undefined as Requirement | undefined,
  chatReadOnly: undefined as boolean | undefined,
}));

function Nothing() {
  return null;
}

function idleMutation() {
  return { isPending: false, mutate: () => {} };
}

vi.mock('@/app/hooks/use-permission-gate', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePermissionRequirement: (permission: string) => ({
    met: !access.missing.has(permission),
    reason: `Needs ${permission}`,
  }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/tickets/dialog',
  useSearchParams: () => new URLSearchParams('id=ticket-1'),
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
  useTicketClientChat: ({ readOnly }: { readOnly?: boolean }) => {
    seen.chatReadOnly = readOnly;
    return { messages: [], streamingPhase: 'idle', hasMoreMessages: false, actions: {} };
  },
}));
vi.mock('../requester/ticket-requester-section', () => ({
  TicketRequesterSection: ({ requires }: { requires?: Requirement }) => {
    seen.requester = requires;
    return null;
  },
}));
vi.mock('./ticket-composer', () => ({
  TicketComposer: ({ requires }: { requires?: Requirement }) => {
    seen.composer = requires;
    return null;
  },
}));
vi.mock('./ticket-attachments-section', () => ({
  TicketAttachmentsSection: ({ requires }: { requires?: Requirement }) => {
    seen.attachments = requires;
    return null;
  },
}));
vi.mock('./ticket-tags-section', () => ({
  TicketTagsSection: ({ requires }: { requires?: Requirement }) => {
    seen.tags = requires;
    return null;
  },
}));
vi.mock('./ticket-notifications-auto-reader', () => ({ TicketNotificationsAutoReader: Nothing }));
vi.mock('./reopen-ticket-modal', () => ({ ReopenTicketModal: Nothing }));
vi.mock('./take-over-ticket-modal', () => ({ TakeOverTicketModal: Nothing }));
vi.mock('./ticket-description', () => ({ TicketDescription: Nothing }));

import { TicketDetailsView } from './ticket-details-view';

const TICKET = {
  id: 'ticket-1',
  title: 'Printer is offline',
  ticketNumber: 7,
  statusKind: 'TECH_REQUIRED',
  // A client's ticket with no description: the desktop column is its client chat, composer and direct-chat offer.
  owner: { type: 'CLIENT', machineId: 'machine-1', machine: { organizationId: 'org-1' } },
  assignedTo: 'user-1',
  assignedName: 'Maya Chen',
};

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
  access.missing = new Set();
  Object.assign(seen, { composer: undefined, attachments: undefined, tags: undefined, requester: undefined });
  seen.chatReadOnly = undefined;
  record.current = { ...record.current, ticket: TICKET, isLoading: false };
  noHistory();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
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

function directChatButtons() {
  return Array.from(container.querySelectorAll('button')).filter(b => b.textContent?.includes('Start Direct Chat'));
}

describe('a ticket for a role without Manage on Tickets (RBAC)', () => {
  it('draws every change disabled with the reason, and the client chat read-only', () => {
    access.missing = new Set(['TICKETS_MANAGE']);
    render();
    const unmet = { met: false, reason: 'Needs TICKETS_MANAGE' };
    expect(seen.composer).toEqual(unmet);
    expect(seen.attachments).toEqual(unmet);
    expect(seen.tags).toEqual(unmet);
    expect(seen.requester).toEqual(unmet);
    expect(seen.chatReadOnly).toBe(true);
    expect(container.querySelector('fieldset[disabled]')).not.toBeNull();
    expect(directChatButtons().length).toBeGreaterThan(0);
    for (const button of directChatButtons()) expect(button.disabled).toBe(true);
  });

  it('leaves every change open with Manage on Tickets, whatever Time entries lacks', () => {
    access.missing = new Set(['TIME_ENTRIES_MANAGE']);
    render();
    expect(seen.composer?.met).toBe(true);
    expect(seen.attachments?.met).toBe(true);
    expect(seen.tags?.met).toBe(true);
    expect(seen.requester?.met).toBe(true);
    expect(seen.chatReadOnly).toBe(false);
    expect(container.querySelector('fieldset[disabled]')).toBeNull();
    expect(directChatButtons().length).toBeGreaterThan(0);
    for (const button of directChatButtons()) expect(button.disabled).toBe(false);
  });
});
