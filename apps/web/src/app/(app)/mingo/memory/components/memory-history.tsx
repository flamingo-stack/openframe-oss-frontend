'use client';

import { LogsList } from '@flamingo-stack/openframe-frontend-core';
import { useQuery } from '@tanstack/react-query';
import { fetchMemoryHistory, memoryQueryKeys } from '../api/memory-api';
import { revisionLine } from '../utils/memory-presentation';

/** The history's loading rows: a fact is usually created, then changed once or twice. */
const HISTORY_SKELETON_ROWS = 3;

/** Every revision of a fact, newest first: what it said, who changed it, and when. */
export function MemoryHistory({ entryId, enabled }: { entryId: string; enabled: boolean }) {
  const history = useQuery({
    queryKey: memoryQueryKeys.history(entryId),
    queryFn: ({ signal }) => fetchMemoryHistory(entryId, signal),
    enabled,
  });
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)]">
      <p className="text-ods-text-primary text-h3">History</p>
      <LogsList
        loading={history.isLoading}
        skeletonRows={HISTORY_SKELETON_ROWS}
        emptyMessage={history.isError ? "Couldn't load the history." : 'No changes yet.'}
        logs={(history.data?.revisions ?? []).map(revision => {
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
      {history.data?.pageInfo.hasNextPage ? (
        <p className="text-ods-text-secondary text-h6">Older changes are not shown.</p>
      ) : null}
    </div>
  );
}
