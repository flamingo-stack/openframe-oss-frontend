/**
 * The audit event page's states, over the real page, the real Relay environment and a fake network:
 * - while the `audit-log` gate is unanswered the page draws itself in its loading scope and asks for nothing
 * - the gate off is a 404 (`notFound()`), like the list's tab
 * - no event: the archive state for `AUDIT_EVENT_ARCHIVED`, not found for `NOT_FOUND` (oss-lib #3358), both from a
 *   null on an older backend; never "Couldn't load" with a Retry that cannot help
 * - any other failure keeps the page's name over the error, and Try Again reads the event again
 * - a failed action leads with the error alert and its reason
 * - the chain reads its middle ancestors among the chain's events, and only the root by `auditEvent` (a view event
 *   each); a root it cannot read stops the walk, under the archive line or quietly
 * - the event it read is Mingo's current view (`AUDIT_EVENT`, the stored id), and none while it is read or missing
 * - a remote session's start lists the session's other events under the chain, and the chain ends at the start on every
 *   page, so each event is shown once
 * - its way back is Back and the header's "Logs / Audit log / <action>" (CU-17tkuw6e71m), no breadcrumb in the page
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { routes } from '@/lib/routes';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const gate = vi.hoisted(() => ({ value: 'on' as FeatureFlagGate }));
const notFound = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  notFound,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/logs-page/audit-event',
  useSearchParams: () => new URLSearchParams('id=evt-1'),
}));
vi.mock('@/app/hooks/use-audit-log-gate', () => ({ useAuditLogGate: () => gate.value }));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const names = [
    'auditEventViewQuery',
    'auditEventRecord_header',
    'auditEventRecord_record',
    'auditOutcomeAlertBlock_event',
    'auditActorBlock_event',
    'auditTargetBlock_event',
    'auditEventChanges_event',
    'auditChainFields_details',
    'auditChainFields_event',
    'auditChainAncestorQuery',
    'auditChainRootQuery',
    'auditChainTotalQuery',
    'auditChainTotalSessionsQuery',
    'auditChainOnlyChildQuery',
    'auditEventMingo_event',
    'auditDeviceActivityBlock_event',
    'auditSessionEventsQuery',
    'auditSessionEvents_rows',
    'auditSessionEventsRowsPaginationQuery',
  ];
  const loaded = await Promise.all(names.map(name => import(`@/__generated__/${name}.graphql.ts`)));
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index].default]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

import { useMingoContextStore } from '@/app/(app)/mingo/stores/mingo-context-store';
import { useAuditQuickActions } from '../audit/lib/use-audit-mingo';
import AuditEventPage from './page';

/** A failed script run, in no chain (no parent, no children): the page reads the event and nothing else. */
const FAILED_EVENT = {
  id: 'audit-event-1',
  eventId: 'evt-1',
  schemaVersion: 1,
  occurredAt: '2026-12-01T09:30:00Z',
  action: 'script.run',
  actionLabel: 'Script run',
  outcome: 'FAILURE',
  reason: 'Device went offline',
  actorType: 'USER',
  actorId: 'user-1',
  actorName: 'Kai Novak',
  actorEmail: 'kai@example.test',
  actorRoles: [],
  onBehalfOfId: null,
  onBehalfOfName: null,
  approverId: null,
  approverName: null,
  originTool: null,
  sourceIp: '10.0.0.1',
  userAgent: null,
  sessionId: null,
  correlationId: 'req-1',
  parentEventId: null,
  rootEventId: null,
  childCount: 0,
  hasFailures: false,
  tenantId: 'tenant-1',
  organizationId: null,
  organizationName: null,
  organization: null,
  deviceId: null,
  deviceName: null,
  device: null,
  targetType: 'SCRIPT',
  targetTypeLabel: 'Script',
  targetId: 'script-1',
  targetName: 'Clear temp files',
  details: null,
  changes: null,
};

type Answer = { data: unknown; errors?: unknown[] } | Error;

/** What the fake server answers, by operation: an answer, or one made from the request's variables. */
let answers: Record<string, Answer | ((variables: Record<string, unknown>) => Answer)>;
let requests: { name: string; variables: Record<string, unknown> }[] = [];
let container: HTMLDivElement;
let root: Root;

/** `auditEvent` answered with an error on the field (its value null beside it), as a nullable field fails. */
const fieldError = (code: string): Answer => ({
  data: { auditEvent: null },
  errors: [{ message: `Audit event: ${code}`, path: ['auditEvent'], extensions: { code, httpStatus: 404 } }],
});

const settle = async () => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
};

/** The prompts the Mingo dock beside the page offers, as it last drew them. */
const dock = { actions: undefined as ReturnType<typeof useAuditQuickActions>['actions'] };

function DockPrompts() {
  const { actions } = useAuditQuickActions(true);
  useEffect(() => {
    dock.actions = actions;
  });
  return null;
}

/** The page, alone or in its work-area column (where it hands its Back, title and levels to the header). */
async function render({ inColumn = false }: { inColumn?: boolean } = {}) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      const entry = answers[request.name];
      const answer = typeof entry === 'function' ? entry(variables) : entry;
      if (!answer) throw new Error(`No answer for ${request.name}`);
      if (answer instanceof Error) throw answer;
      return answer as never;
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        {inColumn ? (
          <InColumn>
            <AuditEventPage />
          </InColumn>
        ) : (
          <AuditEventPage />
        )}
        <DockPrompts />
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
}

const reads = (name: string) => requests.filter(request => request.name === name);
const text = () => container.textContent ?? '';
/** Some part of the page is drawn as its loading state (a loading scope is inert). */
const isLoading = () => container.querySelector('[inert]') !== null;
const button = (label: string) => [...container.querySelectorAll('button')].find(el => el.textContent === label);

/** jsdom has no `ResizeObserver`; the title block measures its title with one: an observer that never fires. */
class IdleResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => vi.stubGlobal('ResizeObserver', IdleResizeObserver));
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  gate.value = 'on';
  // The Changes table reads the app's table flag (`data-table-grid`) like every table: served, as the app does.
  useFeatureFlagsStore.getState().setFlags([{ name: 'data-table-grid', enabled: false }]);
  notFound.mockReset();
  useMingoContextStore.setState({ openView: null, recentViews: [], openViewPending: false });
  answers = { auditEventViewQuery: { data: { auditEvent: FAILED_EVENT } } };
  requests = [];
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('the audit event page', () => {
  it('draws itself in its loading scope while the gate is unanswered, and asks for nothing', async () => {
    gate.value = 'loading';
    await render();
    expect(isLoading()).toBe(true);
    expect(requests).toEqual([]);
    // The page's own words are real while it loads: the way back and the blocks' names.
    expect(button('Back')).toBeTruthy();
    expect(text()).toContain('Actor');
    expect(text()).toContain('Target, origin and IDs');
    expect(text()).not.toContain('Not Found');
  });

  it('is a 404 while the gate is off', async () => {
    gate.value = 'off';
    await render();
    expect(notFound).toHaveBeenCalled();
  });

  it('says an id older than 92 days is in the archive, with no Retry', async () => {
    answers.auditEventViewQuery = fieldError('AUDIT_EVENT_ARCHIVED');
    await render();
    expect(text()).toContain('This event is older than 92 days and is in the archive.');
    expect(text()).toContain('Audit event');
    expect(button('Back')).toBeTruthy();
    expect(text()).not.toContain('Not Found');
    expect(text()).not.toContain("Couldn't load");
    expect(button('Try Again')).toBeUndefined();
  });

  it('says an unknown id was not found, without the archive guess', async () => {
    answers.auditEventViewQuery = fieldError('NOT_FOUND');
    await render();
    expect(text()).toContain('Not Found');
    expect(text()).toContain('This event was not found.');
    expect(text()).not.toContain('archive');
    expect(button('Try Again')).toBeUndefined();
  });

  it('reads the code off a read Relay threw (an answer with no data) the same way', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.auditEventViewQuery = { ...fieldError('AUDIT_EVENT_ARCHIVED'), data: null };
    await render();
    expect(text()).toContain('This event is older than 92 days and is in the archive.');
    expect(button('Try Again')).toBeUndefined();
  });

  it('names both on a backend that answers null for either', async () => {
    answers.auditEventViewQuery = { data: { auditEvent: null } };
    await render();
    expect(requests.map(request => request.name)).toEqual(['auditEventViewQuery']);
    expect(requests[0].variables).toEqual({ id: 'evt-1' });
    expect(text()).toContain('Not Found');
    expect(text()).toContain('older than 92 days');
    expect(text()).toContain('archive');
    expect(isLoading()).toBe(false);
  });

  it('draws any other error on the event as a failed read, with Try Again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.auditEventViewQuery = fieldError('INTERNAL_ERROR');
    await render();
    expect(text()).toContain("Couldn't load this audit event.");
    expect(text()).not.toContain('Not Found');
    expect(button('Try Again')).toBeTruthy();
  });

  it("keeps the page's name over a failed read, and reads the event again on Try Again", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.auditEventViewQuery = new Error('Internal server error');
    await render();
    expect(text()).toContain('Audit event');
    expect(text()).toContain("Couldn't load this audit event.");
    const retry = button('Try Again');
    expect(retry).toBeTruthy();

    answers.auditEventViewQuery = { data: { auditEvent: FAILED_EVENT } };
    act(() => retry?.click());
    await settle();
    expect(reads('auditEventViewQuery')).toHaveLength(2);
    expect(text()).not.toContain("Couldn't load this audit event.");
    expect(text()).toContain('Script run');
  });

  it('leads a failed action with the error alert and its reason', async () => {
    await render();
    const alert = container.querySelector('[role="status"]');
    expect(alert?.textContent).toContain('This action failed');
    expect(alert?.textContent).toContain('Device went offline');
    expect(alert?.textContent).toContain('may succeed on a retry');
    // The header: the action's name, its outcome, who and when (UTC).
    expect(text()).toContain('Script run');
    expect(text()).toContain('Failure');
    expect(text()).toContain('Kai Novak');
    expect(text()).toContain('UTC');
    // An event in no chain has no Chain block, and the page asked for the event only.
    expect(container.querySelector('section[aria-label="Chain"]')).toBeNull();
    expect(requests.map(request => request.name)).toEqual(['auditEventViewQuery']);
    expect(isLoading()).toBe(false);
  });
});

/** An event of the chain message → approval requested → approval granted → the open script run. */
const chainEvent = (eventId: string, actionLabel: string, fields: Record<string, unknown>) => ({
  ...FAILED_EVENT,
  id: `audit-${eventId}`,
  eventId,
  actionLabel,
  outcome: 'SUCCESS',
  reason: null,
  rootEventId: 'message',
  childCount: 1,
  ...fields,
});
const MESSAGE = chainEvent('message', 'Message sent', { parentEventId: null, rootEventId: null });
const REQUESTED = chainEvent('requested', 'Approval requested', { parentEventId: 'message' });
const GRANTED = chainEvent('granted', 'Approval granted', { parentEventId: 'requested' });
const RUN = { ...FAILED_EVENT, parentEventId: 'granted', rootEventId: 'message' };

const chainChatter = chainEvent('chatter', 'Another chain event', {
  parentEventId: 'message',
  correlationId: 'granted',
});
/** The chain's events by id, as `auditEvents(filter: { rootEventId }, search)` finds them (with a near miss). */
const CHAIN_SEARCH: Record<string, unknown[]> = {
  granted: [chainChatter, GRANTED],
  requested: [REQUESTED],
};

describe('the chain above the open event', () => {
  beforeEach(() => {
    answers = {
      auditEventViewQuery: { data: { auditEvent: RUN } },
      auditChainAncestorQuery: variables => ({
        data: {
          auditEvents: { edges: (CHAIN_SEARCH[String(variables.id)] ?? []).map(node => ({ node })) },
        },
      }),
      auditChainRootQuery: { data: { auditEvent: MESSAGE } },
      // The events under the root, which the caption counts with it.
      auditChainTotalQuery: { data: { auditEventFilters: { filteredCount: 3 }, auditEvents: { edges: [] } } },
    };
  });

  const chain = () => container.querySelector('section[aria-label="Chain"]');

  it('finds the middle ancestors among the chain, and reads only the root by auditEvent', async () => {
    await render();
    expect(reads('auditChainAncestorQuery').map(request => request.variables)).toEqual([
      { rootEventId: 'message', id: 'granted' },
      { rootEventId: 'message', id: 'requested' },
    ]);
    // `auditEvent` writes a view event per read: the open event's and the root's, no middle ancestor's.
    const auditEventReads = requests.filter(request =>
      ['auditEventViewQuery', 'auditChainRootQuery'].includes(request.name),
    );
    expect(auditEventReads.map(request => request.variables.id)).toEqual(['evt-1', 'message']);
    expect(chain()?.textContent).toContain('4 events · open from the event that started it');
    const rows = chain()?.textContent ?? '';
    expect(rows.indexOf('Message sent')).toBeLessThan(rows.indexOf('Approval requested'));
    expect(rows.indexOf('Approval requested')).toBeLessThan(rows.indexOf('Approval granted'));
    expect(rows).not.toContain('Another chain event');
  });

  it('reads nothing more for the root itself', async () => {
    answers.auditEventViewQuery = { data: { auditEvent: { ...MESSAGE, eventId: 'evt-1', childCount: 0 } } };
    await render();
    expect(chain()).toBeNull();
    expect(requests.map(request => request.name)).toEqual(['auditEventViewQuery']);
  });

  it('stops at a root older than 92 days, under the archive line', async () => {
    answers.auditEventViewQuery = { data: { auditEvent: { ...RUN, parentEventId: 'message' } } };
    answers.auditChainRootQuery = fieldError('AUDIT_EVENT_ARCHIVED');
    await render();
    expect(chain()?.textContent).toContain(
      'Earlier events of this chain are older than 92 days and are in the archive.',
    );
    expect(chain()?.textContent).toContain('Script run');
    expect(reads('auditChainTotalQuery')).toEqual([]);
  });

  it('stops quietly at an unknown root', async () => {
    answers.auditEventViewQuery = { data: { auditEvent: { ...RUN, parentEventId: 'message' } } };
    answers.auditChainRootQuery = fieldError('NOT_FOUND');
    await render();
    expect(chain()?.textContent).not.toContain('archive');
    expect(chain()?.textContent).toContain('Script run');
  });

  it('stops under the archive line at a middle ancestor the chain does not hold', async () => {
    answers.auditChainAncestorQuery = { data: { auditEvents: { edges: [] } } };
    await render();
    expect(reads('auditChainRootQuery')).toEqual([]);
    expect(chain()?.textContent).toContain('older than 92 days and are in the archive');
  });

  it('shows any other error on the root inside the chain, and leaves the rest of the page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.auditEventViewQuery = { data: { auditEvent: { ...RUN, parentEventId: 'message' } } };
    answers.auditChainRootQuery = fieldError('INTERNAL_ERROR');
    await render();
    expect(chain()?.textContent).toContain("Couldn't load the chain.");
    expect(text()).toContain('This action failed');
    expect(text()).not.toContain("Couldn't load this audit event.");
  });
});

describe('the prompts the page hands the Mingo dock', () => {
  const labels = () => dock.actions?.map(action => action.label);

  it('offers Explain while the event is read', async () => {
    answers.auditEventViewQuery = () => new Promise<never>(() => {}) as never;
    await render();
    expect(labels()).toEqual(['Explain this event']);
    expect(dock.actions?.[0].prompt).toContain('[this event](record://auditEvent/evt-1)');
  });

  it('asks why a failed event failed, naming it by its action', async () => {
    await render();
    expect(labels()).toEqual(['Explain this event', 'Why did it fail?']);
    expect(dock.actions?.[1].prompt).toContain('[Script run](record://auditEvent/evt-1)');
  });

  it('offers a retry where something the event started failed', async () => {
    answers.auditEventViewQuery = { data: { auditEvent: { ...FAILED_EVENT, hasFailures: true } } };
    await render();
    expect(labels()).toEqual(['Explain this event', 'Why did it fail?', 'Retry on failed devices']);
  });

  it('offers nothing for an event in the archive or not found', async () => {
    answers.auditEventViewQuery = fieldError('AUDIT_EVENT_ARCHIVED');
    await render();
    expect(dock.actions).toBeUndefined();
    act(() => root.unmount());
    root = createRoot(container);
    answers.auditEventViewQuery = fieldError('NOT_FOUND');
    await render();
    expect(dock.actions).toBeUndefined();
  });
});

describe("the event as Mingo's current view", () => {
  const openView = () => useMingoContextStore.getState().openView;
  const isPending = () => useMingoContextStore.getState().openViewPending;

  it('is the event the page read, by its stored id and named by its action', async () => {
    await render();
    expect(openView()).toMatchObject({ type: 'AUDIT_EVENT', id: 'evt-1', label: 'Script run' });
    expect(isPending()).toBe(false);
  });

  it('is awaited while the event is read', async () => {
    answers.auditEventViewQuery = () => new Promise<never>(() => {}) as never;
    await render();
    expect(openView()).toBeNull();
    expect(isPending()).toBe(true);
  });

  it('is none for an event in the archive', async () => {
    answers.auditEventViewQuery = fieldError('AUDIT_EVENT_ARCHIVED');
    await render();
    expect(openView()).toBeNull();
    expect(isPending()).toBe(false);
  });
});

/** Remote access requested → approved → started, the events of the session under and beside the start. */
const SESSION_ID = 'session-1';
const DEVICE = { id: 'Machine:m-1', machineId: 'm-1', displayName: 'NW-WS-0021', hostname: 'nw-ws-0021' };
const sessionChainEvent = (eventId: string, actionLabel: string, fields: Record<string, unknown>) =>
  chainEvent(eventId, actionLabel, { rootEventId: 'request', ...fields });
const REQUEST = sessionChainEvent('request', 'Remote access requested', { parentEventId: null, rootEventId: null });
const APPROVED = sessionChainEvent('approved', 'Remote access approved', { parentEventId: 'request' });
const STARTED = sessionChainEvent('started', 'Remote session started', {
  action: 'remote_session.start',
  actorType: 'SYSTEM',
  actorName: 'remote-access',
  actorEmail: null,
  onBehalfOfName: 'Kai Novak',
  parentEventId: 'approved',
  childCount: 2,
  targetType: 'REMOTE_SESSION',
  targetId: SESSION_ID,
  deviceId: 'm-1',
  deviceName: 'NW-WS-0021',
  device: DEVICE,
});
const JOINED = sessionChainEvent('joined', 'Shared desktop joined or left', {
  parentEventId: 'started',
  childCount: 0,
});
const LINKED = sessionChainEvent('linked', 'Tickets linked', { parentEventId: null, rootEventId: null, childCount: 0 });
const ENDED = sessionChainEvent('ended', 'Remote session ended', {
  action: 'remote_session.end',
  parentEventId: 'started',
  childCount: 0,
  targetType: 'REMOTE_SESSION',
  targetId: SESSION_ID,
});
const SESSION_OTHERS = [JOINED, LINKED, ENDED];

/** A page of events, as `auditEvents` answers it. */
const eventsPage = (nodes: unknown[], hasNextPage = false) => ({
  edges: nodes.map((node, index) => ({
    cursor: `c-${index}`,
    node: { __typename: 'AuditEvent', ...(node as object) },
  })),
  pageInfo: { endCursor: `c-${nodes.length - 1}`, hasNextPage },
});
const outcomes = (success: number, refused = 0) => [
  { value: 'SUCCESS', count: success },
  ...(refused ? [{ value: 'REFUSED', count: refused }] : []),
];

describe("a remote session's events", () => {
  /** The session's start, the same in every answer: the store keeps one record per event. */
  let start: typeof STARTED;
  /** Opens the page of one of the chain's events. */
  const open = (event: object) => {
    answers.auditEventViewQuery = { data: { auditEvent: { ...event } } };
  };
  const openStart = (fields: Record<string, unknown> = {}) => {
    start = { ...STARTED, ...fields };
    open(start);
  };

  beforeEach(() => {
    answers = {
      auditChainAncestorQuery: ({ id }) => ({
        data: {
          auditEvents: { edges: [APPROVED, start].filter(event => event.eventId === id).map(node => ({ node })) },
        },
      }),
      auditChainRootQuery: { data: { auditEvent: REQUEST } },
      auditChainOnlyChildQuery: () => ({ data: { auditEvents: { edges: [{ node: start }] } } }),
      // Under the request: approved, started, joined, ended. A ticket linked has no parent.
      auditChainTotalQuery: () => ({
        data: { auditEventFilters: { filteredCount: 4 }, auditEvents: { edges: [{ node: start }] } },
      }),
      auditChainTotalSessionsQuery: { data: { auditEventFilters: { filteredCount: 3 } } },
      // The start is one of the session's events: the session is its target.
      auditSessionEventsQuery: ({ outcomes: only }) => ({
        data: {
          auditEventFilters: { filteredCount: 4, outcomes: outcomes(4) },
          auditEvents: eventsPage(only && !(only as string[]).includes('SUCCESS') ? [] : [start, ...SESSION_OTHERS]),
        },
      }),
    };
    openStart();
  });

  const section = (name: string) => container.querySelector(`section[aria-label="${name}"]`);
  const links = (name: string) =>
    [...(section(name)?.querySelectorAll('a') ?? [])].map(link => link.getAttribute('href'));
  const tab = (label: string) =>
    [...container.querySelectorAll('button')].find(el => el.textContent?.startsWith(label));

  it("lists every other event of the session on its start's page, and ends the chain at the start", async () => {
    await render();
    expect(reads('auditSessionEventsQuery').map(request => request.variables)).toEqual([
      { remoteSessionIds: [SESSION_ID], outcomes: null, first: 6 },
    ]);
    const session = section('Session events')?.textContent ?? '';
    expect(session).toContain('3 events · what belongs to this session');
    for (const label of ['All · 3', 'Success · 3', 'Failure · 0', 'Refused · 0']) expect(session).toContain(label);
    expect(session).not.toContain('Remote session started');
    expect(links('Session events')).toEqual(SESSION_OTHERS.map(event => routes.logs.auditEvent(event.eventId)));

    const chain = section('Chain')?.textContent ?? '';
    expect(chain).toContain('3 events · open from the event that started it');
    expect(chain).toContain('Remote session started');
    expect(chain).not.toContain('Remote session ended');
    expect(chain).not.toContain('Shared desktop');
    expect(links('Chain')).toEqual([routes.logs.auditEvent('request'), routes.logs.auditEvent('approved')]);
    expect(reads('auditChainTotalSessionsQuery').map(request => request.variables)).toEqual([
      { rootEventId: 'request', remoteSessionIds: [SESSION_ID] },
    ]);
  });

  it("names the technician behind the start, and links the device's Activity tab", async () => {
    await render();
    expect(text()).toContain('Kai Novak via remote access');
    expect(links('Device Activity')).toEqual([routes.devices.details('m-1', { tab: 'activity' })]);
    expect(section('Device Activity')?.textContent).toContain('Open the Activity tab of NW-WS-0021');
  });

  it('leaves out the Activity link once the device is gone', async () => {
    openStart({ device: null });
    await render();
    expect(section('Session events')).toBeTruthy();
    expect(section('Device Activity')).toBeNull();
  });

  it("reads one outcome's rows for its tab, and says when there are none", async () => {
    await render();
    act(() => tab('Refused')?.click());
    await settle();
    expect(reads('auditSessionEventsQuery').at(-1)?.variables).toEqual({
      remoteSessionIds: [SESSION_ID],
      outcomes: ['REFUSED'],
      first: 5,
    });
    expect(section('Session events')?.textContent).toContain('No events with this outcome.');
    expect(section('Session events')?.textContent).toContain('3 events · what belongs to this session');
  });

  it('shows five, then twenty more, and counts what is left without the start', async () => {
    const inside = Array.from({ length: 8 }, (_, index) =>
      sessionChainEvent(`inside-${index}`, `Inside ${index}`, { parentEventId: null, childCount: 0 }),
    );
    answers.auditSessionEventsQuery = {
      data: {
        auditEventFilters: { filteredCount: 9, outcomes: outcomes(9) },
        auditEvents: eventsPage([STARTED, ...inside.slice(0, 5)], true),
      },
    };
    answers.auditSessionEventsRowsPaginationQuery = { data: { auditEvents: eventsPage(inside.slice(5)) } };
    await render();
    expect(links('Session events')).toHaveLength(5);
    act(() => button('Show more · 3 left')?.click());
    await settle();
    expect(reads('auditSessionEventsRowsPaginationQuery').map(request => request.variables)).toMatchObject([
      { remoteSessionIds: [SESSION_ID], first: 20, after: 'c-5' },
    ]);
    expect(links('Session events')).toHaveLength(8);
    expect(section('Session events')?.textContent).not.toContain('Show more');
  });

  it('says so when nothing else belongs to the session, with no tabs', async () => {
    answers.auditSessionEventsQuery = {
      data: { auditEventFilters: { filteredCount: 1, outcomes: outcomes(1) }, auditEvents: eventsPage([STARTED]) },
    };
    await render();
    expect(section('Session events')?.textContent).toContain('No other events in this session.');
    expect(tab('All')).toBeUndefined();
  });

  it('costs only itself when its read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.auditSessionEventsQuery = new Error('Unknown field remoteSessionIds');
    await render();
    expect(section('Session events')?.textContent).toContain("Couldn't load the session's events.");
    expect(section('Chain')?.textContent).toContain('Remote access approved');
    expect(text()).toContain('Target, origin and IDs');
  });

  it("ends the chain at the start on an earlier event's page too, with no session list there", async () => {
    open(APPROVED);
    await render();
    const chain = section('Chain')?.textContent ?? '';
    expect(chain).toContain('3 events · open from the event that started it');
    expect(chain).toContain('Remote session started');
    expect(chain).not.toContain('Remote session ended');
    expect(section('Session events')).toBeNull();
    expect(section('Device Activity')).toBeNull();
    expect(reads('auditChainOnlyChildQuery').map(request => request.variables.parentEventId)).toEqual(['approved']);
    expect(reads('auditSessionEventsQuery')).toEqual([]);
  });

  it("draws the path down to an event under the start on that event's own page, without its siblings", async () => {
    open(ENDED);
    await render();
    const chain = section('Chain')?.textContent ?? '';
    expect(chain).toContain('4 events · open from the event that started it');
    expect(chain).toContain('Remote session ended');
    expect(chain).not.toContain('Shared desktop');
    expect(section('Session events')).toBeNull();
  });

  it('has no chain when nothing caused the start: its children are the session', async () => {
    openStart({ parentEventId: null, rootEventId: null });
    await render();
    expect(section('Chain')).toBeNull();
    expect(section('Session events')?.textContent).toContain('Remote session ended');
  });

  it("counts only the path under a start nothing caused, on its event's page", async () => {
    openStart({ parentEventId: null, rootEventId: null });
    open({ ...ENDED, parentEventId: 'started', rootEventId: 'started' });
    answers.auditChainRootQuery = () => ({ data: { auditEvent: start } });
    // Under the start: joined, ended. The start is the chain's root, so neither count has it.
    answers.auditChainTotalQuery = { data: { auditEventFilters: { filteredCount: 2 }, auditEvents: { edges: [] } } };
    answers.auditChainTotalSessionsQuery = { data: { auditEventFilters: { filteredCount: 2 } } };
    await render();
    const chain = section('Chain')?.textContent ?? '';
    expect(chain).toContain('2 events · open from the event that started it');
    expect(chain).toContain('Remote session started');
    expect(chain).toContain('Remote session ended');
    expect(chain).not.toContain('Shared desktop');
    expect(reads('auditChainTotalSessionsQuery').map(request => request.variables)).toEqual([
      { rootEventId: 'started', remoteSessionIds: [SESSION_ID] },
    ]);
  });
});

describe("the audit event page's way back (CU-17tkuw6e71m)", () => {
  const AUDIT_LOG = { label: 'Audit log', href: routes.logs.root({ tab: 'audit' }) };

  it('draws no breadcrumb in the page: its way back is Back', async () => {
    await render();
    expect(text()).toContain('Script run');
    expect(text()).not.toContain('Audit log');
    expect(container.querySelector(`a[href="${AUDIT_LOG.href}"]`)).toBeNull();
    expect(button('Back')).toBeTruthy();
  });

  it('hands the header "Audit log" between Logs and the action', async () => {
    await render({ inColumn: true });
    expect(readCrumbs(container)).toEqual({ title: 'Script run', titleLoading: false, parents: [AUDIT_LOG] });
  });

  it('hands the header the same level while the event is read, the action a bar', async () => {
    gate.value = 'loading';
    await render({ inColumn: true });
    expect(readCrumbs(container)).toEqual({ title: null, titleLoading: true, parents: [AUDIT_LOG] });
  });

  it('names a page with no event "Audit event" under the same level', async () => {
    answers.auditEventViewQuery = fieldError('AUDIT_EVENT_ARCHIVED');
    await render({ inColumn: true });
    expect(readCrumbs(container)).toEqual({ title: 'Audit event', titleLoading: false, parents: [AUDIT_LOG] });
  });

  it('keeps the level over a failed read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.auditEventViewQuery = new Error('Internal server error');
    await render({ inColumn: true });
    expect(readCrumbs(container)).toEqual({ title: 'Audit event', titleLoading: false, parents: [AUDIT_LOG] });
  });
});
