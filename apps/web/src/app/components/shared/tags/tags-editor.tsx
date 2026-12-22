'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core';
import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useCallback } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { tagsEditorQuery as TagsEditorQueryType } from '@/__generated__/tagsEditorQuery.graphql';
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

export function TagsEditor({ tags, onTagsChange, addLabel = 'Add Tag' }: TagsEditorProps) {
  const queryData = useLazyLoadQuery<TagsEditorQueryType>(
    tagsEditorRootQuery,
    { limit: SUGGESTIONS_LIMIT },
    { fetchPolicy: 'store-and-network' },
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

        <Button
          type="button"
          variant="outline"
          size="small"
          className="self-start text-ods-text-primary"
          onClick={addTag}
          leftIcon={<PlusCircleIcon className="size-6" />}
        >
          {addLabel}
        </Button>
      </div>
    </div>
  );
}
