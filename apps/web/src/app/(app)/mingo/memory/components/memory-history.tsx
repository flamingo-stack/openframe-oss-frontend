'use client';

import {
  Button,
  ModalV2,
  ModalV2Content,
  ModalV2Header,
  ModalV2Title,
  StackedRowsPanel,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { formatDateTime } from '@/lib/format-date';
import { fetchMemoryHistory, memoryQueryKeys } from '../api/memory-api';
import { revisionLine } from '../utils/memory-presentation';

/** The history's loading rows: a fact is usually created, then changed once or twice. */
const HISTORY_SKELETON_ROWS = 3;

/**
 * Every revision of a fact, newest first: what it said, then what changed, who changed it and when. `heading` names the
 * section where it sits under other fields (the edit dialog); the history dialog's own title names it there.
 */
export function MemoryHistory({
  entryId,
  enabled,
  heading = true,
}: {
  entryId: string;
  enabled: boolean;
  heading?: boolean;
}) {
  const history = useInfiniteQuery({
    queryKey: memoryQueryKeys.history(entryId),
    initialPageParam: null as string | null,
    queryFn: ({ signal, pageParam }) => fetchMemoryHistory(entryId, pageParam, signal),
    getNextPageParam: page => (page?.pageInfo.hasNextPage ? (page.pageInfo.endCursor ?? undefined) : undefined),
    enabled,
  });
  const revisions = history.data?.pages.flatMap(page => page?.revisions ?? []) ?? [];
  const loading = history.isLoading;
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)]">
      {heading && <p className="text-ods-text-primary text-h3">History</p>}
      {!loading && revisions.length === 0 ? (
        <p className="text-ods-text-secondary text-h6">
          {history.isError ? "Couldn't load the history." : 'No changes yet.'}
        </p>
      ) : (
        <StackedRowsPanel
          listItems
          loading={loading}
          loadingRows={HISTORY_SKELETON_ROWS}
          rows={revisions.map((revision, index) => {
            const line = revisionLine(revision);
            return {
              id: revision.id,
              columns: [
                {
                  key: 'revision',
                  wrap: true,
                  value: revision.text,
                  label: `${index === 0 ? 'Now · ' : ''}${line.what} · ${line.who} · ${formatDateTime(revision.recordedAt)}`,
                },
              ],
            };
          })}
        />
      )}
      {history.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          disabled={history.isFetching}
          onClick={() => void history.fetchNextPage()}
        >
          {/* The control keeps its words while the page loads: it is disabled, not relabelled as a loader. */}
          {history.isFetchNextPageError ? 'Retry older changes' : 'Load older changes'}
        </Button>
      )}
    </div>
  );
}

export function MemoryHistoryDialog({
  entryId,
  isOpen,
  onClose,
}: {
  entryId: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  return (
    <ModalV2 isOpen={isOpen} onClose={onClose} size="medium">
      <ModalV2Header>
        <ModalV2Title>Fact history</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content>
        <MemoryHistory entryId={entryId} enabled={isOpen} heading={false} />
      </ModalV2Content>
    </ModalV2>
  );
}
