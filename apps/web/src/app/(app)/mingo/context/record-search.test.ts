import { Environment, type GraphQLResponse, Network, RecordSource, Store, type Variables } from 'relay-runtime';
import { expect, it, vi } from 'vitest';
import { openFrameRecordSearch } from './record-search';

const post = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', () => ({ apiClient: { post } }));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const [{ default: query }, { default: fragment }] = await Promise.all([
    import('@/__generated__/relayItemsDevicesListQuery.graphql'),
    import('@/__generated__/relayItemsDevices_query.graphql'),
  ]);
  const artifacts: Record<string, unknown> = { relayItemsDevicesListQuery: query, relayItemsDevices_query: fragment };
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) =>
      artifacts[/(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? ''] ?? {},
  };
});

/** An environment that answers every operation with `response` and keeps what it was asked. */
function environmentOf(response: GraphQLResponse) {
  const asked: Variables[] = [];
  const environment = new Environment({
    network: Network.create((_, variables) => {
      asked.push(variables);
      return Promise.resolve(response);
    }),
    store: new Store(new RecordSource()),
  });
  return { environment, asked };
}

it("finds devices with their picker's own query and gives each one's record link", async () => {
  const node = (rawId: string, hostname: string) => ({
    __typename: 'Machine',
    id: btoa(`Machine:${rawId}`),
    machineId: rawId,
    hostname,
    displayName: null,
    nickname: null,
    status: 'MANAGED',
    connectivity: 'ONLINE',
  });
  const { environment, asked } = environmentOf({
    data: {
      devices: {
        edges: [
          { node: node('d1', 'ACME-LT-042'), cursor: '1' },
          { node: node('d2', 'ACME [old]'), cursor: '2' },
        ],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    },
  });
  expect(await openFrameRecordSearch(environment)({ kind: 'DEVICE', query: 'acme' })).toEqual([
    { value: '[ACME-LT-042](record://device/d1)', label: 'ACME-LT-042' },
    { value: '[ACME \\[old\\]](record://device/d2)', label: 'ACME [old]' },
  ]);
  expect(asked).toEqual([expect.objectContaining({ search: 'acme', first: 8 })]);
});

it('finds tickets through the ticket service', async () => {
  post.mockResolvedValue({
    ok: true,
    data: { data: { tickets: { edges: [{ node: { ticketId: 't1', ticketNumber: 7, title: 'Printer' } }] } } },
  });
  const [ticket] = await openFrameRecordSearch(environmentOf({ data: {} }).environment)({
    kind: 'TICKET',
    query: 'print',
  });
  expect(ticket.value).toContain('(record://ticket/t1)');
});
