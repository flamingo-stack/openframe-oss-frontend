// What a save of Edit Mailbox's Block list changes: the API adds and removes entries one by one (contract part D).

import { type BlockListRow, blockListRowValue, keepsStoredEntry, type StoredBlockListEntry } from './block-list-rows';

export interface BlockListChanges {
  /** Stored entries to remove: dropped from the list, or edited into another value. */
  remove: StoredBlockListEntry[];
  /** Values to add, each with the form row it came from. */
  add: { index: number; value: string }[];
}

/** A row keeps its stored entry while its value is unchanged; an edited row is that entry removed and the value added. */
export function blockListChanges(
  stored: readonly StoredBlockListEntry[],
  rows: readonly BlockListRow[],
): BlockListChanges {
  const byId = new Map(stored.map(entry => [entry.id, entry]));
  const kept = new Set<string>();
  const add: BlockListChanges['add'] = [];
  rows.forEach((row, index) => {
    if (row.entry && byId.has(row.entry.id) && keepsStoredEntry(row)) {
      kept.add(row.entry.id);
      return;
    }
    const value = blockListRowValue(row);
    if (value) add.push({ index, value });
  });
  return { remove: stored.filter(entry => !kept.has(entry.id)), add };
}
