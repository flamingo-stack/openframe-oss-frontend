/**
 * The archive page lists archived chats only, one page per request through the session's archived-dialog reader, the
 * cursor in the URL (`cursor`, `page`), and opens a chat on its chat page (read-only there, with Unarchive in its
 * header). Over the real pager and react-query, with the reader faked.
 *
 * What matters:
 * - Next writes the cursor and the page to the URL and reads that page; Back pages back
 * - the reader pages forward only: a shared link's Previous is off, First reads the first page
 * - a refused cursor reads the first page with no error; a failed read keeps the cursor, and Try again reads it again
 * - a dialog command (`['mingo-dialogs']` invalidated) reads the page on screen again
 */

import type { ChatArchivePageProps, DialogItem } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '@/lib/routes';
import { MingoArchiveView } from './mingo-archive-view';

type ArchivePage = { dialogs: DialogItem[]; nextCursor: string | null };

const { push, seen, fetchArchivedDialogs } = vi.hoisted(() => ({
  push: vi.fn<(href: string) => void>(),
  seen: { archive: null as ChatArchivePageProps | null },
  fetchArchivedDialogs: vi.fn<(params: { cursor?: string; limit?: number }) => Promise<ArchivePage>>(),
}));

// The page's own router opens a chat. The core library's hooks (the URL params, the pager, the auto-refresh) read and
// write the document's location through the library's navigation shim, so a test puts the URL there (`openAt`).
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
// The auto-refresh (30s by default) waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// RBAC (CU-17tkuw6b73x): roles are off unless a test says what the person's access to Mingo is.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
const mingo = vi.hoisted(() => ({ access: 'shown' as 'loading' | 'shown' | 'hidden' }));
vi.mock('@/app/hooks/use-mingo-access', () => ({ useMingoAccess: () => mingo.access }));
vi.mock('@flamingo-stack/openframe-frontend-core', () => ({
  PageLayout: ({ title, children }: { title: string; children: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', () => ({
  ChatArchivePage: (props: ChatArchivePageProps) => {
    seen.archive = props;
    return null;
  },
}));
vi.mock('../hooks/use-mingo-unified-chat-state', () => ({ mingoDialogs: { fetchArchivedDialogs } }));

const FIRST: DialogItem = { id: 'd-1', title: 'Backups', archived: true };
const SECOND: DialogItem = { id: 'd-2', title: 'Printers', archived: true };
const THIRD: DialogItem = { id: 'd-3', title: 'VPN', archived: true };

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

/** Lets the fetch resolve and React Query's batched notifications (timers) land. */
async function settle() {
  await act(async () => {
    for (let tick = 0; tick < 5; tick += 1) await new Promise(resolve => setTimeout(resolve, 0));
  });
}

async function render() {
  // No wait between the list's own retries of a failed read.
  queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <MingoArchiveView />
      </QueryClientProvider>,
    ),
  );
  await settle();
}

/** The page's URL, as the browser shows it. */
const openAt = (search = '') => window.history.replaceState(null, '', `/mingo/archive${search}`);
const urlParams = () => new URLSearchParams(window.location.search).toString();

function archive(): ChatArchivePageProps {
  if (!seen.archive) throw new Error('the archive list was not rendered');
  return seen.archive;
}

/** The pager the row above the list draws; it waits (`null`) while the first page is read. */
function pager() {
  const value = archive().metaRow?.pager;
  if (!value) throw new Error('the pager is not drawn');
  return value as NonNullable<typeof value> & {
    onNext: (cursor: string) => void;
    onFirst: () => void;
    endCursor: string | null;
    page: number | undefined;
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mingo.access = 'shown';
  seen.archive = null;
  openAt();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  queryClient.clear();
});

describe('MingoArchiveView', () => {
  it('reads the first page with the pager waiting, then draws the range, Next and the refresh picker', async () => {
    const answer = Promise.withResolvers<ArchivePage>();
    fetchArchivedDialogs.mockReturnValueOnce(answer.promise);
    await render();

    expect(container.textContent).toContain('Chat Archive');
    expect(fetchArchivedDialogs).toHaveBeenCalledWith({ cursor: undefined, limit: 20 });
    expect(archive()).toMatchObject({ dialogs: [], isLoading: true });
    expect(archive().metaRow?.pager).toBeNull();

    answer.resolve({ dialogs: [FIRST], nextCursor: 'c-1' });
    await settle();
    expect(archive()).toMatchObject({ dialogs: [FIRST], isLoading: false, loadError: false });
    expect(pager()).toMatchObject({ page: 1, rangeStart: 1, hasNextPage: true, isFirstPage: true });
    expect(archive().metaRow?.actions).toBeTruthy();
    // A paged list grows on no scroll: no load-more handlers.
    expect(archive().onLoadMore).toBeUndefined();
  });

  it('pages with Next (the cursor and the page in the URL) and back through history', async () => {
    fetchArchivedDialogs
      .mockResolvedValueOnce({ dialogs: [FIRST], nextCursor: 'c-1' })
      .mockResolvedValueOnce({ dialogs: [SECOND], nextCursor: null });
    await render();

    act(() => pager().onNext('c-1'));
    await settle();

    expect(urlParams()).toBe('cursor=c-1&page=2');
    expect(fetchArchivedDialogs).toHaveBeenLastCalledWith({ cursor: 'c-1', limit: 20 });
    expect(archive().dialogs).toEqual([SECOND]);
    expect(pager()).toMatchObject({ page: 2, rangeStart: 21, hasNextPage: false, isFirstPage: false });

    // Back is the browser's: the first page again, from the cache.
    await act(async () => {
      window.history.back();
      await new Promise(resolve => setTimeout(resolve, 20));
    });
    await settle();
    expect(urlParams()).toBe('');
    expect(archive().dialogs).toEqual([FIRST]);
    expect(fetchArchivedDialogs).toHaveBeenCalledTimes(2);
  });

  it('reads a shared link’s page; the reader pages forward only, so First is the way back', async () => {
    openAt('?cursor=c-40&page=3');
    fetchArchivedDialogs
      .mockResolvedValueOnce({ dialogs: [THIRD], nextCursor: null })
      .mockResolvedValueOnce({ dialogs: [FIRST], nextCursor: 'c-1' });
    await render();

    expect(fetchArchivedDialogs).toHaveBeenCalledWith({ cursor: 'c-40', limit: 20 });
    expect(pager()).toMatchObject({ page: 3, rangeStart: 41, hasPreviousPage: false, isFirstPage: false });

    act(() => pager().onFirst());
    await settle();
    expect(urlParams()).toBe('');
    expect(fetchArchivedDialogs).toHaveBeenLastCalledWith({ cursor: undefined, limit: 20 });
    expect(archive().dialogs).toEqual([FIRST]);
  });

  it('reads the first page, with no error, when the server refuses the cursor', async () => {
    openAt('?cursor=tampered&page=3');
    fetchArchivedDialogs
      .mockRejectedValueOnce(Object.assign(new Error('Invalid cursor'), { code: 'INVALID_CURSOR' }))
      .mockResolvedValueOnce({ dialogs: [FIRST], nextCursor: null });
    await render();
    // The drop lands, then the first page is read.
    await settle();

    expect(urlParams()).toBe('');
    // Refused once, never retried.
    expect(fetchArchivedDialogs.mock.calls.map(([params]) => params.cursor)).toEqual(['tampered', undefined]);
    expect(archive()).toMatchObject({ dialogs: [FIRST], loadError: false });
  });

  it('keeps the cursor when a page fails to load, and Try again reads the same page', async () => {
    openAt('?cursor=c-40&page=3');
    fetchArchivedDialogs.mockRejectedValue(new Error('Offline'));
    await render();

    expect(archive()).toMatchObject({ loadError: true, isLoading: false, dialogs: [] });
    expect(urlParams()).toBe('cursor=c-40&page=3');

    const retry = Promise.withResolvers<ArchivePage>();
    fetchArchivedDialogs.mockReset();
    fetchArchivedDialogs.mockReturnValueOnce(retry.promise);
    act(() => archive().onRetry?.());
    await settle();
    // The retry's skeleton wins over the error while it runs.
    expect(archive().isLoading).toBe(true);
    expect(fetchArchivedDialogs).toHaveBeenCalledWith({ cursor: 'c-40', limit: 20 });

    retry.resolve({ dialogs: [THIRD], nextCursor: null });
    await settle();
    expect(archive()).toMatchObject({ loadError: false, isLoading: false, dialogs: [THIRD] });
    expect(pager()).toMatchObject({ page: 3, rangeStart: 41 });
  });

  it('reads the page on screen again when a dialog command invalidates the Mingo dialogs', async () => {
    openAt('?cursor=c-40&page=3');
    fetchArchivedDialogs
      .mockResolvedValueOnce({ dialogs: [THIRD], nextCursor: null })
      .mockResolvedValueOnce({ dialogs: [SECOND, THIRD], nextCursor: null });
    await render();

    await act(() => queryClient.invalidateQueries({ queryKey: ['mingo-dialogs'] }));
    await settle();

    expect(fetchArchivedDialogs).toHaveBeenLastCalledWith({ cursor: 'c-40', limit: 20 });
    expect(archive().dialogs).toEqual([SECOND, THIRD]);
    expect(urlParams()).toBe('cursor=c-40&page=3');
  });

  it('opens an archived chat on its chat page', async () => {
    fetchArchivedDialogs.mockResolvedValueOnce({ dialogs: [FIRST], nextCursor: null });
    await render();

    act(() => archive().onSelectDialog('d-1'));
    expect(push).toHaveBeenCalledWith(routes.mingo.chat('d-1'));
  });

  it.each(['loading', 'hidden'] as const)('asks for nothing while access to Mingo is %s', async access => {
    mingo.access = access;
    await render();
    expect(fetchArchivedDialogs).not.toHaveBeenCalled();
  });
});
