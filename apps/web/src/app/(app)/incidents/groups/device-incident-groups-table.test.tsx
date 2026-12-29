/**
 * A device's Incidents tab with grouped incidents: what opened each incident, the Source funnel beside the Status one,
 * and each row's Mingo and open buttons. Over the real table, the real hooks and a fake network.
 *
 * What matters:
 * - a backend without `source` refuses the whole document, so with `incident-source` off neither the operation nor its
 *   variables may name it, whatever the URL says
 * - each funnel's counts follow the other's choice, and a choice starts the list at its first page
 * - "this device has never had an incident" is never said because of a chosen source
 * - without Manage on Incidents (RBAC) only Resolve closes: the rows still open, and Mingo stays as on the Incidents page
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { gridHeaderColumns, gridLoadingHeaderCells, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import type { FeatureFlagName } from '@/lib/feature-flags';
import { toGlobalId } from '@/lib/relay-id';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const mocks = vi.hoisted(() => ({
  router: { push: () => {}, replace: () => {}, back: () => {} },
  post: vi.fn(),
  openMingoDialog: vi.fn(),
  denied: new Set<string>(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => true,
}));
// Roles off, as every environment is today, unless a test denies a permission.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(mocks.denied),
);
// The chat API: which incidents have a chat already.
vi.mock('@/lib/api-client', async importOriginal => ({
  ...(await importOriginal<object>()),
  apiClient: { post: mocks.post },
}));
vi.mock('@/app/components/notifications/open-mingo-dialog', () => ({ openMingoDialog: mocks.openMingoDialog }));
// The auto-refresh (30s by default) waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// The agents' marks are drawn from their server identities, provided at the app's root: a stand-in here.
vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  AgentMark: () => <span data-mingo-mark />,
}));
vi.mock('./resolve-incident-group-dialog', () => ({ ResolveIncidentGroupDialog: () => null }));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const artifacts: Record<string, unknown> = {
    incidentGroupAffectedQuery: (await import('@/__generated__/incidentGroupAffectedQuery.graphql')).default,
    incidentGroupAffectedEntitiesQuery: (await import('@/__generated__/incidentGroupAffectedEntitiesQuery.graphql'))
      .default,
    insightGroupMemberFields_affected: (await import('@/__generated__/insightGroupMemberFields_affected.graphql'))
      .default,
    deviceIncidentGroupsTableQuery: (await import('@/__generated__/deviceIncidentGroupsTableQuery.graphql')).default,
    deviceIncidentGroupsTableSourceQuery: (await import('@/__generated__/deviceIncidentGroupsTableSourceQuery.graphql'))
      .default,
    deviceIncidentGroupsTable_incident: (await import('@/__generated__/deviceIncidentGroupsTable_incident.graphql'))
      .default,
    deviceIncidentGroupsTable_source: (await import('@/__generated__/deviceIncidentGroupsTable_source.graphql'))
      .default,
    insightGroupMemberFields_insight: (await import('@/__generated__/insightGroupMemberFields_insight.graphql'))
      .default,
    incidentMemberLabels_statusFacet: (await import('@/__generated__/incidentMemberLabels_statusFacet.graphql'))
      .default,
    insightChatPromptRelayQuery: (await import('@/__generated__/insightChatPromptRelayQuery.graphql')).default,
    useIncidentGroupActionsAcknowledgeMutation: (
      await import('@/__generated__/useIncidentGroupActionsAcknowledgeMutation.graphql')
    ).default,
    useIncidentGroupActionsSnoozeMutation: (
      await import('@/__generated__/useIncidentGroupActionsSnoozeMutation.graphql')
    ).default,
    useIncidentGroupActionsResolveMutation: (
      await import('@/__generated__/useIncidentGroupActionsResolveMutation.graphql')
    ).default,
    useIncidentGroupActionsResolveDevicesMutation: (
      await import('@/__generated__/useIncidentGroupActionsResolveDevicesMutation.graphql')
    ).default,
  };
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

import { useMingoLauncherStore } from '../../mingo/stores/mingo-launcher-store';
import { DeviceIncidentGroupsTable } from './device-incident-groups-table';
import { IncidentGroupAffected } from './incident-group-affected';

const finding = (id: string, title: string, source: string, insightGroupId: string | null) => ({
  __typename: 'Insight',
  id: toGlobalId('Insight', id),
  title,
  type: 'IT',
  source,
  severity: 'MEDIUM',
  status: 'NEW',
  insightGroupId,
  cleared: false,
  clearedAt: null,
  joinedAt: '2026-12-18T10:15:00Z',
  machineId: 'm-1',
  machine: { id: 'machine-1', nickname: null, hostname: 'NW-LT-007', displayName: null, type: 'LAPTOP' },
  thresholds: null,
});

const facet = (counts: Record<string, number>) =>
  Object.entries(counts).map(([value, count]) => ({ value, label: value, count }));

const answerWith = (edges: object[], statuses: Record<string, number>, sources: Record<string, number>) => ({
  insights: {
    edges: edges.map(node => ({ node })),
    pageInfo: { startCursor: 'c-1', endCursor: 'c-2', hasNextPage: true, hasPreviousPage: false },
  },
  insightFilters: { statuses: facet(statuses), sources: facet(sources) },
});

const TWO_INCIDENTS = answerWith(
  [
    finding('i-1', 'Turn off Windows Spotlight', 'PROFILE_FAILED', 'g-1'),
    finding('i-2', "Drive C: isn't encrypted", 'CHECK_FAILED', null),
  ],
  { NEW: 2, RESOLVED: 3 },
  { PROFILE_FAILED: 1, CHECK_FAILED: 1 },
);

interface SeenRequest {
  name: string;
  text: string;
  variables: Record<string, unknown>;
}

let requests: SeenRequest[] = [];
let answer: object = TWO_INCIDENTS;
let container: HTMLDivElement;
let root: Root;

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });

/** Grouping and the grid table are on, and the named flags on top of them. */
function answerFlags(...on: FeatureFlagName[]) {
  answerFeatureFlags({
    insights: true,
    'incident-groups': true,
    'data-table-grid': true,
    ...Object.fromEntries(on.map(name => [name, true])),
  });
}
const SOURCE_ON: FeatureFlagName[] = ['incident-affected', 'incident-source'];

async function render({ unanswered = false, affected = false } = {}) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, text: request.text ?? '', variables });
      const data =
        request.name === 'insightChatPromptRelayQuery' ? { insightChatPrompt: 'Investigate this.' } : await answer;
      return { data: data as never };
    }),
    store: new Store(new RecordSource()),
  });
  const client = new QueryClient();
  const draw = (waiting: boolean) =>
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <RelayEnvironmentProvider environment={environment}>
            {affected ? (
              <IncidentGroupAffected insightGroupId="g-1" open onResolveDevice={vi.fn()} />
            ) : (
              <DeviceIncidentGroupsTable machineId="m-1" emptyState={<div data-never-had-one />} unanswered={waiting} />
            )}
          </RelayEnvironmentProvider>
        </QueryClientProvider>,
      ),
    );
  draw(unanswered);
  await settle();
  return { redraw: draw };
}

const openAt = (search: string) => window.history.replaceState(null, '', `/devices/details${search}`);
const lists = () => requests.filter(request => request.name.startsWith('deviceIncidentGroupsTable'));
const urlParams = () => Object.fromEntries(new URLSearchParams(window.location.search));
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].filter(
    element => element.getAttribute('aria-label') === name || element.textContent === name,
  );
async function click(element: HTMLElement | undefined) {
  expect(element).toBeTruthy();
  act(() => element?.click());
  await settle();
}
/** The open funnel's options, each "label count". */
const funnelOptions = () =>
  [...document.querySelectorAll('[role="checkbox"]')].map(box => {
    const row = box.closest('label') ?? box.parentElement;
    return row?.textContent;
  });

beforeEach(() => {
  stubLayoutApis();
  openAt('?id=dev-1&tab=incidents');
  requests = [];
  answer = TWO_INCIDENTS;
  mocks.post.mockReset().mockResolvedValue({ ok: true, data: { data: { activeIncidentDialog: null } } });
  mocks.openMingoDialog.mockReset();
  mocks.denied.clear();
  useMingoLauncherStore.setState({ dockMounted: true });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

it('lists a device once, keeping the raw findings available on a fresh page', async () => {
  answerFlags();
  openAt('?id=g-1&tab=affected&affectedCursor=c-20&affectedPage=2');
  const first = finding('i-1', 'Download', 'CHECK_FAILED', 'g-1');
  const second = finding('i-2', 'Download', 'CHECK_FAILED', 'g-1');
  answer = answerWith([second], { NEW: 1 }, {});
  await render({ affected: true });
  const pages = () => requests.filter(request => request.name === 'incidentGroupAffectedQuery');
  expect(pages()[0].variables.after).toBe('c-20');
  expect(pages()[0].variables.filter).toEqual({ insightGroupIds: ['g-1'], distinctIncidentDevices: true });
  expect(button('Device actions')).toHaveLength(1);
  answer = answerWith([first, second], { NEW: 2 }, {});
  await click(container.querySelector<HTMLElement>('[role="switch"]') ?? undefined);
  expect(pages().at(-1)?.variables).toMatchObject({
    filter: { insightGroupIds: ['g-1'], distinctIncidentDevices: false },
    after: null,
  });
  expect(button('Device actions')).toHaveLength(2);
});

describe('Source with incident-source on', () => {
  it('says what opened each incident, between the incident and its severity', async () => {
    answerFlags(...SOURCE_ON);
    await render();

    expect(lists().map(request => request.name)).toEqual(['deviceIncidentGroupsTableSourceQuery']);
    expect(gridHeaderColumns(container)).toEqual(['incident', 'source', 'severity', 'status', 'joined']);
    const cells = [...container.querySelectorAll('[data-grid-body] [data-grid-col="source"]')];
    expect(cells.map(cell => cell.textContent)).toEqual(['MDM', 'Check']);
  });

  it('says it in the card rows too', async () => {
    answerFlags(...SOURCE_ON);
    answerFeatureFlags({ ...useFeatureFlagsStore.getState().flags, 'data-table-grid': false });
    await render();

    expect(container.querySelector('[data-grid-body]')).toBeNull();
    expect(container.textContent).toContain('MDM');
    expect(container.textContent).toContain('Check');
    expect(button('Fix with Mingo')).toHaveLength(2);
  });

  it('offers every source with its count, 0 for one the device has none of', async () => {
    answerFlags(...SOURCE_ON);
    await render();
    await click(button('Filter by Source')[0]);

    expect(funnelOptions()).toEqual(['Check1', 'Anomaly0', 'Policy0', 'MDM1', 'App update0', 'OS update0']);
  });

  it('narrows by the chosen source from its first page, in one URL write, and keeps the Status choice', async () => {
    answerFlags(...SOURCE_ON);
    openAt('?id=dev-1&cursor=other&incidentsStatus=RESOLVED&incidentsCursor=c-40&incidentsPage=3');
    await render();
    expect(lists().at(-1)?.variables).toMatchObject({ after: 'c-40' });

    const pushState = vi.spyOn(window.history, 'pushState');
    await click(button('Filter by Source')[0]);
    await click([...document.querySelectorAll<HTMLElement>('[role="checkbox"]')][3]);
    await click(button('Apply')[0]);
    expect(pushState).toHaveBeenCalledTimes(1);
    pushState.mockRestore();

    expect(urlParams()).toEqual({
      id: 'dev-1',
      cursor: 'other',
      incidentsStatus: 'RESOLVED',
      incidentsSource: 'PROFILE_FAILED',
    });
    expect(lists().at(-1)?.variables).toMatchObject({
      filter: {
        machineIds: ['m-1'],
        distinctIncidentDevices: true,
        statuses: ['RESOLVED', 'ARCHIVED'],
        sources: ['PROFILE_FAILED'],
      },
      after: null,
    });
  });

  it("reads the URL's choices after a reload, page and all, unknown sources left out", async () => {
    answerFlags(...SOURCE_ON);
    openAt('?incidentsSource=PROFILE_FAILED&incidentsSource=NOPE&incidentsCursor=c-40&incidentsPage=3');
    await render();

    const filter = {
      machineIds: ['m-1'],
      distinctIncidentDevices: true,
      statuses: ['NEW', 'ACKNOWLEDGED', 'SNOOZED'],
      sources: ['PROFILE_FAILED'],
    };
    // The facets are counted under the same filter: the server leaves out of each count that facet's own part.
    expect(lists().map(request => request.variables)).toEqual([
      { filter, facetFilter: filter, first: 20, after: 'c-40', last: null, before: null },
    ]);
  });

  it('keeps the table and its funnels when the chosen source has no incident here', async () => {
    answerFlags(...SOURCE_ON);
    answer = answerWith([], {}, { CHECK_FAILED: 1 });
    openAt('?incidentsSource=POLICY_FAILED');
    await render();

    expect(container.querySelector('[data-never-had-one]')).toBeNull();
    expect(container.textContent).toContain('No open incident on this device has this source.');
    expect(button('Filter by Source')).toHaveLength(1);
  });

  it('says the device never had an incident when no source is chosen and nothing is counted', async () => {
    answerFlags(...SOURCE_ON);
    answer = answerWith([], {}, {});
    await render();

    expect(container.querySelector('[data-never-had-one]')).not.toBeNull();
  });
});

describe('without incident-source', () => {
  it.each<{ on: FeatureFlagName[] }>([
    { on: [] },
    { on: ['incident-affected'] },
    // A backend that serves the source serves what an incident affects: one without the other is not a state to ask for.
    { on: ['incident-source'] },
  ])('asks for no source and draws no column with $on on', async ({ on }) => {
    answerFlags(...on);
    openAt('?incidentsSource=PROFILE_FAILED');
    await render();

    expect(lists().map(request => request.name)).toEqual(['deviceIncidentGroupsTableQuery']);
    expect(lists()[0].text).not.toMatch(/\bsources?\b/);
    expect(lists()[0].variables).toMatchObject({
      filter: { machineIds: ['m-1'], distinctIncidentDevices: true, statuses: ['NEW', 'ACKNOWLEDGED', 'SNOOZED'] },
      facetFilter: { machineIds: ['m-1'], distinctIncidentDevices: true },
    });
    expect(lists()[0].variables.filter).not.toHaveProperty('sources');
    expect(gridHeaderColumns(container)).toEqual(['incident', 'severity', 'status', 'joined']);
  });

  it('asks for nothing until the flags answer, then once, with the source the URL names', async () => {
    openAt('?incidentsSource=PROFILE_FAILED&incidentsCursor=c-40&incidentsPage=3');
    const { redraw } = await render({ unanswered: true });
    expect(requests).toEqual([]);
    expect(container.textContent).not.toContain('Source');

    act(() => answerFlags(...SOURCE_ON));
    redraw(false);
    await settle();

    expect(lists().map(request => request.name)).toEqual(['deviceIncidentGroupsTableSourceQuery']);
    expect(lists()[0].variables).toMatchObject({ filter: { sources: ['PROFILE_FAILED'] }, after: 'c-40' });
  });

  it.each([
    { on: SOURCE_ON, columns: 5 },
    { on: [], columns: 4 },
  ])('draws the loading form with the columns the rows will have ($columns)', async ({ on, columns }) => {
    answerFlags(...on);
    answer = new Promise(() => {});
    await render();

    expect(gridLoadingHeaderCells(container)).toHaveLength(columns);
    for (const name of ['Mingo', 'Open in new tab']) expect(button(name)[0].disabled).toBe(true);
  });
});

describe("a row's buttons", () => {
  it('Fix with Mingo asks for the prompt of the incident, not of the finding', async () => {
    const draftToMingo = vi.fn();
    useMingoLauncherStore.setState({ draftToMingo });
    answerFlags(...SOURCE_ON);
    await render();
    await click(button('Fix with Mingo')[0]);

    expect(requests.at(-1)).toMatchObject({
      name: 'insightChatPromptRelayQuery',
      variables: { id: toGlobalId('InsightGroup', 'g-1') },
    });
    expect(draftToMingo).toHaveBeenCalledWith({ text: 'Investigate this.', mentions: [] });
  });

  it('a finding outside any incident is asked about by its own id', async () => {
    useMingoLauncherStore.setState({ draftToMingo: vi.fn() });
    answerFlags(...SOURCE_ON);
    await render();
    await click(button('Fix with Mingo')[1]);

    expect(requests.at(-1)?.variables).toEqual({ id: toGlobalId('Insight', 'i-2') });
  });

  it('an incident with a chat reopens it', async () => {
    mocks.post.mockImplementation(async (_url: string, body: { variables: { incidentId: string } }) => ({
      ok: true,
      data: { data: { activeIncidentDialog: body.variables.incidentId === 'g-1' ? { dialogId: 'dialog-1' } : null } },
    }));
    answerFlags(...SOURCE_ON);
    await render();
    // The rows, then the lookup of their chats.
    await settle();
    await click(button('Open Mingo Session')[0]);

    expect(mocks.openMingoDialog).toHaveBeenCalledWith('dialog-1');
    expect(button('Fix with Mingo')).toHaveLength(1);
  });

  it('are there with incident-source off too', async () => {
    answerFlags();
    await render();

    expect(button('Fix with Mingo')).toHaveLength(2);
    expect(button('Open in new tab')).toHaveLength(2);
  });

  it('have none of Mingo for a person without it, loading or loaded, and no chat is looked up', async () => {
    mocks.denied.add('MINGO_VIEW');
    answerFlags(...SOURCE_ON);
    await render({ unanswered: true });
    expect(button('Mingo')).toEqual([]);
    await render();
    expect(button('Open in new tab')).toHaveLength(2);
    expect([...button('Fix with Mingo'), ...button('Open Mingo Session')]).toEqual([]);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('open leads where the row leads: the incident, or the finding no incident took in', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    answerFlags(...SOURCE_ON);
    await render();
    await click(button('Open in new tab')[0]);
    await click(button('Open in new tab')[1]);

    const opened = open.mock.calls.map(([url]) => String(url));
    open.mockRestore();
    expect(opened).toEqual([
      expect.stringContaining(`/incidents/details?id=${toGlobalId('InsightGroup', 'g-1')}`),
      expect.stringContaining(`/incidents/details?id=${toGlobalId('Insight', 'i-2')}`),
    ]);
  });
});

describe("a row's actions for a role without Manage on Incidents", () => {
  /** Opens the first row's ⋯ menu the way a keyboard does, and returns its rows: what each says, and whether it is off. */
  function firstRowMenu() {
    const trigger = container.querySelector<HTMLButtonElement>('[data-grid-body] button[aria-haspopup="menu"]');
    act(() => {
      trigger?.focus();
      trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    return [...document.querySelectorAll('[role="menuitem"]')].map(item => [
      item.textContent,
      item.getAttribute('aria-disabled') === 'true',
    ]);
  }

  it('Resolve is off with the reason; the incident still opens, and Mingo stays', async () => {
    mocks.denied.add('INCIDENTS_MANAGE');
    answerFlags(...SOURCE_ON);
    await render();

    expect(button('Fix with Mingo').map(element => element.disabled)).toEqual([false, false]);
    expect(button('Open in new tab').map(element => element.disabled)).toEqual([false, false]);
    expect(firstRowMenu()).toEqual([
      ['Resolve Finding…Needs INCIDENTS_MANAGE', true],
      ['Open Incident', false],
    ]);
  });

  it('with it, both are on', async () => {
    answerFlags(...SOURCE_ON);
    await render();

    expect(firstRowMenu()).toEqual([
      ['Resolve Finding…', false],
      ['Open Incident', false],
    ]);
  });
});
