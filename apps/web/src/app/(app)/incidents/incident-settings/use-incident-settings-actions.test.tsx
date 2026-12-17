import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import {
  createOperationDescriptor,
  Environment,
  fetchQuery,
  type GraphQLTaggedNode,
  Network,
  RecordSource,
  Store,
} from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import customerQuery, {
  type customerIncidentSettingsTabQuery$data,
} from '@/__generated__/customerIncidentSettingsTabQuery.graphql';
import tenantQuery, {
  type tenantIncidentSettingsQuery$data,
} from '@/__generated__/tenantIncidentSettingsQuery.graphql';
import { toIncidentSettings } from './incident-settings-fields';
import { useIncidentSettingsActions } from './use-incident-settings-actions';

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const names = [
    'incidentSettingsFields_settings',
    'useIncidentSettingsActionsResponseTimesMutation',
    'useIncidentSettingsActionsTicketsMutation',
    'useIncidentSettingsActionsResetMutation',
  ];
  const loaded = await Promise.all([
    import('@/__generated__/incidentSettingsFields_settings.graphql'),
    import('@/__generated__/useIncidentSettingsActionsResponseTimesMutation.graphql'),
    import('@/__generated__/useIncidentSettingsActionsTicketsMutation.graphql'),
    import('@/__generated__/useIncidentSettingsActionsResetMutation.graphql'),
  ]);
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index]?.default]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:query|mutation|fragment)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

const toast = vi.fn();
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast }),
}));

const ORG = 'org-1';

const settings = (organizationId: string | null, source: 'DEFAULT' | 'OWN', critical: number | null) => ({
  organizationId,
  responseTimes: {
    source,
    acknowledgementLasts: [
      { severity: 'CRITICAL', minutes: critical },
      { severity: 'HIGH', minutes: 240 },
    ],
  },
  tickets: { source, autoTicketMinSeverity: source === 'OWN' ? 'HIGH' : null },
});

/** What the backend answers: the pages' reads, then each mutation as the scope's settings after it. */
const backend = { answers: new Map<string, unknown>(), sent: [] as { name: string; variables: unknown }[] };
let environment: Environment;

beforeEach(() => {
  toast.mockReset();
  backend.sent.length = 0;
  backend.answers = new Map<string, unknown>([
    ['customerIncidentSettingsTabQuery', { organizationIncidentSettings: settings(ORG, 'DEFAULT', 30) }],
    [
      'tenantIncidentSettingsQuery',
      { incidentSettings: settings(null, 'DEFAULT', 30), organizationIncidentSettingsOverview: [] },
    ],
  ]);
  environment = new Environment({
    network: Network.create(async (request, variables) => {
      backend.sent.push({ name: request.name, variables });
      return { data: backend.answers.get(request.name) as never };
    }),
    store: new Store(new RecordSource()),
  });
});

const roots: Root[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
});

/** The hook rendered under the test's environment; `result.current` is its latest return. */
function renderActions(organizationId: string | null, customerName?: string) {
  const result = { current: undefined as unknown as ReturnType<typeof useIncidentSettingsActions> };
  function Probe() {
    result.current = useIncidentSettingsActions(organizationId, customerName);
    return null;
  }
  const root = createRoot(document.createElement('div'));
  roots.push(root);
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <Probe />
      </RelayEnvironmentProvider>,
    ),
  );
  return { result };
}

/** What a page reads from the store for its query, as it would render it. */
function read<T>(query: GraphQLTaggedNode & { params: unknown }, variables: Record<string, unknown>): T {
  return environment.lookup(createOperationDescriptor(query as never, variables).fragment).data as T;
}

describe('useIncidentSettingsActions', () => {
  it("rewrites the customer's settings the tab reads with the answer", async () => {
    await fetchQuery(environment, customerQuery, { organizationId: ORG }).toPromise();
    backend.answers.set('useIncidentSettingsActionsResponseTimesMutation', {
      updateIncidentResponseTimes: settings(ORG, 'OWN', 60),
    });
    const { result } = renderActions(ORG, 'Acme');

    await act(async () => {
      result.current.saveResponseTimes(
        [
          { severity: 'CRITICAL', minutes: 60 },
          { severity: 'HIGH', minutes: 240 },
        ],
        'Critical: an acknowledgement lasts 1 h',
      );
    });

    expect(backend.sent.at(-1)).toEqual({
      name: 'useIncidentSettingsActionsResponseTimesMutation',
      variables: {
        organizationId: ORG,
        input: {
          acknowledgementLasts: [
            { severity: 'CRITICAL', minutes: 60 },
            { severity: 'HIGH', minutes: 240 },
          ],
        },
      },
    });
    const data = read<customerIncidentSettingsTabQuery$data>(customerQuery, { organizationId: ORG });
    const after = toIncidentSettings(data.organizationIncidentSettings);
    expect(after.responseTimes).toEqual({
      own: true,
      lasts: [
        { severity: 'CRITICAL', minutes: 60 },
        { severity: 'HIGH', minutes: 240 },
      ],
    });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success', description: 'Acme' }));
  });

  it('rewrites the tenant defaults the tenant page reads, and leaves out organizationId', async () => {
    await fetchQuery(environment, tenantQuery, {}).toPromise();
    backend.answers.set('useIncidentSettingsActionsTicketsMutation', {
      updateIncidentTicketSettings: {
        ...settings(null, 'DEFAULT', 30),
        tickets: { source: 'DEFAULT', autoTicketMinSeverity: 'CRITICAL' },
      },
    });
    const { result } = renderActions(null);

    await act(async () => {
      result.current.saveTickets('CRITICAL', 'Tickets for Critical incidents');
    });

    expect(backend.sent.at(-1)?.variables).toEqual({
      organizationId: null,
      input: { autoTicketMinSeverity: 'CRITICAL' },
    });
    const data = read<tenantIncidentSettingsQuery$data>(tenantQuery, {});
    expect(toIncidentSettings(data.incidentSettings).tickets).toEqual({ own: false, minSeverity: 'CRITICAL' });
  });

  it("drops a customer's own section and reads the inherited values again", async () => {
    backend.answers.set('customerIncidentSettingsTabQuery', { organizationIncidentSettings: settings(ORG, 'OWN', 60) });
    await fetchQuery(environment, customerQuery, { organizationId: ORG }).toPromise();
    backend.answers.set('useIncidentSettingsActionsResetMutation', {
      resetOrganizationIncidentSettingsSection: settings(ORG, 'DEFAULT', 30),
    });
    const onSettled = vi.fn();
    const { result } = renderActions(ORG, 'Acme');

    await act(async () => {
      result.current.restoreDefaults('responseTimes', { onSettled });
    });

    expect(backend.sent.at(-1)?.variables).toEqual({ organizationId: ORG, section: 'RESPONSE_TIMES' });
    const data = read<customerIncidentSettingsTabQuery$data>(customerQuery, { organizationId: ORG });
    expect(toIncidentSettings(data.organizationIncidentSettings).responseTimes.own).toBe(false);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('says what failed and settles the caller when the save is refused', async () => {
    environment = new Environment({
      network: Network.create(async () => ({ data: null as never, errors: [{ message: 'Access Denied' }] })),
      store: new Store(new RecordSource()),
    });
    const onSettled = vi.fn();
    const { result } = renderActions(ORG, 'Acme');

    await act(async () => {
      result.current.saveTickets(null, 'Create a ticket turned off', { onSettled });
    });

    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
  });
});
