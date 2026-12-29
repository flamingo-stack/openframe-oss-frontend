import {
  LoadingWhen,
  type PageActionButton,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type ReactRelay from 'react-relay';
import { RelayEnvironmentProvider } from 'react-relay';
import {
  createOperationDescriptor,
  Environment,
  getRequest,
  Network,
  Observable,
  RecordSource,
  Store,
} from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import incidentMingoSummaryQuery from '@/__generated__/incidentMingoSummaryQuery.graphql';
import type { IncidentMingoSummaryStatus } from '@/generated/schema-enums';
import { INCIDENT_INSURANCE_PDF_FLAG } from '@/lib/feature-flags';
import { markSessionHealthy, markSessionPaused, resetSessionHealth } from '@/lib/session-health';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import type { IncidentRow } from '../utils/incident-transform';
import { IncidentDetailsView } from './incident-details-view';

vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<typeof ReactRelay & { default?: typeof ReactRelay }>();
  const artifacts = import.meta.glob<{ default: unknown }>([
    '/src/__generated__/{incidentAttackTechniqueRowQuery,incidentDetailRelayQuery,incidentMingoSummaryQuery,insightFields_insight,insightRowFields_insight,insightTransitions_query}.graphql.ts',
    '/src/__generated__/{acknowledge,archive,reopen,resolve,snooze}InsightMutation.graphql.ts',
  ]);
  const loaded = new Map(
    await Promise.all(Object.entries(artifacts).map(async ([path, load]) => [path, (await load()).default] as const)),
  );
  return {
    ...actual.default,
    ...actual,
    graphql: (source: TemplateStringsArray) => {
      const name = /(?:query|mutation|fragment)\s+(\w+)/.exec(source.join(''))?.[1];
      return loaded.get(`/src/__generated__/${name}.graphql.ts`) ?? {};
    },
  };
});

const navigation = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { search: '' };
  return {
    state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** The URL's query string changes (a link, the back button). */
    go: (search: string) => {
      state.search = search;
      for (const listener of listeners) listener();
    },
    replace: vi.fn((url: string) => {
      state.search = url.split('?')[1] ?? '';
      for (const listener of listeners) listener();
    }),
  };
});

vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await vi.importActual<typeof React>('react');
  return {
    usePathname: () => '/incidents/details',
    useRouter: () => ({ replace: navigation.replace }),
    useSearchParams: () =>
      new URLSearchParams(useSyncExternalStore(navigation.subscribe, () => navigation.state.search)),
  };
});
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => undefined }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => true }));
const mingo = vi.hoisted(() => ({
  start: vi.fn(),
  lookup: vi.fn(() => ({ data: null, isPending: false, isError: false, refetch: vi.fn() })),
  trackOpenView: vi.fn(),
}));
vi.mock('../../mingo/context/use-track-open-view', () => ({ useTrackOpenView: mingo.trackOpenView }));

vi.mock('../hooks/use-fix-with-mingo', () => ({
  useFixWithMingo: () => ({}),
  mingoActionFor: (incident: IncidentRow) => ({
    label: 'Fix with Mingo',
    onClick: () => mingo.start(incident),
  }),
}));
vi.mock('../hooks/use-incident-dialogs', () => ({ useLatestIncidentDialog: mingo.lookup }));
// RBAC (CU-17tkuw6b73x): everything is allowed unless a test denies its permission.
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(denied),
);
vi.mock('@flamingo-stack/openframe-frontend-core', async importOriginal => ({
  ...(await importOriginal<object>()),
  TitleBlock: ({ actions, loadingActions }: { actions: PageActionButton[]; loadingActions: boolean }) => (
    <header>
      <h1>Incident Details</h1>
      {actions.map(action => (
        <div key={action.label} data-reason={action.requires?.met === false ? action.requires.reason : undefined}>
          {action.label}
          {!loadingActions &&
            action.submenu?.map(item => (
              <button key={item.id} type="button" disabled={item.disabled} onClick={item.onClick}>
                {item.label}
              </button>
            ))}
        </div>
      ))}
    </header>
  ),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  AgentMark: () => <span />,
}));
const assignedTickets = vi.hoisted(() =>
  vi.fn((_: { incidentId: string | null; insightGroupId: string | null }) => null),
);
vi.mock('./incident-assigned-tickets', () => ({ IncidentAssignedTickets: assignedTickets }));
vi.mock('./incident-assignee', () => ({ IncidentAssignee: () => <span>Unassigned</span> }));
vi.mock('./incident-check-row', () => ({ IncidentCheckRow: () => null }));
vi.mock('./incident-notes', () => ({ IncidentNotes: () => null }));
vi.mock('./incident-query-results', () => ({ IncidentQueryResults: () => null }));
vi.mock('./incident-activity', () => ({
  IncidentActivity: () => <span>{useLoadingScope() ? 'Activity loading' : 'Recorded response'}</span>,
}));
vi.mock('./snooze-incident-modal', () => ({ SnoozeIncidentModal: () => null }));

const INCIDENT_ID = 'SW5zaWdodDppLTE=';
const OTHER_INCIDENT_ID = 'SW5zaWdodDppLTI=';
const GROUP_ID = 'incident-group-1';
const FINDING_ID = 'i-1';
const WINDOWS_SERVICE_TECHNIQUE = {
  id: 'T1543.003',
  name: 'Windows Service',
  url: 'https://attack.mitre.org/techniques/T1543/003',
};
const SUMMARY = {
  whatIsWrong: 'Three kiosks exceeded the startup threshold.',
  whatToDo: 'Review the applications added to startup.',
  riskIfDone: 'Each affected kiosk may require a restart.',
  riskIfNotDone: 'Customer check-in may remain slow.',
  generatedAt: '2026-12-07T10:00:00Z',
};
const OVERDUE_NOTICE = 'Acknowledgement is overdue.';
const OVERDUE_SUMMARY = { ...SUMMARY, whatIsWrong: `${SUMMARY.whatIsWrong}\n\n${OVERDUE_NOTICE}` };

type SummaryState = {
  status: IncidentMingoSummaryStatus;
  summary: typeof SUMMARY | null;
};

/** The incident is outside any group: it has no What Was Done. */
let groupless: boolean;

function incidentResponse(id: string) {
  return {
    data: {
      insight: {
        id,
        insightGroupId: groupless ? null : GROUP_ID,
        insightId: FINDING_ID,
        title: 'Slow startup',
        type: 'IT',
        severity: 'LOW',
        status: 'NEW',
        detectedAt: '2026-12-07T09:00:00Z',
        snoozedUntil: null,
        machineId: 'm-1',
        machine: null,
        organizationId: 'org-1',
        organization: null,
        assigneeId: null,
        assignee: null,
        description: 'Programs loaded at startup.',
        interval: 300,
        queryResult: null,
      },
      insightStatusTransitions: [{ from: 'NEW', to: ['ACKNOWLEDGED', 'RESOLVED'] }],
    },
  };
}

let container: HTMLDivElement;
let root: Root | null;
let state: SummaryState | null;
let requestCount: number;
let holdRefresh: boolean;
let cancelledRefresh: boolean;
let sendHeldRefresh: (() => void) | undefined;
let rejectAcknowledge: boolean;
let rejectSummaryRefresh: boolean;
let rejectInitialSummary: boolean;
let attackTechniqueResponses: Map<string, typeof WINDOWS_SERVICE_TECHNIQUE | 'GraphQL' | 'transport'>;
let attackTechniqueIncidentId: unknown;
let acknowledgementInput: unknown;
let stateAfterAcknowledge: SummaryState;
let environment: Environment;

async function openIncident(summaryState: SummaryState | null, incidentId = INCIDENT_ID) {
  state = summaryState;
  await act(async () => {
    root?.render(
      <RelayEnvironmentProvider environment={environment}>
        <IncidentDetailsView incidentId={incidentId} />
      </RelayEnvironmentProvider>,
    );
  });
}

async function tick(ms = 5_000) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function summaryStatusText() {
  return container.querySelector('[aria-label="Mingo incident summary"] [role="status"]')?.textContent;
}

async function expectNoFurtherReads() {
  const requestsBefore = requestCount;
  await tick(60_000);
  expect(requestCount).toBe(requestsBefore);
}

async function acknowledgeIncident() {
  const acknowledgeButton = [...container.querySelectorAll('button')].find(
    button => button.textContent === 'Acknowledge',
  );
  expect(acknowledgeButton).toBeDefined();
  await act(async () => acknowledgeButton?.click());
}

beforeEach(() => {
  denied.clear();
  vi.useFakeTimers();
  vi.clearAllMocks();
  requestCount = 0;
  groupless = false;
  holdRefresh = false;
  cancelledRefresh = false;
  sendHeldRefresh = undefined;
  rejectAcknowledge = false;
  rejectSummaryRefresh = false;
  rejectInitialSummary = false;
  attackTechniqueResponses = new Map();
  attackTechniqueIncidentId = undefined;
  acknowledgementInput = undefined;
  stateAfterAcknowledge = { status: 'READY', summary: SUMMARY };
  environment = new Environment({
    network: Network.create((operation, variables) =>
      Observable.create(sink => {
        if (operation.name === 'incidentDetailRelayQuery') {
          sink.next(incidentResponse(variables.id as string));
          sink.complete();
          return;
        }
        if (operation.name === 'incidentAttackTechniqueRowQuery') {
          const id = variables.id as string;
          attackTechniqueIncidentId = id;
          const response = attackTechniqueResponses.get(id);
          if (response === 'transport') {
            sink.error(new Error('Connection interrupted'));
            return;
          }
          if (response === 'GraphQL') {
            sink.next({ errors: [{ message: 'Cannot query field "attackTechnique" on type "Insight".' }] });
          } else {
            sink.next({ data: { insight: { id, attackTechnique: response ?? null } } });
          }
          sink.complete();
          return;
        }
        if (operation.name === 'acknowledgeInsightMutation') {
          acknowledgementInput = variables.input;
          queueMicrotask(() => {
            if (rejectAcknowledge) {
              sink.next({ errors: [{ message: 'Another technician already updated this incident.' }] });
            } else {
              state = stateAfterAcknowledge;
              sink.next({
                data: { acknowledgeInsight: { id: INCIDENT_ID, status: 'ACKNOWLEDGED', snoozedUntil: null } },
              });
            }
            sink.complete();
          });
          return;
        }
        requestCount += 1;
        if (rejectInitialSummary || (rejectSummaryRefresh && requestCount > 1)) {
          queueMicrotask(() => sink.error(new Error('Connection interrupted')));
          return;
        }
        const responseState = state;
        const sendSummary = () => {
          sink.next({ data: { insight: { id: variables.id, mingoSummary: responseState } } });
          sink.complete();
        };
        if (holdRefresh) {
          sendHeldRefresh = sendSummary;
          return () => {
            cancelledRefresh = true;
            sendHeldRefresh = undefined;
          };
        }
        sendSummary();
      }),
    ),
    store: new Store(new RecordSource()),
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  container.remove();
  resetSessionHealth();
  useFeatureFlagsStore.getState().reset();
  navigation.state.search = '';
  vi.useRealTimers();
});

describe('Incident Details header for a role without Manage', () => {
  it('draws Create Ticket and the status button disabled with their reasons', async () => {
    denied.add('TICKETS_MANAGE');
    denied.add('INCIDENTS_MANAGE');
    await openIncident(null);
    const reasons = [...container.querySelectorAll('header [data-reason]')].map(action => [
      action.firstChild?.textContent,
      action.getAttribute('data-reason'),
    ]);
    expect(reasons).toEqual([
      ['Create Ticket', 'Needs TICKETS_MANAGE'],
      ['Resolve', 'Needs INCIDENTS_MANAGE'],
    ]);
  });
});

describe('Mingo summary for a person without Mingo', () => {
  it("is the incident's own text, with no button into the chat and no look for one", async () => {
    denied.add('MINGO_VIEW');
    mingo.lookup.mockClear();
    await openIncident({ status: 'READY', summary: SUMMARY });
    expect(container.querySelector('[aria-label="Mingo incident summary"]')).not.toBeNull();
    expect(container.textContent).not.toContain('Fix with Mingo');
    expect(mingo.lookup).not.toHaveBeenCalled();
  });
});

describe('ATT&CK technique in Incident Details', () => {
  it('links the saved technique to MITRE in the incident overview', async () => {
    attackTechniqueResponses.set(INCIDENT_ID, WINDOWS_SERVICE_TECHNIQUE);

    await openIncident(null);

    expect(attackTechniqueIncidentId).toBe(INCIDENT_ID);
    const link = container.querySelector<HTMLAnchorElement>(`a[href="${WINDOWS_SERVICE_TECHNIQUE.url}"]`);
    expect(link?.textContent ?? '').toContain('T1543.003 · Windows Service');
    expect(link?.textContent ?? '').toContain('MITRE ATT&CK');
    expect(link?.target).toBe('_blank');
  });

  it('removes the previous technique when opening a different incident with no mapping', async () => {
    attackTechniqueResponses.set(INCIDENT_ID, WINDOWS_SERVICE_TECHNIQUE);
    await openIncident(null);
    expect(container.textContent).toContain('T1543.003 · Windows Service');

    await openIncident(null, OTHER_INCIDENT_ID);

    expect(attackTechniqueIncidentId).toBe(OTHER_INCIDENT_ID);
    expect(container.textContent).toContain('Programs loaded at startup.');
    expect(container.textContent).not.toContain('MITRE ATT&CK');
  });

  it.each(['GraphQL', 'transport'] as const)(
    'keeps the overview visible after a %s error and shows the technique on the next incident',
    async error => {
      attackTechniqueResponses.set(INCIDENT_ID, error);
      attackTechniqueResponses.set(OTHER_INCIDENT_ID, WINDOWS_SERVICE_TECHNIQUE);
      await openIncident(null);

      expect(attackTechniqueIncidentId).toBe(INCIDENT_ID);
      expect(container.textContent).toContain('Programs loaded at startup.');
      expect(container.textContent).not.toContain('MITRE ATT&CK');
      expect(container.textContent).not.toContain("Couldn't load this content.");

      await openIncident(null, OTHER_INCIDENT_ID);

      expect(attackTechniqueIncidentId).toBe(OTHER_INCIDENT_ID);
      expect(container.textContent).toContain('T1543.003 · Windows Service');
    },
  );
});

describe('Mingo summary in Incident Details', () => {
  it('displays the four saved parts and generation time above the existing incident metadata', async () => {
    await openIncident({ status: 'READY', summary: SUMMARY });

    const text = container.textContent ?? '';
    expect(text).toContain('Summarized by Mingo');
    expect(text.indexOf(SUMMARY.whatIsWrong)).toBeLessThan(text.indexOf('Programs loaded at startup.'));
    expect(text).toContain(SUMMARY.whatToDo);
    expect(text).toContain(SUMMARY.riskIfDone);
    expect(text).toContain(SUMMARY.riskIfNotDone);
    expect(container.querySelector(`time[datetime="${SUMMARY.generatedAt}"]`)).not.toBeNull();
    const summary = container.querySelector('[aria-label="Mingo incident summary"]');
    const actions = [...container.querySelectorAll('button')].filter(button => button.textContent === 'Fix with Mingo');
    expect(actions).toHaveLength(1);
    expect(container.querySelector('header')?.textContent).not.toContain('Fix with Mingo');
    const [action] = actions;
    const recommendations = summary?.querySelector('dl');
    expect(recommendations?.nextElementSibling?.contains(action)).toBe(true);
    expect(mingo.lookup).toHaveBeenCalledWith(GROUP_ID);
    expect(mingo.trackOpenView).toHaveBeenCalledWith(expect.objectContaining({ id: FINDING_ID }));
    await act(async () => action?.click());
    expect(mingo.start).toHaveBeenCalledWith(expect.objectContaining({ insightGroupId: GROUP_ID }));
  });

  it('hands the Assigned Ticket section the incident’s group, whose tickets it shows too', async () => {
    await openIncident({ status: 'READY', summary: SUMMARY });
    expect(assignedTickets.mock.lastCall?.[0]).toEqual({ incidentId: INCIDENT_ID, insightGroupId: GROUP_ID });
  });

  it('hands the Assigned Ticket section no group for an incident outside one', async () => {
    groupless = true;
    await openIncident({ status: 'READY', summary: SUMMARY });
    expect(assignedTickets.mock.lastCall?.[0]).toEqual({ incidentId: INCIDENT_ID, insightGroupId: null });
  });

  it('shows no tabs and no What Was Done while the insurance flag is off', async () => {
    useFeatureFlagsStore.getState().setFlags([{ name: INCIDENT_INSURANCE_PDF_FLAG, enabled: false }]);
    navigation.state.search = 'tab=what-was-done';
    await openIncident({ status: 'READY', summary: SUMMARY });

    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(container.textContent).toContain(SUMMARY.whatIsWrong);
    expect(container.textContent).not.toContain('Recorded response');
  });

  it('keeps the overview mounted while opening What Was Done as a separate tab', async () => {
    useFeatureFlagsStore.getState().setFlags([{ name: INCIDENT_INSURANCE_PDF_FLAG, enabled: true }]);
    await openIncident({ status: 'READY', summary: SUMMARY });

    const [overviewTab, activityTab] = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const overviewPanel = container.querySelector(`[id="${overviewTab.getAttribute('aria-controls')}"]`);
    expect(overviewTab.textContent).toBe('Overview');
    expect(overviewTab.getAttribute('aria-selected')).toBe('true');
    expect(overviewPanel?.textContent).toContain(SUMMARY.whatIsWrong);
    expect(activityTab.textContent).toBe('What Was Done');
    expect(container.textContent).not.toContain('Recorded response');

    await act(async () => activityTab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })));

    expect(activityTab.getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector(`[id="${activityTab.getAttribute('aria-controls')}"]`)?.textContent).toBe(
      'Recorded response',
    );
    expect(overviewPanel?.getAttribute('data-state')).toBe('inactive');
    expect(overviewPanel?.textContent).toContain(SUMMARY.whatIsWrong);

    act(() => useFeatureFlagsStore.getState().setFlags([{ name: INCIDENT_INSURANCE_PDF_FLAG, enabled: false }]));

    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(overviewPanel?.getAttribute('data-state')).toBe('active');
    expect(container.textContent).not.toContain('Recorded response');
  });

  it('draws the tab rail as a placeholder until the insurance flag is known', async () => {
    await openIncident({ status: 'READY', summary: SUMMARY });

    expect(container.querySelector('[role="tablist"]')).not.toBeNull();
    const reachableTabs = () =>
      [...container.querySelectorAll('[role="tab"]:not([inert])')].map(tab => tab.textContent);
    expect(reachableTabs()).toEqual([]);
    expect(container.textContent).toContain(SUMMARY.whatIsWrong);

    act(() => useFeatureFlagsStore.getState().setFlags([{ name: INCIDENT_INSURANCE_PDF_FLAG, enabled: true }]));

    expect(reachableTabs()).toEqual(['Overview', 'What Was Done']);
  });

  it('keeps a link to What Was Done on its tab, in its loading form, until the insurance flag is known', async () => {
    navigation.state.search = `id=${INCIDENT_ID}&tab=what-was-done`;
    await openIncident({ status: 'READY', summary: SUMMARY });

    const activePanel = () => container.querySelector('[role="tabpanel"][data-state="active"]')?.textContent;
    expect(activePanel()).toBe('Activity loading');

    act(() => useFeatureFlagsStore.getState().setFlags([{ name: INCIDENT_INSURANCE_PDF_FLAG, enabled: true }]));
    expect(activePanel()).toBe('Recorded response');
  });

  it('opens the tab the URL names and writes the chosen tab back, keeping the other params', async () => {
    useFeatureFlagsStore.getState().setFlags([{ name: INCIDENT_INSURANCE_PDF_FLAG, enabled: true }]);
    navigation.state.search = `id=${INCIDENT_ID}&mingoDialog=d-1&tab=what-was-done`;
    await openIncident({ status: 'READY', summary: SUMMARY });

    const [overviewTab, activityTab] = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(activityTab.getAttribute('aria-selected')).toBe('true');
    expect(container.textContent).toContain('Recorded response');

    await act(async () => overviewTab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })));

    expect(navigation.replace).toHaveBeenLastCalledWith(
      `/incidents/details?id=${encodeURIComponent(INCIDENT_ID)}&mingoDialog=d-1&tab=overview`,
      { scroll: false },
    );
    expect(overviewTab.getAttribute('aria-selected')).toBe('true');
    expect(container.textContent).not.toContain('Recorded response');
  });

  it('opens on Overview for an unknown tab and for a link that names none', async () => {
    useFeatureFlagsStore.getState().setFlags([{ name: INCIDENT_INSURANCE_PDF_FLAG, enabled: true }]);
    navigation.state.search = 'tab=timeline';
    await openIncident({ status: 'READY', summary: SUMMARY });
    expect(container.querySelector('[role="tab"]')?.getAttribute('aria-selected')).toBe('true');

    act(() => navigation.go('tab=what-was-done'));
    expect(container.textContent).toContain('Recorded response');

    act(() => navigation.go(`id=${OTHER_INCIDENT_ID}`));
    await openIncident({ status: 'READY', summary: SUMMARY }, OTHER_INCIDENT_ID);
    expect(container.querySelector('[role="tab"]')?.getAttribute('aria-selected')).toBe('true');
    expect(container.textContent).not.toContain('Recorded response');
  });

  it('falls back to Overview when the URL names What Was Done for an incident outside a group', async () => {
    useFeatureFlagsStore.getState().setFlags([{ name: INCIDENT_INSURANCE_PDF_FLAG, enabled: true }]);
    groupless = true;
    navigation.state.search = `id=${INCIDENT_ID}&tab=what-was-done`;
    await openIncident({ status: 'READY', summary: SUMMARY });

    expect(navigation.replace).toHaveBeenLastCalledWith(
      `/incidents/details?id=${encodeURIComponent(INCIDENT_ID)}&tab=overview`,
      { scroll: false },
    );
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(container.querySelector('[role="tabpanel"][data-state="active"]')?.textContent).toContain(
      SUMMARY.riskIfNotDone,
    );
  });

  it('removes overdue guidance from an already open summary after acknowledgement succeeds', async () => {
    await openIncident({ status: 'READY', summary: OVERDUE_SUMMARY });
    expect(container.textContent).toContain(OVERDUE_NOTICE);
    holdRefresh = true;

    await acknowledgeIncident();
    expect(acknowledgementInput).toEqual({ id: INCIDENT_ID });
    expect(container.textContent).toContain('ACKNOWLEDGED');
    expect(container.textContent).toContain(SUMMARY.whatIsWrong);

    await act(async () => sendHeldRefresh?.());
    expect(container.textContent).toContain(SUMMARY.whatToDo);
    expect(container.textContent).not.toContain(OVERDUE_NOTICE);
    expect(requestCount).toBe(2);
  });

  it('keeps overdue guidance and does not request another summary after acknowledgement fails', async () => {
    await openIncident({ status: 'READY', summary: OVERDUE_SUMMARY });
    rejectAcknowledge = true;

    await acknowledgeIncident();

    expect(acknowledgementInput).toEqual({ id: INCIDENT_ID });
    expect(container.textContent).toContain('NEW');
    expect(container.textContent).not.toContain('ACKNOWLEDGED');
    expect(container.textContent).toContain(OVERDUE_NOTICE);
    expect(requestCount).toBe(1);
  });

  it.each(['READY', 'PENDING'] as const)(
    'reads a fresh summary for a cached %s card after its pre-acknowledgement request settles',
    async cachedStatus => {
      const summaryOperation = createOperationDescriptor(getRequest(incidentMingoSummaryQuery), { id: INCIDENT_ID });
      environment.commitPayload(summaryOperation, {
        insight: { id: INCIDENT_ID, mingoSummary: { status: cachedStatus, summary: OVERDUE_SUMMARY } },
      });
      holdRefresh = true;

      await openIncident({ status: 'READY', summary: OVERDUE_SUMMARY });
      expect(container.textContent).toContain(OVERDUE_NOTICE);
      expect(requestCount).toBe(1);

      await acknowledgeIncident();
      expect(container.textContent).toContain('ACKNOWLEDGED');
      expect(container.textContent).toContain(OVERDUE_NOTICE);
      expect(requestCount).toBe(1);

      holdRefresh = false;
      await act(async () => sendHeldRefresh?.());
      await tick();

      expect(container.textContent).not.toContain(OVERDUE_NOTICE);
      expect(container.textContent).toContain(SUMMARY.whatToDo);
      expect(requestCount).toBeGreaterThan(1);

      await tick(30_000);
      await expectNoFurtherReads();
    },
  );

  it('updates the open summary after a transient refresh failure following acknowledgement', async () => {
    await openIncident({ status: 'READY', summary: OVERDUE_SUMMARY });
    rejectSummaryRefresh = true;

    await acknowledgeIncident();
    expect(container.textContent).toContain('ACKNOWLEDGED');
    expect(container.textContent).toContain(OVERDUE_NOTICE);
    expect(requestCount).toBe(2);

    rejectSummaryRefresh = false;
    await tick();
    expect(container.textContent).toContain(SUMMARY.whatToDo);
    expect(container.textContent).not.toContain(OVERDUE_NOTICE);
  });

  it('keeps showing the update in progress when a poll fails after the acknowledgement refresh', async () => {
    await openIncident({ status: 'PENDING', summary: OVERDUE_SUMMARY });
    stateAfterAcknowledge = { status: 'PENDING', summary: SUMMARY };

    await acknowledgeIncident();
    expect(container.textContent).toContain(SUMMARY.whatToDo);
    expect(requestCount).toBe(2);

    rejectSummaryRefresh = true;
    await tick();
    expect(requestCount).toBe(3);
    expect(summaryStatusText()).toBe('Updating summary…');
  });

  it('waits for the session to recover before refreshing the acknowledged summary', async () => {
    await openIncident({ status: 'READY', summary: OVERDUE_SUMMARY });
    markSessionPaused('transient');

    await acknowledgeIncident();
    expect(container.textContent).toContain('ACKNOWLEDGED');
    expect(container.textContent).toContain(OVERDUE_NOTICE);
    expect(requestCount).toBe(1);

    markSessionHealthy();
    await tick();
    expect(container.textContent).not.toContain(OVERDUE_NOTICE);
    expect(requestCount).toBe(2);
  });

  it('stops making requests after repeated refresh failures on a ready summary', async () => {
    await openIncident({ status: 'READY', summary: OVERDUE_SUMMARY });
    rejectSummaryRefresh = true;

    await acknowledgeIncident();
    await tick(30_000);
    expect(requestCount).toBeGreaterThan(2);
    expect(container.textContent).toContain(OVERDUE_NOTICE);

    await expectNoFurtherReads();
    expect(summaryStatusText()).toBe('Could not update the summary.');
  });

  // Acknowledge stands in for resolve and reopen: the frontend cannot tell which changes queue a new summary, so it
  // watches after each, and the backend serves the old summary until a scheduler pass queues the new one.
  describe('after a status change, while the old summary is still served', () => {
    const EARLIER = { ...SUMMARY, generatedAt: '2026-12-07T10:02:00Z' };
    const REGENERATED = {
      ...SUMMARY,
      whatIsWrong: 'One kiosk still exceeds the startup threshold.',
      generatedAt: '2026-12-07T10:05:00Z',
    };

    it('keeps reading past the old summary until the new one is generated, then stops', async () => {
      await openIncident({ status: 'READY', summary: SUMMARY });

      await acknowledgeIncident();
      expect(requestCount).toBe(2);

      state = { status: 'PENDING', summary: SUMMARY };
      await tick();
      expect(requestCount).toBe(3);
      expect(summaryStatusText()).toBe('Updating summary…');

      state = { status: 'READY', summary: REGENERATED };
      await tick();
      expect(container.textContent).toContain(REGENERATED.whatIsWrong);
      expect(container.querySelector(`time[datetime="${REGENERATED.generatedAt}"]`)).not.toBeNull();
      expect(summaryStatusText()).toBe('');

      await expectNoFurtherReads();
    });

    it('shows a new summary that replaced the old one between two reads', async () => {
      await openIncident({ status: 'READY', summary: SUMMARY });

      await acknowledgeIncident();
      await tick();
      expect(container.textContent).toContain(SUMMARY.whatIsWrong);

      state = { status: 'READY', summary: REGENERATED };
      await tick();
      expect(container.textContent).toContain(REGENERATED.whatIsWrong);
      expect(container.querySelector(`time[datetime="${REGENERATED.generatedAt}"]`)).not.toBeNull();

      await expectNoFurtherReads();
    });

    it('stops reading when no new summary comes within the follow-up window', async () => {
      await openIncident({ status: 'READY', summary: SUMMARY });

      await acknowledgeIncident();
      await tick(30_000);
      expect(requestCount).toBeGreaterThan(2);

      await expectNoFurtherReads();
      expect(container.textContent).toContain(SUMMARY.whatIsWrong);
      expect(summaryStatusText()).toBe('');
    });

    it.each([
      ['within', 0],
      ['after', 35_000],
    ])(
      'follows the new summary when an earlier one is still being generated at the change, finishing %s the window',
      async (_, generationTime) => {
        await openIncident({ status: 'PENDING', summary: SUMMARY });
        stateAfterAcknowledge = { status: 'PENDING', summary: SUMMARY };

        await acknowledgeIncident();
        await tick(generationTime);
        state = { status: 'READY', summary: EARLIER };
        await tick();
        expect(container.querySelector(`time[datetime="${EARLIER.generatedAt}"]`)).not.toBeNull();

        state = { status: 'PENDING', summary: EARLIER };
        await tick();
        expect(summaryStatusText()).toBe('Updating summary…');

        state = { status: 'READY', summary: REGENERATED };
        await tick();
        expect(container.textContent).toContain(REGENERATED.whatIsWrong);

        await expectNoFurtherReads();
      },
    );

    it('compares with the summary a read in flight at the change brings, not an older cached one', async () => {
      const summaryOperation = createOperationDescriptor(getRequest(incidentMingoSummaryQuery), { id: INCIDENT_ID });
      environment.commitPayload(summaryOperation, {
        insight: {
          id: INCIDENT_ID,
          mingoSummary: { status: 'READY', summary: { ...SUMMARY, generatedAt: '2026-12-07T09:00:00Z' } },
        },
      });
      holdRefresh = true;
      await openIncident({ status: 'READY', summary: SUMMARY });

      await acknowledgeIncident();
      holdRefresh = false;
      await act(async () => sendHeldRefresh?.());
      await tick();
      state = { status: 'READY', summary: REGENERATED };
      await tick();

      expect(container.textContent).toContain(REGENERATED.whatIsWrong);
    });

    it('keeps reading while the tab is hidden', async () => {
      await openIncident({ status: 'READY', summary: SUMMARY });
      await acknowledgeIncident();
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      try {
        act(() => document.dispatchEvent(new Event('visibilitychange')));
        state = { status: 'READY', summary: REGENERATED };
        await tick();
        expect(container.textContent).toContain(REGENERATED.whatIsWrong);
      } finally {
        visibility.mockRestore();
      }
    });

    it('does not report a failed update when a read fails after the old summary was read', async () => {
      await openIncident({ status: 'READY', summary: SUMMARY });

      await acknowledgeIncident();
      await tick();
      rejectSummaryRefresh = true;
      await tick(30_000);

      expect(requestCount).toBeGreaterThan(3);
      expect(summaryStatusText()).toBe('');
    });
  });

  it('loads the ready summary in place and stops polling after generation', async () => {
    await openIncident({ status: 'PENDING', summary: null });
    expect(container.textContent).toContain('Preparing Mingo summary');
    expect(container.textContent).toContain('Programs loaded at startup.');

    state = { status: 'READY', summary: SUMMARY };
    await tick();
    expect(container.textContent).toContain(SUMMARY.whatIsWrong);
    expect(container.textContent).not.toContain('Preparing Mingo summary');

    await tick(20_000);
    expect(requestCount).toBe(2);
  });

  it('still loads the summary when generation takes more than two minutes', async () => {
    await openIncident({ status: 'PENDING', summary: null });
    await tick(120_000);
    expect(container.textContent).toContain('Preparing Mingo summary');

    state = { status: 'READY', summary: SUMMARY };
    await tick(30_000);

    expect(container.textContent).toContain(SUMMARY.whatIsWrong);
    expect(container.textContent).not.toContain('Preparing Mingo summary');
  });

  it('loads the latest summary once on returning to a tab after a long absence', async () => {
    await openIncident({ status: 'PENDING', summary: null });
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      act(() => document.dispatchEvent(new Event('visibilitychange')));
      const requestsBeforeHide = requestCount;
      state = { status: 'READY', summary: SUMMARY };
      await tick(180_000);
      expect(requestCount).toBe(requestsBeforeHide);

      visibility.mockReturnValue('visible');
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('focus'));
      });

      expect(container.textContent).toContain(SUMMARY.whatIsWrong);
      expect(requestCount).toBe(requestsBeforeHide + 1);
    } finally {
      visibility.mockRestore();
    }
  });

  it('draws the whole card while the page waits, and nothing only one incident page has: no tabs, no read', () => {
    act(() => {
      root?.render(
        <RelayEnvironmentProvider environment={environment}>
          <LoadingWhen loading>
            <IncidentDetailsView incidentId={INCIDENT_ID} />
          </LoadingWhen>
        </RelayEnvironmentProvider>,
      );
    });

    const card = container.querySelector('[aria-label="Mingo incident summary"]');
    for (const label of ['Summarized by Mingo', 'What to do', 'Risk of doing it', 'Risk of not doing it']) {
      expect(card?.textContent).toContain(label);
    }
    expect(card?.getAttribute('aria-busy')).toBe('true');
    expect(card?.querySelector('h2 [aria-hidden="true"]')).not.toBeNull();
    expect(card?.querySelector('time')).toBeNull();
    expect(summaryStatusText()).toBe('');
    // `incident-groups` is unanswered: the finding's own parts below the summary wait for it.
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(card?.nextElementSibling).toBeNull();
    expect(requestCount).toBe(0);
  });

  it('keeps the previous summary visible if a refresh fails', async () => {
    await openIncident({ status: 'PENDING', summary: SUMMARY });
    expect(container.textContent).toContain(SUMMARY.whatIsWrong);
    expect(container.textContent).toContain('Updating summary');

    state = { status: 'FAILED', summary: SUMMARY };
    await tick();
    expect(container.textContent).toContain(SUMMARY.whatIsWrong);
    expect(container.textContent).toContain('Could not update the summary');

    await tick(20_000);
    expect(requestCount).toBe(2);
  });

  it('leaves incident metadata visible when no summary applies', async () => {
    await openIncident(null);
    const requestsAfterOpen = requestCount;
    expect(container.textContent).toContain('Programs loaded at startup.');
    expect(container.textContent).not.toContain('Summarized by Mingo');
    expect(container.querySelector('[aria-label="Mingo incident summary"] button')?.textContent).toBe('Fix with Mingo');

    await tick(20_000);
    expect(requestCount).toBe(requestsAfterOpen);
  });

  it('keeps the chat action available if the summary request fails', async () => {
    rejectInitialSummary = true;
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await openIncident(null);
      const summary = container.querySelector('[aria-label="Mingo incident summary"]');
      expect(summary?.textContent).toContain("Couldn't load the Mingo summary.");
      const buttons = summary ? [...summary.querySelectorAll('button')] : [];
      expect(buttons.map(button => button.textContent)).toEqual(['Retry', 'Fix with Mingo']);
    } finally {
      consoleError.mockRestore();
    }
  });

  it('keeps one refresh in flight and releases its subscription when the detail closes', async () => {
    await openIncident({ status: 'PENDING', summary: null });
    holdRefresh = true;

    await tick(15_000);
    expect(requestCount).toBe(2);

    act(() => root?.unmount());
    root = null;
    expect(cancelledRefresh).toBe(true);

    await tick(20_000);
    expect(requestCount).toBe(2);
  });
});
