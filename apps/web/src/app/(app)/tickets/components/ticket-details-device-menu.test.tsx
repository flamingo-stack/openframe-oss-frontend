/**
 * The device menu of a ticket's page on a PC MDM locked or wiped: the agent still reads as online there, so the page
 * tells the menu why the remote commands are greyed, as the devices table does, and takes the reason back once the PC
 * is unlocked with the page open. What the menu does with the reason is `use-device-actions-menu.test.tsx`'s. Over the real page view, with the reads mocked.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InColumn } from '@/app/components/shared/column-crumbs.fixtures';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { MdmStatus } from '@/generated/schema-enums';
import type { FeatureFlagGate } from '@/lib/feature-flags';

const { TICKET, gate, pc, seen, person } = vi.hoisted(() => ({
  TICKET: {
    id: 'ticket-1',
    title: 'Printer is offline',
    ticketNumber: 7,
    statusKind: 'TECH_REQUIRED',
    owner: { type: 'ADMIN' },
    deviceId: 'machine-7',
  },
  gate: { current: 'on' as FeatureFlagGate },
  pc: { osType: 'WINDOWS', mdmStatus: null as string | null },
  seen: { commandsBlockedReason: undefined as string | null | undefined },
  person: { me: null } as TestPerson,
}));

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
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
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
  useDeviceDetails: () => ({
    deviceDetails: { machineId: 'machine-7', hostname: 'NW-LT-007', osType: pc.osType, status: 'MANAGED' },
    isLoading: false,
  }),
}));
vi.mock('@/app/(app)/devices/hooks/use-device-actions-menu', () => {
  const item = (id: string, label: string) => ({ id, label, onClick: () => undefined });
  return {
    useDeviceActionsMenu: (_device: unknown, options: { commandsBlockedReason?: string | null }) => {
      seen.commandsBlockedReason = options.commandsBlockedReason;
      return {
        items: {
          deviceDetails: item('details', 'Device Details'),
          deviceLogs: item('logs', 'Device Logs'),
          remoteShell: item('remote-shell', 'Remote Shell'),
          remoteControl: null,
          manageFiles: item('manage-files', 'Manage Files'),
          runScript: item('run-script', 'Run Script'),
        },
      };
    },
  };
});
vi.mock('@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => gate.current }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => true }));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => true }));
// The device's MDM state, answered only when the page asks for it: on its mount, then by each `refetch`. One object per
// answer, as Relay hands it out.
vi.mock('@/app/hooks/use-non-suspending-query', async () => {
  const { useState } = await import('react');
  const NOT_ASKED = {};
  return {
    useNonSuspendingQuery: (_query: unknown, { machineId }: { machineId: string }, enabled: boolean) => {
      const answer = () => ({
        device: { machineId, mdm: { status: pc.mdmStatus, notSupportedReason: null, actions: [] } },
      });
      const [data, setData] = useState(answer);
      return { data: enabled ? data : NOT_ASKED, isLoading: false, refetch: async () => setData(answer()) };
    },
  };
});
vi.mock('@/app/(app)/devices/mdm/utils/device-mdm-menu-fields', () => ({
  readDeviceMdmMenu: ({ mdm }: { mdm: unknown }) => mdm,
}));
vi.mock('@/app/hooks/use-user-status-map', () => ({ useUserStatusMap: () => ({ isUserDeleted: () => false }) }));
vi.mock('@/components/assignments', () => ({ AssignedItemsView: Nothing, useAssignedItems: () => ({}) }));
vi.mock('../hooks/use-ticket-detail', () => ({
  useTicketDetail: () => ({ ticket: TICKET, isLoading: false, isOffline: false, error: null, refetch: () => {} }),
}));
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

import { MDM_STATE_POLL_MS } from '@/app/(app)/devices/mdm/hooks/use-device-mdm-menu';
import { TicketDetailsView } from './ticket-details-view';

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
  gate.current = 'on';
  pc.osType = 'WINDOWS';
  person.me = everythingBut();
  seen.commandsBlockedReason = undefined;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function render(mdmStatus: string) {
  pc.mdmStatus = mdmStatus;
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

it.each([
  [MdmStatus.LOCKED, "Commands can't reach a locked device."],
  [MdmStatus.WIPED, "Can't reach a wiped device."],
])('tells the menu why the commands of a %s PC are greyed', (status, reason) => {
  render(status);
  expect(seen.commandsBlockedReason).toBe(reason);
});

it('gives the commands back when the PC is unlocked while the page is open', async () => {
  vi.useFakeTimers();
  try {
    render(MdmStatus.LOCKED);
    expect(seen.commandsBlockedReason).toBe("Commands can't reach a locked device.");

    pc.mdmStatus = MdmStatus.ENROLLED;
    await act(async () => vi.advanceTimersByTimeAsync(MDM_STATE_POLL_MS));
    expect(seen.commandsBlockedReason).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('blocks nothing on an enrolled PC', () => {
  render(MdmStatus.ENROLLED);
  expect(seen.commandsBlockedReason).toBeNull();
});

it.each<[string, FeatureFlagGate, string]>([
  ['Windows MDM is off', 'off', 'WINDOWS'],
  ['the flag is still read', 'loading', 'WINDOWS'],
  ['the device is a Mac', 'on', 'MACOS'],
])('reads no MDM state and blocks nothing while %s', (_case, flag, osType) => {
  gate.current = flag;
  pc.osType = osType;
  render(MdmStatus.LOCKED);
  expect(seen.commandsBlockedReason).toBeNull();
});

it('reads no MDM state for a role that sees tickets but not devices', () => {
  person.me = everythingBut('DEVICES_VIEW', 'DEVICES_MANAGE');
  render(MdmStatus.LOCKED);
  expect(seen.commandsBlockedReason).toBeNull();
});
