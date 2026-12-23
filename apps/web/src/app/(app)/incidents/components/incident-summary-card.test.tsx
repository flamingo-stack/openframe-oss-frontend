/**
 * The summary card's third cell: how often the detecting query runs, or, for an incident no query detected (a Windows
 * MDM profile the device refused), what opened it. Over the real card and a fake network.
 *
 * What matters: a backend without `source` refuses the whole document, so nothing asks for it with `incident-source`
 * off; and an incident with an interval never pays for the second read.
 */

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

vi.mock('./incident-assignee', () => ({ IncidentAssignee: () => <span>Unassigned</span> }));
vi.mock('./incident-attack-technique-row', () => ({ IncidentAttackTechniqueRow: () => null }));
vi.mock('./incident-check-row', () => ({ IncidentCheckRow: () => null }));
vi.mock('./incident-profile-row', () => ({ IncidentProfileRow: () => null }));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const artifacts: Record<string, unknown> = {
    incidentDetailRelayQuery: (await import('@/__generated__/incidentDetailRelayQuery.graphql')).default,
    incidentIntervalCellSourceQuery: (await import('@/__generated__/incidentIntervalCellSourceQuery.graphql')).default,
    insightFields_insight: (await import('@/__generated__/insightFields_insight.graphql')).default,
    insightRowFields_insight: (await import('@/__generated__/insightRowFields_insight.graphql')).default,
    insightTransitions_query: (await import('@/__generated__/insightTransitions_query.graphql')).default,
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

import { IncidentSummaryCard } from './incident-summary-card';

const incident = (interval: number | null) => ({
  __typename: 'Insight',
  id: 'insight-1',
  insightGroupId: null,
  title: 'Turn off Windows Spotlight',
  description: 'Resolves itself once the device reports the profile as Verified.',
  interval,
  queryResult: null,
  type: 'IT',
  severity: 'MEDIUM',
  status: 'NEW',
  snoozedUntil: null,
  detectedAt: '2026-12-18T10:15:00Z',
  machineId: 'm-1',
  machine: { id: 'machine-1', nickname: null, hostname: 'NW-LT-007', displayName: null, type: 'LAPTOP' },
  organizationId: 'org-1',
  organization: { id: 'organization-1', name: 'Northwind Logistics', image: null },
  assigneeId: null,
  assignee: null,
});

let requests: string[] = [];
let sourceAnswer: () => object = () => ({ data: { insight: { id: 'insight-1', source: 'PROFILE_FAILED' } } });
let container: HTMLDivElement;
let root: Root;

async function render(interval: number | null, { loading = false } = {}) {
  const environment = new Environment({
    network: Network.create(async request => {
      requests.push(request.name);
      return (
        request.name === 'incidentIntervalCellSourceQuery'
          ? sourceAnswer()
          : { data: { insight: incident(interval), insightStatusTransitions: [] } }
      ) as never;
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <LoadingWhen loading={loading}>
          <IncidentSummaryCard incidentId="insight-1" onAssignmentChanged={() => undefined} />
        </LoadingWhen>
      </RelayEnvironmentProvider>,
    ),
  );
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
}

/** The value over the label, or undefined when the card has no such cell. */
const valueOver = (label: string) =>
  [...container.querySelectorAll('p')].find(element => element.textContent === label)?.previousElementSibling
    ?.textContent;

beforeEach(() => {
  requests = [];
  sourceAnswer = () => ({ data: { insight: { id: 'insight-1', source: 'PROFILE_FAILED' } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

describe("the summary card's Interval cell", () => {
  it('says what opened an incident that has no interval', async () => {
    answerFeatureFlags({ 'incident-source': true });
    await render(null);

    expect(valueOver('Source')).toBe('MDM');
    expect(valueOver('Interval')).toBeUndefined();
  });

  it('keeps the interval of an incident a query detected, with no second read', async () => {
    answerFeatureFlags({ 'incident-source': true });
    await render(3600);

    expect(valueOver('Interval')).toMatch(/1/);
    expect(valueOver('Source')).toBeUndefined();
    expect(requests).toEqual(['incidentDetailRelayQuery']);
  });

  it('is an empty interval, and asks for no source, with the flag off', async () => {
    answerFeatureFlags({ 'incident-source': false });
    await render(null);

    expect(valueOver('Interval')).toBe('—');
    expect(valueOver('Source')).toBeUndefined();
    expect(requests).toEqual(['incidentDetailRelayQuery']);
  });

  it('keeps the card when the source cannot be read', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    answerFeatureFlags({ 'incident-source': true });
    sourceAnswer = () => ({ data: null, errors: [{ message: 'no source' }] });
    await render(null);
    error.mockRestore();

    expect(valueOver('Source')).toBe('—');
    expect(valueOver('Category')).toBe('IT');
  });

  it('stays a bar, label and all, while the flag has not answered for an incident with no interval', async () => {
    await render(null);
    expect(valueOver('Category')).toBe('IT');
    expect(container.textContent).not.toMatch(/Interval|Source/);
    expect(requests).toEqual(['incidentDetailRelayQuery']);

    await act(async () => {
      answerFeatureFlags({ 'incident-source': true });
      await new Promise(resolve => setTimeout(resolve, 10));
    });
    expect(valueOver('Source')).toBe('MDM');
  });

  it('names an interval it has without waiting for the flag', async () => {
    await render(3600);

    expect(valueOver('Interval')).toMatch(/1/);
  });

  it.each([
    { flag: undefined, names: false },
    { flag: true, names: false },
    { flag: false, names: true },
  ])('while loading names the cell only where the record cannot change it (flag $flag)', async ({ flag, names }) => {
    if (flag !== undefined) answerFeatureFlags({ 'incident-source': flag });
    await render(null, { loading: true });

    expect(container.textContent?.includes('Interval')).toBe(names);
    expect(container.textContent).not.toContain('Source');
    expect(requests).toEqual([]);
  });
});
