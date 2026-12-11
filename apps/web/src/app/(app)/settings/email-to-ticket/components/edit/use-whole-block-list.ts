import { useQuery } from '@tanstack/react-query';
import { fetchQuery, graphql } from 'react-relay';
import type { useWholeBlockListPageQuery as PageQueryType } from '@/__generated__/useWholeBlockListPageQuery.graphql';
import { getRelayEnvironment } from '@/lib/relay';
import type { StoredBlockListEntry } from '../../utils/block-list-rows';

/** The most entries one page holds (the API caps `first`). */
const PAGE_SIZE = 100;

const blockListRestKeys = {
  rest: (mailboxId: string, retryKey: number, endCursor: string | null) =>
    ['email-block-list-rest', mailboxId, retryKey, endCursor] as const,
};

const useWholeBlockListPageQuery = graphql`
  query useWholeBlockListPageQuery($mailboxId: ID!, $first: Int!, $after: String) {
    emailBlockList(mailboxId: $mailboxId, first: $first, after: $after) {
      edges {
        node {
          id
          value
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

async function fetchPage(mailboxId: string, after: string): Promise<PageQueryType['response']['emailBlockList']> {
  const data = await fetchQuery<PageQueryType>(
    getRelayEnvironment(),
    useWholeBlockListPageQuery,
    { mailboxId, first: PAGE_SIZE, after },
    { fetchPolicy: 'network-only' },
  ).toPromise();
  if (!data) throw new Error('The Block list was not read to its end.');
  return data.emailBlockList;
}

/** Every entry after `after`, page by page. Stops at an empty page or a cursor that did not move, whatever it claims. */
async function fetchEntriesAfter(mailboxId: string, after: string): Promise<StoredBlockListEntry[]> {
  const entries: StoredBlockListEntry[] = [];
  let cursor: string | null = after;
  while (cursor) {
    const { edges, pageInfo } = await fetchPage(mailboxId, cursor);
    entries.push(...edges.map(({ node }) => ({ id: node.id, value: node.value })));
    const next: string | null = pageInfo.hasNextPage && edges.length > 0 ? (pageInfo.endCursor ?? null) : null;
    cursor = next === cursor ? null : next;
  }
  return entries;
}

interface UseWholeBlockListArgs {
  mailboxId: string;
  /** The first page, read with the mailbox. */
  firstEntries: readonly StoredBlockListEntry[];
  hasNextPage: boolean;
  endCursor: string | null;
  /** The boundary's retry counter: Retry after a failed page reads again. */
  retryKey: number;
  /** False while the page is not going to show the form. */
  enabled: boolean;
}

/**
 * The whole Block list of a mailbox (QA D12), null while its pages past the first are read: Edit Mailbox is the only
 * place that removes an entry, so it shows every one. A page that fails is the page's error, never a short list.
 *
 * No retry here: the Relay network layer has its own, and the two would multiply.
 *
 * Read once and never again while the form is open: a background read that failed would throw, and unmount a form with
 * unsaved edits.
 */
export function useWholeBlockList({
  mailboxId,
  firstEntries,
  hasNextPage,
  endCursor,
  retryKey,
  enabled,
}: UseWholeBlockListArgs): readonly StoredBlockListEntry[] | null {
  const hasRest = hasNextPage && endCursor != null;
  const { data: rest } = useQuery({
    queryKey: blockListRestKeys.rest(mailboxId, retryKey, endCursor),
    queryFn: () => fetchEntriesAfter(mailboxId, endCursor ?? ''),
    enabled: enabled && hasRest,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    throwOnError: true,
  });
  if (!hasRest) return firstEntries;
  return rest ? [...firstEntries, ...rest] : null;
}
