/**
 * A ticket's page for a role without Manage on Tickets (RBAC, CU-17tkuw6b73x): the page stays readable, and each change
 * on it is drawn disabled with the reason: Edit, Archive and Unarchive in the header, the status, the assignee picker,
 * the notes, the composer, attachments and tags, the direct-chat offer, and the client chat's ask and
 * suggestion cards. Track Time needs Manage on Time entries instead, and the assignee picker View on Users and roles as
 * well. Over the real page view, with the reads mocked.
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
/** Who wrote the email the ticket came from, when they matched nobody. */
const email = vi.hoisted(() => ({ unmatchedSender: undefined as string | undefined }));
// What the role lacks, and what each part of the page was given.
const access = vi.hoisted(() => ({ missing: new Set<string>() }));
const seen = vi.hoisted(() => ({
  composer: undefined as Requirement | undefined,
  attachments: undefined as Requirement | undefined,
  tags: undefined as Requirement | undefined,
  addContact: undefined as { senderAddress: string; requires: Requirement } | null | undefined,
  chatReadOnly: undefined as boolean | undefined,
  // Whether each read of the assistant's settings was let out.
  assistantReads: [] as boolean[],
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
  usePermissionGate: (permission: string) => (access.missing.has(permission) ? 'denied' : 'allowed'),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/tickets/dialog',
  useSearchParams: () => new URLSearchParams('id=ticket-1'),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
// The shell's time tracker, with no timer running: without one the page can't tell, and keeps Track Time disabled.
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async importOriginal => ({
  ...(await importOriginal<object>()),
  useOptionalTimeTracker: () => ({ status: 'ready' }),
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
  useOrganizationClientAiConfig: (_id: string, { enabled = true }: { enabled?: boolean } = {}) => {
    seen.assistantReads.push(enabled);
    return { config: null };
  },
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-client-view', () => ({
  useClientView: (_id: string | null, { enabled = true }: { enabled?: boolean } = {}) => {
    seen.assistantReads.push(enabled);
    return { view: null };
  },
}));
vi.mock('@/app/(app)/devices/hooks/use-device-details', () => ({
  useDeviceDetails: () => ({ deviceDetails: null, isLoading: false }),
}));
vi.mock('@/app/(app)/devices/hooks/use-device-actions-menu', () => ({ useDeviceActionsMenu: () => ({ items: {} }) }));
vi.mock('@/app/(app)/devices/mdm/hooks/use-device-mdm-menu', () => ({ useLiveDeviceMdmSource: () => null }));
vi.mock('@/app/hooks/use-user-status-map', () => ({ useUserStatusMap: () => ({ isUserDeleted: () => false }) }));
vi.mock('@/components/assignments', () => ({ AssignedItemsView: Nothing, useAssignedItems: () => ({}) }));
vi.mock('../hooks/use-ticket-detail', () => ({ useTicketDetail: () => record.current }));
vi.mock('../email/use-ticket-email-side', () => ({
  useTicketEmailSide: () => ({ gate: 'off', unmatchedSender: email.unmatchedSender, rows: { person: [], origin: [] } }),
}));
vi.mock('../hooks/use-ticket-notes', () => ({
  useAddTicketNote: idleMutation,
  useDeleteTicketNote: idleMutation,
  useUpdateTicketNote: idleMutation,
}));
vi.mock('../hooks/use-assign-ticket', () => ({ useAssignTicket: idleMutation }));
vi.mock('../hooks/use-assignee-options', () => ({
  useAssigneeOptions: () => ({
    options: [],
    isLoading: false,
    requires: { met: !access.missing.has('USERS_AND_ROLES_VIEW'), reason: 'Needs USERS_AND_ROLES_VIEW' },
    me: access.missing.has('USERS_AND_ROLES_VIEW') ? { value: 'user-me', label: 'Sam Doe' } : null,
  }),
}));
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
  TicketRequesterSection: ({ addContact }: { addContact: typeof seen.addContact }) => {
    seen.addContact = addContact;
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

import { useAuthStore } from '@/stores';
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
  statusId: 'status-tech',
  statusName: 'Tech Required',
  availableTransitions: [{ id: 'status-done', name: 'Resolved', color: '#5ea62e' }],
  notes: [
    {
      id: 'note-1',
      content: 'Rebooted twice',
      authorId: 'user-1',
      authorName: 'Maya Chen',
      createdAt: '2026-12-20T10:00:00Z',
    },
  ],
};
/** The same ticket closed: its header menu holds Archive, or Unarchive once it is archived. */
const RESOLVED = { ...TICKET, statusKind: 'RESOLVED', statusId: 'status-done', statusName: 'Resolved' };
const ARCHIVED = { ...TICKET, statusKind: 'ARCHIVED', statusId: 'status-archived', statusName: 'Archived' };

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
  email.unmatchedSender = undefined;
  Object.assign(seen, { composer: undefined, attachments: undefined, tags: undefined, addContact: undefined });
  seen.chatReadOnly = undefined;
  seen.assistantReads = [];
  record.current = { ...record.current, ticket: TICKET, isLoading: false };
  // The note's author: its Edit and Delete are drawn.
  useAuthStore.setState({ user: { id: 'user-1' } } as never);
  noHistory();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useAuthStore.setState({ user: null } as never);
  vi.unstubAllGlobals();
});

function render(ticket: object = TICKET) {
  record.current = { ...record.current, ticket };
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

/** The page draws its columns and header for every width at once, so a control is there more than once. */
function buttons(name: string) {
  return Array.from(container.querySelectorAll('button')).filter(
    button => button.getAttribute('aria-label') === name || button.textContent === name,
  );
}

/** How every copy of a button is drawn. A reason is read from the focusable box around a disabled button. */
function drawn(name: string): string {
  const states = buttons(name).map(button => {
    if (!button.disabled) return 'open';
    return button.closest('span[tabindex="0"]') ? 'disabled with the reason' : 'disabled';
  });
  return [...new Set(states)].join(' and ') || 'not drawn';
}

/** The rows of the menus the buttons `trigger` open, by label, each with whether it is disabled. */
function menuRows(trigger: string): Record<string, boolean> {
  const rows: Record<string, boolean> = {};
  for (const button of buttons(trigger)) {
    act(() => {
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
    });
    for (const row of document.querySelectorAll('[role="menuitem"]')) {
      const label = row.textContent?.replace('Needs TICKETS_MANAGE', ' (reason)') ?? '';
      rows[label] = row.getAttribute('aria-disabled') === 'true';
    }
    act(() => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
  }
  return rows;
}

describe('Add Contact under an unknown requester', () => {
  it('is offered with the address of a sender who matched nobody, and needs Manage on Tickets', () => {
    email.unmatchedSender = 'm.ortiz@northwind.co';
    render();
    expect(seen.addContact).toMatchObject({ senderAddress: 'm.ortiz@northwind.co', requires: { met: true } });

    access.missing.add('TICKETS_MANAGE');
    render();
    expect(seen.addContact?.requires).toEqual({ met: false, reason: 'Needs TICKETS_MANAGE' });
  });

  it('is not offered with no such sender, nor on an archived ticket', () => {
    render();
    expect(seen.addContact).toBeNull();

    email.unmatchedSender = 'm.ortiz@northwind.co';
    render(ARCHIVED);
    expect(seen.addContact).toBeNull();
  });
});

describe("the assistant's settings on a ticket (RBAC)", () => {
  const CUSTOMER_TICKET = { ...TICKET, organizationId: 'org-1' };

  it('are not asked for without View on Settings', () => {
    access.missing = new Set(['SETTINGS_VIEW']);
    render(CUSTOMER_TICKET);
    expect(seen.assistantReads.length).toBeGreaterThan(0);
    expect(seen.assistantReads).not.toContain(true);
  });

  it("are read with it: the customer's and the tenant's", () => {
    render(CUSTOMER_TICKET);
    expect(seen.assistantReads.length).toBeGreaterThan(0);
    expect(seen.assistantReads).not.toContain(false);
  });
});

describe('a ticket for a role without Manage on Tickets (RBAC)', () => {
  it('draws every change disabled with the reason, and the client chat read-only', () => {
    access.missing = new Set(['TICKETS_MANAGE']);
    render();
    const unmet = { met: false, reason: 'Needs TICKETS_MANAGE' };
    expect(seen.composer).toEqual(unmet);
    expect(seen.attachments).toEqual(unmet);
    expect(seen.tags).toEqual(unmet);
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
    expect(seen.chatReadOnly).toBe(false);
    expect(container.querySelector('fieldset[disabled]')).toBeNull();
    expect(directChatButtons().length).toBeGreaterThan(0);
    for (const button of directChatButtons()) expect(button.disabled).toBe(false);
  });

  it('disables Edit Ticket, the status and the notes, and leaves Track Time open', () => {
    access.missing = new Set(['TICKETS_MANAGE']);
    render();
    expect(drawn('Edit Ticket')).toBe('disabled with the reason');
    expect(drawn('Track Time')).toBe('open');
    // The phone's header: the same actions in one menu.
    expect(menuRows('More actions')).toEqual({ 'Edit Ticket (reason)': true, 'Track Time': false });
    // A locked status is a plain tag, with no menu to change it.
    expect(drawn('Change status')).toBe('not drawn');
    const status = Array.from(container.querySelectorAll('span.cursor-not-allowed')).find(
      element => element.textContent === 'Tech Required',
    );
    // React hears a focus as the bubbling `focusin`: the tooltip opens at once.
    act(() => {
      status?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Needs TICKETS_MANAGE');
    expect(container.textContent).toContain('Rebooted twice');
    expect(drawn('Add Note')).toBe('disabled with the reason');
    expect(menuRows('Note actions')).toEqual({ 'Edit (reason)': true, 'Delete (reason)': true });
  });

  it('disables only Track Time without Manage on Time entries', () => {
    access.missing = new Set(['TIME_ENTRIES_MANAGE']);
    render();
    expect(drawn('Track Time')).toBe('disabled with the reason');
    expect(drawn('Edit Ticket')).toBe('open');
    expect(drawn('Change status')).toBe('open');
    expect(drawn('Add Note')).toBe('open');
    expect(menuRows('Note actions')).toEqual({ Edit: false, Delete: false });
  });

  it('disables nothing without View on Users and roles, and names the assignee beside their picker', () => {
    access.missing = new Set(['USERS_AND_ROLES_VIEW']);
    render();
    expect(container.querySelector('fieldset[disabled]')).toBeNull();
    const pickers = [...container.querySelectorAll('button[aria-label="Change assignee"]')];
    expect(pickers.length).toBeGreaterThan(0);
    for (const picker of pickers) expect(picker.parentElement?.textContent).toContain('Maya Chen');
    expect(drawn('Edit Ticket')).toBe('open');
    expect(drawn('Change status')).toBe('open');
  });

  it.each([
    ['Archive Ticket', RESOLVED],
    ['Unarchive Ticket', ARCHIVED],
  ])('disables %s in the header menu', (label, ticket) => {
    render(ticket);
    expect(menuRows('Actions')).toMatchObject({ [label]: false });
    access.missing = new Set(['TICKETS_MANAGE']);
    render(ticket);
    expect(menuRows('Actions')).toMatchObject({ [`${label} (reason)`]: true });
  });
});
