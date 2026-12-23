/**
 * What opened a grouped incident (CU-17tkuw6h6hq), in the list and on the incident's page. Over the real table, the real
 * hook and a fake network.
 *
 * What matters: a backend without `source` refuses the whole document, so with `incident-source` off neither the
 * operation nor its variables may name it, whatever the URL says.
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import type { FeatureFlagName } from '@/lib/feature-flags';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {} }));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => true,
}));
// Who may see and change this is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
// The auto-refresh (30s by default) waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('./incident-group-assignee', () => ({ IncidentGroupAssignee: () => <span>Unassigned</span> }));
vi.mock('./use-incident-group-customers', () => ({ useIncidentGroupCustomers: () => [] }));
vi.mock('./resolve-incident-group-dialog', () => ({ ResolveIncidentGroupDialog: () => null }));
vi.mock('../components/snooze-incident-modal', () => ({ SnoozeIncidentModal: () => null }));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const artifacts: Record<string, unknown> = {
    incidentGroupsPagesQuery: (await import('@/__generated__/incidentGroupsPagesQuery.graphql')).default,
    incidentGroupsPagesAffectedQuery: (await import('@/__generated__/incidentGroupsPagesAffectedQuery.graphql'))
      .default,
    incidentGroupsPagesSourceQuery: (await import('@/__generated__/incidentGroupsPagesSourceQuery.graphql')).default,
    useIncidentGroupQuery: (await import('@/__generated__/useIncidentGroupQuery.graphql')).default,
    useIncidentGroupSourceQuery: (await import('@/__generated__/useIncidentGroupSourceQuery.graphql')).default,
    insightGroupRowFields_insightGroup: (await import('@/__generated__/insightGroupRowFields_insightGroup.graphql'))
      .default,
    insightGroupRowFields_affected: (await import('@/__generated__/insightGroupRowFields_affected.graphql')).default,
    insightGroupRowFields_source: (await import('@/__generated__/insightGroupRowFields_source.graphql')).default,
    insightGroupFields_insightGroup: (await import('@/__generated__/insightGroupFields_insightGroup.graphql')).default,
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

import { incidentGroupColumns } from './incident-groups-columns';
import { IncidentGroupsTable } from './incident-groups-table';
import { useIncidentGroup } from './use-incident-group';

const group = (id: string, title: string, source: string) => ({
  __typename: 'InsightGroup',
  id,
  insightGroupId: `raw-${id}`,
  title,
  check: null,
  type: 'SECURITY',
  source,
  severity: 'HIGH',
  status: 'NEW',
  snoozedUntil: null,
  acknowledgedAt: null,
  acknowledgedByName: null,
  acknowledgedUntil: null,
  resolvedBySystem: false,
  autoResolvedAt: null,
  detectedAt: '2026-12-18T10:15:00Z',
  lastDetectedAt: null,
  deviceCount: 1,
  affectedCount: 1,
  firstAffected: { type: 'DEVICE', entityId: 'm-1', name: 'reception-01' },
  organizationId: 'org-1',
  organization: { id: 'organization-1', name: 'Acme Logistics', image: null },
  assigneeId: null,
  assignee: null,
});

const LIST = {
  insightGroups: {
    edges: [
      { node: group('g-1', 'Disk is not encrypted', 'CHECK_FAILED') },
      { node: group('g-2', 'Update did not install', 'OS_UPDATE_FAILED') },
    ],
    pageInfo: { startCursor: 'c-1', endCursor: 'c-2', hasNextPage: false, hasPreviousPage: false },
  },
};

interface SeenRequest {
  name: string;
  text: string;
  variables: Record<string, unknown>;
}

let requests: SeenRequest[] = [];
let container: HTMLDivElement;
let root: Root;

/** Grouping is on, and the named flags on top of it. */
function answerFlags(...on: FeatureFlagName[]) {
  answerFeatureFlags({
    insights: true,
    'incident-groups': true,
    ...Object.fromEntries(on.map(name => [name, true])),
  });
}

async function render(element: ReactElement) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, text: request.text ?? '', variables });
      const data = request.name.startsWith('useIncidentGroup')
        ? { insightGroup: LIST.insightGroups.edges[1].node }
        : LIST;
      return { data: data as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
}

const openAt = (search: string) => window.history.replaceState(null, '', `/incidents${search}`);
const lastFilter = () => requests.at(-1)?.variables.filter as Record<string, unknown>;

beforeEach(() => {
  stubLayoutApis();
  openAt('');
  requests = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

describe('the grouped list', () => {
  it.each(['cards', 'grid'])('says what opened each incident (%s)', async layout => {
    answerFlags('incident-affected', 'incident-source', ...(layout === 'grid' ? (['data-table-grid'] as const) : []));
    await render(<IncidentGroupsTable tab="current" unanswered={false} />);

    expect(requests.map(request => request.name)).toEqual(['incidentGroupsPagesSourceQuery']);
    expect(container.textContent).toContain('Source');
    expect(container.textContent).toContain('Check');
    expect(container.textContent).toContain('OS update');
  });

  it("filters by the URL's sources together with the other funnels, unknown ones left out", async () => {
    answerFlags('incident-affected', 'incident-source');
    openAt('?source=OS_UPDATE_FAILED&source=CHECK_FAILED&source=NOPE&severity=HIGH');
    await render(<IncidentGroupsTable tab="current" unanswered={false} />);

    expect(lastFilter()).toEqual({
      statuses: ['NEW', 'ACKNOWLEDGED'],
      sources: ['OS_UPDATE_FAILED', 'CHECK_FAILED'],
      severities: ['HIGH'],
    });
  });

  it('sends no sources for an empty funnel', async () => {
    answerFlags('incident-affected', 'incident-source');
    await render(<IncidentGroupsTable tab="current" unanswered={false} />);

    expect(lastFilter()).not.toHaveProperty('sources');
  });

  it.each<{ on: FeatureFlagName[]; name: string }>([
    { on: ['incident-affected'], name: 'incidentGroupsPagesAffectedQuery' },
    { on: [], name: 'incidentGroupsPagesQuery' },
    // A backend that serves the source serves what an incident affects: one without the other is not a state to ask for.
    { on: ['incident-source'], name: 'incidentGroupsPagesQuery' },
  ])('asks for no source and draws no column with $on on', async ({ on, name }) => {
    answerFlags(...on);
    openAt('?source=CHECK_FAILED');
    await render(<IncidentGroupsTable tab="current" unanswered={false} />);

    expect(requests.map(request => request.name)).toEqual([name]);
    expect(requests[0].text).not.toMatch(/\bsources?\b/);
    expect(lastFilter()).not.toHaveProperty('sources');
    expect(container.textContent).toContain('Disk is not encrypted');
    expect(container.textContent).not.toContain('Source');
  });
});

describe('the cards between 1024 and 1280px of content', () => {
  const hiddenUnder = (withSource: boolean) => {
    const columns = incidentGroupColumns({
      options: null,
      statusLocked: false,
      renderRowActions: () => null,
      affected: true,
      withSource,
    });
    return columns.find(column => 'id' in column && column.id === 'assigneeId')?.meta?.hideAt;
  };

  it('give Assigned up for Source, so the incident keeps its title', () => {
    expect(hiddenUnder(true)).toBe('xl');
    expect(hiddenUnder(false)).toBe('lg');
  });
});

describe("the incident's page", () => {
  function Probe() {
    return <span>{`source: ${useIncidentGroup('g-2').source ?? 'none'}`}</span>;
  }

  it('reads what opened the incident', async () => {
    answerFlags('incident-affected', 'incident-source');
    await render(<Probe />);

    expect(requests.map(request => request.name)).toEqual(['useIncidentGroupSourceQuery']);
    expect(container.textContent).toBe('source: OS_UPDATE_FAILED');
  });

  it('asks for no source with the flag off', async () => {
    answerFlags('incident-affected');
    await render(<Probe />);

    expect(requests.map(request => request.name)).toEqual(['useIncidentGroupQuery']);
    expect(requests[0].text).not.toMatch(/\bsource\b/);
    expect(container.textContent).toBe('source: none');
  });
});
