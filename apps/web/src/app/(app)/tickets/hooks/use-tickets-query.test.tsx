/**
 * `useTicketsQuery` and ticket types (CU-17tkuw6fcge): the ticked types and the type column's read reach the list's
 * cache key (a pick is a list of its own, never the cached unfiltered page) and the page read (`types`, `withType`),
 * and an empty pick sends no `types`. The read itself is `ticket-service.filter.test.ts`'s; the tab's URL is
 * `customer-tickets-tab.test.tsx`'s.
 */
import type { CursorPagerVariables, UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTicketsQuery } from './use-tickets-query';

type PageOptions = {
  queryKey: readonly unknown[];
  fetchPage: (page: CursorPagerVariables, signal: AbortSignal) => Promise<unknown>;
};

const mocks = vi.hoisted(() => ({ useQueryPage: vi.fn(), fetchTicketsPage: vi.fn() }));

vi.mock('@/app/hooks/use-query-page', () => ({ useQueryPage: mocks.useQueryPage }));
vi.mock('../services', () => ({ ticketService: { fetchTicketsPage: mocks.fetchTicketsPage } }));
vi.mock('../statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({
    data: { snapshot: [{ id: 's-new', kind: 'AI_ASSISTANCE' }] },
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

const FIRST_PAGE = { first: 20, after: null, last: null, before: null } as unknown as CursorPagerVariables;

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

/** A list of one customer's open tickets, with what a test adds. */
type ListProps = Partial<Omit<Parameters<typeof useTicketsQuery>[0], 'pager'>>;

function Probe(props: ListProps) {
  useTicketsQuery({ archived: false, organizationIds: ['org-1'], ...props, pager: {} as UseCursorPagerReturn });
  return null;
}

/** The list one render of the hook asks `useQueryPage` for. */
function list(props: ListProps): PageOptions {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <Probe {...props} />
      </QueryClientProvider>,
    ),
  );
  return mocks.useQueryPage.mock.calls.at(-1)?.[0] as PageOptions;
}

async function readFirstPage(props: ListProps) {
  await list(props).fetchPage(FIRST_PAGE, new AbortController().signal);
  return mocks.fetchTicketsPage.mock.calls.at(-1)?.[0] as Record<string, unknown>;
}

beforeEach(() => {
  mocks.useQueryPage.mockReset();
  mocks.useQueryPage.mockReturnValue({
    data: undefined,
    error: null,
    isLoading: true,
    isPending: false,
    pager: null,
    refresh: undefined,
    refetch: vi.fn(),
  });
  mocks.fetchTicketsPage.mockReset();
  mocks.fetchTicketsPage.mockResolvedValue({ dialogs: [], filteredCount: 0, pageInfo: {} });
  client = new QueryClient();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
});

describe('useTicketsQuery and ticket types', () => {
  it('reads the page with the ticked types and the rows’ type', async () => {
    const args = await readFirstPage({ types: ['INCIDENT'], withType: true });

    expect(args).toMatchObject({ organizationIds: ['org-1'], types: ['INCIDENT'], withType: true });
  });

  it('sends no types for an empty pick, and neither for a list that does not ask', async () => {
    const emptyPick = await readFirstPage({ types: [], withType: true });
    expect(emptyPick.types).toBeUndefined();
    expect(emptyPick.withType).toBe(true);

    const plain = await readFirstPage({});
    expect(plain.types).toBeUndefined();
    expect(plain.withType).toBeUndefined();
  });

  it('keys a pick and the type read apart from the list without them', () => {
    const keys = [
      list({}).queryKey,
      list({ withType: true }).queryKey,
      list({ types: ['INCIDENT'], withType: true }).queryKey,
      list({ types: ['SUPPORT_REQUEST'], withType: true }).queryKey,
    ].map(key => JSON.stringify(key));

    expect(new Set(keys).size).toBe(keys.length);
  });
});
