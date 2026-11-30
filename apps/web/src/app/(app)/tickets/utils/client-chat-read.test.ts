import { type InfiniteData, QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { TicketsPage } from '../services/ticket-service.types';
import type { Dialog } from '../types/dialog.types';
import { clearCachedUnreadMessages, lastClientMessageId } from './client-chat-read';
import { dialogsQueryKeys } from './query-keys';

const row = (id: string, authorType?: 'user' | 'admin' | 'fae') => ({ id, metadata: { author: { authorType } } });

describe('lastClientMessageId', () => {
  it('is null with no rows or no end-user rows', () => {
    expect(lastClientMessageId([])).toBeNull();
    expect(lastClientMessageId([row('a1', 'fae'), row('t1', 'admin'), row('o1')])).toBeNull();
  });

  it('returns the newest end-user row, ignoring later technician and assistant rows', () => {
    const rows = [row('u1', 'user'), row('a1', 'fae'), row('u2', 'user'), row('t1', 'admin'), row('a2', 'fae')];
    expect(lastClientMessageId(rows)).toBe('u2');
  });
});

function ticket(id: string, unreadMessageCount: number): Dialog {
  return { id, title: id, owner: { type: 'ADMIN' }, createdAt: '2026-09-23T00:00:00Z', unreadMessageCount };
}

function page(...dialogs: Dialog[]): TicketsPage {
  return { dialogs, pageInfo: { hasNextPage: false, hasPreviousPage: false }, filteredCount: dialogs.length };
}

/** A board column: an infinite query over pages. */
function pages(...dialogs: Dialog[]): InfiniteData<TicketsPage> {
  return { pageParams: [undefined], pages: [page(...dialogs)] };
}

/** A ticket table's page: one query per cursor, its page variables after the list's key (`useQueryPage`). */
const listPageKey = (after: string | null) => [
  ...dialogsQueryKeys.list({ archived: false }),
  { first: 20, after, last: null, before: null },
];

describe('clearCachedUnreadMessages', () => {
  it('zeroes the ticket on every cached table page and board column, leaving other tickets alone', () => {
    const queryClient = new QueryClient();
    const firstPageKey = listPageKey(null);
    const thirdPageKey = listPageKey('c-40');
    const columnKey = dialogsQueryKeys.boardColumn('status-1', {});
    queryClient.setQueryData(firstPageKey, page(ticket('t-1', 3), ticket('t-2', 2)));
    queryClient.setQueryData(thirdPageKey, page(ticket('t-1', 3)));
    queryClient.setQueryData(columnKey, pages(ticket('t-1', 1)));

    clearCachedUnreadMessages(queryClient, 't-1');

    expect(queryClient.getQueryData<TicketsPage>(firstPageKey)?.dialogs).toEqual([ticket('t-1', 0), ticket('t-2', 2)]);
    expect(queryClient.getQueryData<TicketsPage>(thirdPageKey)?.dialogs).toEqual([ticket('t-1', 0)]);
    // The board keeps its infinite shape.
    expect(queryClient.getQueryData<InfiniteData<TicketsPage>>(columnKey)).toEqual(pages(ticket('t-1', 0)));
  });

  it('keeps the cache reference when the ticket is absent or already read', () => {
    const queryClient = new QueryClient();
    const listKey = listPageKey(null);
    const columnKey = dialogsQueryKeys.boardColumn('status-1', {});
    const before = page(ticket('t-1', 0), ticket('t-2', 2));
    const column = pages(ticket('t-1', 0));
    queryClient.setQueryData(listKey, before);
    queryClient.setQueryData(columnKey, column);

    clearCachedUnreadMessages(queryClient, 't-1');
    clearCachedUnreadMessages(queryClient, 't-9');

    expect(queryClient.getQueryData(listKey)).toBe(before);
    expect(queryClient.getQueryData(columnKey)).toBe(column);
  });
});
