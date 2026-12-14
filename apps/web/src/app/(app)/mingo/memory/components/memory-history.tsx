'use client';

import { LogsList } from '@flamingo-stack/openframe-frontend-core';
import {
  Button,
  ModalV2,
  ModalV2Content,
  ModalV2Header,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchMemoryHistory, memoryQueryKeys } from '../api/memory-api';
import { revisionLine } from '../utils/memory-presentation';

/** The history's loading rows: a fact is usually created, then changed once or twice. */
const HISTORY_SKELETON_ROWS = 3;

/** Every revision of a fact, newest first: what it said, who changed it, and when. */
export function MemoryHistory({ entryId, enabled }: { entryId: string; enabled: boolean }) {
  const history = useInfiniteQuery({
    queryKey: memoryQueryKeys.history(entryId),
    initialPageParam: null as string | null,
    queryFn: ({ signal, pageParam }) => fetchMemoryHistory(entryId, pageParam, signal),
    getNextPageParam: page => (page?.pageInfo.hasNextPage ? (page.pageInfo.endCursor ?? undefined) : undefined),
    enabled,
  });
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)]">
      <p className="text-ods-text-primary text-h3">History</p>
      <LogsList
        loading={history.isLoading}
        skeletonRows={HISTORY_SKELETON_ROWS}
        emptyMessage={history.isError ? "Couldn't load the history." : 'No changes yet.'}
        logs={(history.data?.pages.flatMap(page => page?.revisions ?? []) ?? []).map(revision => {
          const line = revisionLine(revision);
          return {
            id: revision.id,
            ingestDay: revision.recordedAt,
            eventType: revision.change,
            severity: 'INFO' as const,
            title: `${line.what} · ${line.who}`,
            message: revision.text,
            timestamp: revision.recordedAt,
          };
        })}
      />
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
        <MemoryHistory entryId={entryId} enabled={isOpen} />
      </ModalV2Content>
    </ModalV2>
  );
}
