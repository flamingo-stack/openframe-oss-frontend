'use client';
'use no memo';

import { PlusCircleIcon, TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Input, Label } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type MouseEvent, useLayoutEffect, useRef, useState } from 'react';
import { type Control, Controller, useFieldArray, useWatch } from 'react-hook-form';
import {
  blockListDuplicates,
  blockListRowsOf,
  isDuplicateMessage,
  type StoredBlockListEntry,
} from '../../utils/block-list-rows';
import { BlockListHeading } from '../block-list/block-list-heading';
import type { MailboxSettingsFormData } from './mailbox-defaults';

interface StoredBlockListPages {
  /** The entries read so far, the form's first rows among them: a page loaded later is added at the end. */
  entries: readonly StoredBlockListEntry[];
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
}

interface BlockListFieldsProps {
  control: Control<MailboxSettingsFormData>;
  disabled?: boolean;
  /** Edit Mailbox: the stored Block list, a page at a time. */
  stored?: StoredBlockListPages;
}

/** Nobody took focus since it was lost: the cursor is not pulled out of a field. */
const isFocusFree = () => document.activeElement === document.body;

/**
 * Block List (Figma settings 6236-120500, 6236-120311): the addresses and domains whose emails are dropped, one input
 * per sender with its trash button, and Add Sender below. Blank rows are dropped on save; a value the server refuses is
 * marked on its row. A row that repeats one above it (case aside) is marked as it is typed, and Save stops on it: the
 * mark is read from the rows themselves, so it goes the moment either row changes. Load More adds the next page of the
 * stored list under the rows, which keep their edits.
 */
export function BlockListFields({ control, disabled = false, stored }: BlockListFieldsProps) {
  const { fields, append, remove } = useFieldArray({ control, name: 'blockList' });
  const entries = stored?.entries;
  const hasMore = stored?.hasMore ?? false;
  const isLoadingMore = stored?.isLoadingMore ?? false;
  const [openedWith] = useState(entries?.length ?? 0);
  const entriesInForm = useRef(openedWith);
  const loadMoreButton = useRef<HTMLButtonElement>(null);
  const addSenderButton = useRef<HTMLButtonElement>(null);
  // The browser drops the focus of Load More: the button is disabled while a page loads, and goes with the last one.
  const loadMoreHadFocus = useRef(false);
  // Before anyone can press Save: it removes a stored entry that has no row.
  useLayoutEffect(() => {
    const loaded = entries?.slice(entriesInForm.current) ?? [];
    if (loaded.length === 0) return;
    entriesInForm.current += loaded.length;
    const shouldFocus = loadMoreHadFocus.current && !hasMore && isFocusFree();
    if (shouldFocus) loadMoreHadFocus.current = false;
    append(blockListRowsOf(loaded), { shouldFocus, focusIndex: fields.length });
  }, [entries, append, hasMore, fields.length]);
  useLayoutEffect(() => {
    if (isLoadingMore || !loadMoreHadFocus.current) return;
    loadMoreHadFocus.current = false;
    if (isFocusFree()) (loadMoreButton.current ?? addSenderButton.current)?.focus({ preventScroll: true });
  }, [isLoadingMore]);
  const loadMore = (event: MouseEvent<HTMLButtonElement>) => {
    loadMoreHadFocus.current = document.activeElement === event.currentTarget;
    stored?.onLoadMore();
  };
  let loadStatus = '';
  if (isLoadingMore) loadStatus = 'Loading more senders';
  else if (entries && entries.length > openedWith) loadStatus = `${entries.length} senders loaded`;
  const rows = useWatch({ control, name: 'blockList' });
  const duplicates = new Map(blockListDuplicates(rows ?? []).map(({ index, message }) => [index, message]));
  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]">
      <BlockListHeading />
      {fields.length > 0 && (
        <div className="flex flex-col gap-[var(--spacing-system-xsf)]">
          <Label variant="large">Email or Domain</Label>
          {fields.map((row, index) => (
            <Controller
              key={row.id}
              name={`blockList.${index}.value`}
              control={control}
              render={({ field, fieldState: { error } }) => {
                // A duplicate mark the schema left is read live instead: the rows may no longer repeat. The server's own
                // refusal says the same and stays: it may repeat an entry of a page not loaded yet.
                const message =
                  error?.type === 'custom' && isDuplicateMessage(error.message)
                    ? duplicates.get(index)
                    : (error?.message ?? duplicates.get(index));
                return (
                  // The message hangs below its field (FieldWrapper): a row that has one keeps clear of the next row.
                  <div
                    className={cn(
                      'flex items-start gap-[var(--spacing-system-xsf)]',
                      message && 'pb-[var(--spacing-system-lf)]',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <Input
                        // The ref lets Add Sender put the cursor in the row it adds.
                        ref={field.ref}
                        aria-label={`Email or domain ${index + 1}`}
                        placeholder="name@example.com or example.com"
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        disabled={disabled}
                        invalid={!!message}
                        error={message}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Remove sender"
                      leftIcon={<TrashIcon />}
                      className="shrink-0 [&_svg]:!text-ods-error"
                      onClick={() => remove(index)}
                      disabled={disabled}
                    />
                  </div>
                );
              }}
            />
          ))}
        </div>
      )}
      {stored && (
        <div role="status" className="sr-only">
          {loadStatus}
        </div>
      )}
      {hasMore && (
        <Button
          ref={loadMoreButton}
          type="button"
          variant="outline"
          className="self-start"
          onClick={loadMore}
          disabled={disabled}
          loading={isLoadingMore}
        >
          Load More
        </Button>
      )}
      <Button
        ref={addSenderButton}
        type="button"
        variant="outline"
        leftIcon={<PlusCircleIcon className="text-ods-text-secondary" />}
        className="self-start"
        onClick={() => append({ value: '' })}
        disabled={disabled}
      >
        Add Sender
      </Button>
    </section>
  );
}
