'use client';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core';
import { ChatArchivePage } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { AutoRefreshControl } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useIsFetching } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { forwardPage } from '@/app/hooks/forward-page';
import { useMingoAccess } from '@/app/hooks/use-mingo-access';
import { useQueryPage } from '@/app/hooks/use-query-page';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { mingoDialogs } from '../hooks/use-mingo-unified-chat-state';

/**
 * The archive page's list of archived chats, one query per page. Under the `mingo-dialogs` prefix on purpose: every
 * dialog command invalidates that prefix, so the page on screen is read again when the reader comes back from a chat
 * they just restored or archived.
 */
const ARCHIVE_PAGE_QUERY_KEY = ['mingo-dialogs', 'archive-page'] as const;
const ARCHIVE_PAGE_SIZE = 20;

/**
 * Archived chats, a page of the Mingo-first shell: the lib's `ChatArchivePage` (under the page's own title) over the
 * archived-dialog reader of the session's chat (`mingoDialogs`), a page at a time with its cursor
 * in the URL (`cursor`, `page`: the route has no other params). The reader pages forward only (no `before`, no start
 * cursor), so Previous goes back through the browser's history, and First from a shared link. Only archived chats are
 * listed. A row opens the chat page, where an archived chat is read-only and its header offers Unarchive (with its
 * confirm). A failed first page is the lib's own load error with Try again; a refused cursor reads the first page.
 */
export function MingoArchiveView() {
  const router = useRouter();
  const access = useMingoAccess();
  const pager = useCursorPager({ pageSize: ARCHIVE_PAGE_SIZE, ...PAGED_LISTS.archivedDialogs });
  const archive = useQueryPage({
    queryKey: ARCHIVE_PAGE_QUERY_KEY,
    pager,
    // The page draws its loading form while `/me` is read (`AreaGate`): without Mingo the list would go out with the
    // answer that takes the page away, and be refused.
    enabled: access === 'shown',
    fetchPage: page => {
      const { first, after } = forwardPage(page, ARCHIVE_PAGE_SIZE);
      return mingoDialogs.fetchArchivedDialogs({ cursor: after ?? undefined, limit: first });
    },
    // The reader returns only the next page's cursor. `hasPreviousPage` says nothing here (the pager pages back through
    // history, and this list's is not reliable); a page past the first has one before it.
    pageInfo: page => ({
      hasNextPage: page.nextCursor != null,
      endCursor: page.nextCursor,
      hasPreviousPage: !pager.isFirstPage,
    }),
    rowCount: page => page.dialogs.length,
  });
  // A read of the list is out: after a failed first page that is the Try again, whose skeleton wins over the error.
  const fetching = useIsFetching({ queryKey: ARCHIVE_PAGE_QUERY_KEY }) > 0;
  const dialogs = archive.data?.dialogs ?? [];
  const failed = archive.error !== null && dialogs.length === 0;

  return (
    <PageLayout
      title="Chat Archive"
      subtitle="Open an archived chat to read it or to unarchive it."
      className="h-full min-h-0 px-[var(--spacing-system-l)]"
      contentClassName="min-h-0"
    >
      <ChatArchivePage
        dialogs={dialogs}
        onSelectDialog={id => router.push(routes.mingo.chat(id))}
        isLoading={archive.isLoading || (failed && fetching)}
        // The row above the list: the page's range ("21–40 chats", the reader has no total) with First · Previous ·
        // Next, and the auto-refresh picker. The pager waits while the first page is read (`null`) and while the next
        // is (`loading`: the chats on screen are the last page's).
        metaRow={{
          pager: archive.pager,
          loading: archive.isPending,
          actions: <AutoRefreshControl {...archive.refresh} />,
        }}
        // "Couldn't load your chats" + Try again, only while nothing is listed; Try again reads the same page.
        loadError={failed}
        onRetry={() => void archive.refetch()}
      />
    </PageLayout>
  );
}
