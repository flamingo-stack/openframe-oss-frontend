// What a save of Edit Mailbox's Block list changes: the API adds and removes entries one by one (contract part D). The
// rows are compared with the stored entries by sender, whichever row holds it: two rows swapped, or a row edited into
// the value of a trashed one, change nothing the server would refuse as a duplicate.

import { type BlockListRow, blockListRowValue, senderOf, type StoredBlockListEntry } from './block-list-rows';

export interface BlockListAddition {
  /** The form row the value came from. */
  index: number;
  value: string;
  /** The stored entry the row was edited from: removed only once the value is stored. */
  replaces?: StoredBlockListEntry;
}

export interface BlockListChanges {
  /** Stored entries no row holds any more: dropped from the list, or edited into another value. */
  remove: StoredBlockListEntry[];
  /** Values to add. */
  add: BlockListAddition[];
}

export function blockListChanges(
  stored: readonly StoredBlockListEntry[],
  rows: readonly BlockListRow[],
): BlockListChanges {
  const wanted = new Set(rows.map(row => senderOf(row.value)));
  const storedSenders = new Set(stored.map(entry => senderOf(entry.value)));
  const remove = stored.filter(entry => !wanted.has(senderOf(entry.value)));
  const add = rows.flatMap((row, index): BlockListAddition[] => {
    const value = blockListRowValue(row);
    if (!value || storedSenders.has(senderOf(value))) return [];
    const replaces = remove.find(entry => entry.id === row.entry?.id);
    return [{ index, value, ...(replaces && { replaces }) }];
  });
  return { remove, add };
}
