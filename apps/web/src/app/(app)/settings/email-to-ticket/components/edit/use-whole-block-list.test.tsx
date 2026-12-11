import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { useWholeBlockList } from './use-whole-block-list';

const fetchQuery = vi.hoisted(() => vi.fn());

vi.mock('react-relay', () => ({ fetchQuery, graphql: () => ({}) }));
vi.mock('@/lib/relay', () => ({ getRelayEnvironment: () => ({}) }));

const entries = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `e${from + index}`, value: `spam-${from + index}.test` }));
/** One answer of the API: the entries of a page and whether it says there are more. */
const page = (nodes: { id: string; value: string }[], endCursor: string | null = null) => ({
  toPromise: async () => ({
    emailBlockList: {
      edges: nodes.map(node => ({ node })),
      pageInfo: { hasNextPage: endCursor != null, endCursor },
    },
  }),
});
const FIRST_PAGE = entries(0, 100);

let root: Root;
let client: QueryClient;
let container: HTMLDivElement;

interface ListProps {
  endCursor?: string | null;
  enabled?: boolean;
}

function List({ endCursor = 'c-100', enabled = true }: ListProps) {
  const list = useWholeBlockList({
    mailboxId: 'mailbox-1',
    firstEntries: FIRST_PAGE,
    hasNextPage: endCursor != null,
    endCursor,
    retryKey: useRetryKey(),
    enabled,
  });
  return <output>{list ? list.map(entry => entry.id).join(',') : 'reading'}</output>;
}

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 5));
  });

async function show(props: ListProps = {}) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ContentErrorBoundary fallback={retry => <button onClick={retry}>Retry</button>}>
          <List {...props} />
        </ContentErrorBoundary>
      </QueryClientProvider>,
    );
  });
  await settle();
}

const ids = (list: { id: string }[]) => list.map(entry => entry.id).join(',');

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 0 } } });
  fetchQuery.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  vi.restoreAllMocks();
});

describe('useWholeBlockList', () => {
  it('asks for nothing more when the first page is the whole list', async () => {
    await show({ endCursor: null });

    expect(container.textContent).toBe(ids(FIRST_PAGE));
    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it('reads the pages after the first one, in order (QA D12)', async () => {
    fetchQuery.mockReturnValueOnce(page(entries(100, 100), 'c-200')).mockReturnValueOnce(page(entries(200, 5)));

    await show();

    expect(fetchQuery.mock.calls.map(call => call[2])).toEqual([
      { mailboxId: 'mailbox-1', first: 100, after: 'c-100' },
      { mailboxId: 'mailbox-1', first: 100, after: 'c-200' },
    ]);
    expect(container.textContent).toBe(ids(entries(0, 205)));
  });

  it('stops at an empty page and at a cursor that did not move, though each claims more', async () => {
    fetchQuery.mockReturnValue(page([], 'c-200'));
    await show();
    expect(fetchQuery).toHaveBeenCalledTimes(1);
    expect(container.textContent).toBe(ids(FIRST_PAGE));

    fetchQuery.mockClear().mockReturnValue(page(entries(100, 5), 'c-other'));
    await show({ endCursor: 'c-other' });
    expect(fetchQuery).toHaveBeenCalledTimes(1);
    expect(container.textContent).toBe(ids(entries(0, 105)));
  });

  it("gives a failed page to the page's error, never a short list, and Retry reads again", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchQuery.mockReturnValueOnce({ toPromise: async () => Promise.reject(new Error('Page 2 failed')) });
    await show();
    expect(container.textContent).toBe('Retry');

    fetchQuery.mockReturnValueOnce(page(entries(100, 5)));
    act(() => container.querySelector('button')?.click());
    await settle();

    expect(container.textContent).toBe(ids(entries(0, 105)));
  });

  it('does not read the list again when the connection comes back: the form over it holds unsaved edits', async () => {
    fetchQuery.mockReturnValue(page(entries(100, 5)));
    await show();

    await act(async () => {
      window.dispatchEvent(new Event('offline'));
      window.dispatchEvent(new Event('online'));
    });
    await settle();

    expect(fetchQuery).toHaveBeenCalledTimes(1);
  });

  it('waits while the page is not sure to show the form', async () => {
    await show({ enabled: false });

    expect(container.textContent).toBe('reading');
    expect(fetchQuery).not.toHaveBeenCalled();
  });
});
