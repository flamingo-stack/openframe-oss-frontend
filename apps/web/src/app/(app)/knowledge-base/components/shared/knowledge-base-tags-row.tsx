'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  ContentErrorBoundary,
  NO_ITEMS,
  rethrow,
  type SelectableTag,
  SelectableTagsRow,
} from '@/app/components/shared';
import { useKnowledgeBaseTags } from './use-knowledge-base-tags';

interface KnowledgeBaseTagsRowProps {
  parentId: string | null;
  archived: boolean;
  selectedIds: ReadonlyArray<string>;
  onAdd: (tag: SelectableTag) => void;
}

/**
 * The tags the list can still be filtered by, as one row of chips. Suspends on the tags; in a loading scope (the
 * toolbar's Suspense fallback) the row draws its own loading state and reads nothing. The toolbar goes while the level is
 * empty and comes back with its first item, so the row has a boundary of its own for its key; the page's owns the failure.
 */
export function KnowledgeBaseTagsRow(props: KnowledgeBaseTagsRowProps) {
  return (
    <ContentErrorBoundary label="KnowledgeBaseTagsRow" fallback={rethrow}>
      <KnowledgeBaseTagsRowBoundary {...props} />
    </ContentErrorBoundary>
  );
}

function KnowledgeBaseTagsRowBoundary(props: KnowledgeBaseTagsRowProps) {
  return (
    <LoadingSuspense label="Loading tags">
      <KnowledgeBaseTagsRowReader {...props} />
    </LoadingSuspense>
  );
}

/** In a loading scope (its boundary's fallback, or an outer loading state) it draws itself with no data and runs no read. */
function KnowledgeBaseTagsRowReader(props: KnowledgeBaseTagsRowProps) {
  if (useLoadingScope()) {
    return <SelectableTagsRow tags={NO_ITEMS} selectedIds={props.selectedIds} onAdd={props.onAdd} />;
  }
  return <KnowledgeBaseTagsRowQuery {...props} />;
}

function KnowledgeBaseTagsRowQuery({ parentId, archived, selectedIds, onAdd }: KnowledgeBaseTagsRowProps) {
  const tags = useKnowledgeBaseTags(parentId, archived);
  return <SelectableTagsRow tags={tags} selectedIds={selectedIds} onAdd={onAdd} />;
}
