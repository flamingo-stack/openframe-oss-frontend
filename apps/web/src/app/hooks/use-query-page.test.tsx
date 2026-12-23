/**
 * A cursor-paged react-query list: one query per page, the previous page kept while the next loads, and a cursor
 * dropped only on an answer for the page it asked for (never while the list waits, loads or failed).
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useQueryPage, type UseQueryPageReturn } from './use-query-page';

vi.mock('./use-auto-refresh', () => ({ useAutoRefresh: () => ({ control: { value: 'off' } }) }));

interface Page {
  rows: string[];
  pageInfo: { hasNextPage: boolean; hasPreviousPage: boolean; startCursor: string | null; endCursor: string | null };
}

const dropCursor = vi.fn();

function fakePager(cursor: string | null) {
  return {
    cursor,
    page: cursor ? 3 : 1,
    variables: { first: 20, after: cursor, last: null, before: null },
    dropCursor,
    footerProps: (pageInfo: object) => ({ ...pageInfo, page: cursor ? 3 : 1 }),
    // An empty page 2+ is stale (the library's rule).
    isStale: (_: unknown, rowCount: number) => !!cursor && rowCount === 0,
  } as never;
}

let root: Root;
let client: QueryClient;
const seen = vi.fn<(value: UseQueryPageReturn<Page>) => void>();
const latest = () => seen.mock.lastCall?.[0] as UseQueryPageReturn<Page>;

function Probe(props: { cursor: string | null; fetchPage: () => Promise<Page>; enabled?: boolean }) {
  const value = useQueryPage<Page>({
    queryKey: ['tickets', 'list', { search: '' }],
    pager: fakePager(props.cursor),
    fetchPage: props.fetchPage,
    pageInfo: page => page.pageInfo,
    rowCount: page => page.rows.length,
    enabled: props.enabled,
    retry: 0,
  });
  seen(value);
  return null;
}

async function show(props: Parameters<typeof Probe>[0]) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe {...props} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

const page = (rows: string[]): Page => ({
  rows,
  pageInfo: { hasNextPage: true, hasPreviousPage: true, startCursor: 's', endCursor: 'e' },
});

class CursorError extends Error {
  code = 'INVALID_CURSOR';
}

describe('useQueryPage', () => {
  beforeEach(() => {
    dropCursor.mockClear();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    root = createRoot(document.createElement('div'));
  });

  afterEach(() => act(() => root.unmount()));

  it('reads the page the pager asks for and hands the footer its pageInfo', async () => {
    const fetchPage = vi.fn(() => Promise.resolve(page(['a', 'b'])));
    await show({ cursor: 'c-3', fetchPage });
    expect(fetchPage).toHaveBeenCalledWith({ first: 20, after: 'c-3', last: null, before: null }, expect.anything());
    expect(latest().data?.rows).toEqual(['a', 'b']);
    expect(latest().pager).toMatchObject({ hasNextPage: true, page: 3 });
    expect(dropCursor).not.toHaveBeenCalled();
  });

  it('drops a cursor whose page came back empty', async () => {
    await show({ cursor: 'c-3', fetchPage: () => Promise.resolve(page([])) });
    expect(dropCursor).toHaveBeenCalled();
  });

  it.each([
    new CursorError('This page link has expired.'),
    new Error('java.lang.IllegalArgumentException: This memory cursor is invalid for the current query.'),
  ])('drops a refused cursor and shows no error for it', async error => {
    await show({ cursor: 'c-3', fetchPage: () => Promise.reject(error) });
    expect(dropCursor).toHaveBeenCalled();
    expect(latest().error).toBeNull();
    // Not an empty table while the drop lands: the list's loading state.
    expect(latest().isLoading).toBe(true);
  });

  it('keeps the cursor on a failed read (offline): the error shows, Retry reads the same page', async () => {
    await show({ cursor: 'c-3', fetchPage: () => Promise.reject(new Error('Network error')) });
    expect(dropCursor).not.toHaveBeenCalled();
    expect(latest().error?.message).toBe('Network error');
  });

  it('keeps the cursor while the list waits (its status ids are not known yet)', async () => {
    const fetchPage = vi.fn(() => Promise.resolve(page([])));
    await show({ cursor: 'c-3', fetchPage, enabled: false });
    expect(fetchPage).not.toHaveBeenCalled();
    expect(dropCursor).not.toHaveBeenCalled();
    // The list draws its loading state while it waits, with no pager yet.
    expect(latest().isLoading).toBe(true);
    expect(latest().pager).toBeNull();
  });

  it('keeps the previous page on screen while the next one is read', async () => {
    await show({ cursor: null, fetchPage: () => Promise.resolve(page(['first'])) });
    let resolve: (value: Page) => void = () => {};
    await show({ cursor: 'c-2', fetchPage: () => new Promise<Page>(r => (resolve = r)) });
    expect(latest().data?.rows).toEqual(['first']);
    expect(latest().isPending).toBe(true);
    expect(dropCursor).not.toHaveBeenCalled();
    await act(async () => resolve(page(['second'])));
    // Under a loaded test run the answer can take more than one tick to reach the hook.
    await vi.waitFor(() => expect(latest().data?.rows).toEqual(['second']));
    expect(latest().isPending).toBe(false);
  });
});
