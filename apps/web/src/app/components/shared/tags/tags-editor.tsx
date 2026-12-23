'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCallback } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { tagsEditorQuery as TagsEditorQueryType } from '@/__generated__/tagsEditorQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '../content-error-boundary';
import { noop } from '../no-next-page';
import { TagRow } from './tag-row';
import type { TagEntry, TagEntryWithId } from './types';

const SUGGESTIONS_LIMIT = 20;

const tagsEditorRootQuery = graphql`
  query tagsEditorQuery($limit: Int) {
    ...tagRow_query @arguments(limit: $limit)
  }
`;

interface TagsEditorProps {
  tags: TagEntryWithId[];
  onTagsChange: (tags: TagEntryWithId[]) => void;
  addLabel?: string;
}

/**
 * The tags of a device being added. Its boundaries are its own: the editor comes and goes with the page's install
 * method, and a failed read of the suggestions is an error in its place, with the page and the typed tags (the caller's)
 * kept.
 */
export function TagsEditor(props: TagsEditorProps) {
  return (
    <ContentErrorBoundary label="TagsEditor" message="Couldn't load tag suggestions.">
      <TagsEditorBoundary {...props} />
    </ContentErrorBoundary>
  );
}

function TagsEditorBoundary(props: TagsEditorProps) {
  return (
    <LoadingSuspense label="Loading tags">
      <TagsEditorReader {...props} />
    </LoadingSuspense>
  );
}

/** In a loading scope it is its Add button, and reads nothing. */
function TagsEditorReader(props: TagsEditorProps) {
  if (useLoadingScope()) return <AddTagButton label={props.addLabel} onClick={noop} disabled />;
  return <LiveTagsEditor {...props} />;
}

function AddTagButton({
  label = 'Add Tag',
  onClick,
  disabled,
}: {
  label?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="small"
      className="self-start text-ods-text-primary"
      onClick={onClick}
      disabled={disabled}
      leftIcon={<PlusCircleIcon className="size-6" />}
    >
      {label}
    </Button>
  );
}

function LiveTagsEditor({ tags, onTagsChange, addLabel }: TagsEditorProps) {
  const queryData = useLazyLoadQuery<TagsEditorQueryType>(
    tagsEditorRootQuery,
    { limit: SUGGESTIONS_LIMIT },
    { fetchPolicy: 'store-and-network', fetchKey: useRetryKey() },
  );

  const addTag = useCallback(() => {
    onTagsChange([...tags, { id: crypto.randomUUID(), key: '', values: [] }]);
  }, [tags, onTagsChange]);

  const updateTag = useCallback(
    (id: string, updated: TagEntry) => {
      onTagsChange(tags.map(t => (t.id === id ? { ...t, ...updated } : t)));
    },
    [tags, onTagsChange],
  );

  const deleteTag = useCallback(
    (id: string) => {
      onTagsChange(tags.filter(t => t.id !== id));
    },
    [tags, onTagsChange],
  );

  const existingKeys = tags.map(t => t.key).filter(Boolean);

  return (
    <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <div className="flex flex-col gap-[var(--spacing-system-l)]">
        {tags.map((tag, index) => (
          <TagRow
            key={tag.id}
            tag={tag}
            onChange={updated => updateTag(tag.id, updated)}
            onDelete={() => deleteTag(tag.id)}
            existingKeys={existingKeys}
            queryRef={queryData}
            isFirst={index === 0}
          />
        ))}

        <AddTagButton label={addLabel} onClick={addTag} />
      </div>
    </div>
  );
}
