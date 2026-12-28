// The order of a save of Edit Mailbox's Block list. Additions go first, one at a time in the order of the rows, and an
// entry is removed only once the value that replaces it is stored: a refused value never unblocks the sender it was
// edited from (QA D11). A refused addition is reported on its row and the rest go on; a failed removal stops the save.

import { blockListChanges } from '../../utils/block-list-changes';
import { type BlockListRow, senderOf, type StoredBlockListEntry } from '../../utils/block-list-rows';

export type BlockListEntryAdd = (value: string) => Promise<{ entry: StoredBlockListEntry } | { error: string }>;
export type BlockListEntryRemove = (id: string) => Promise<{ error?: string }>;

export interface BlockListSaveResult {
  /** What is stored now, for the next save to compare against. */
  stored: StoredBlockListEntry[];
  /** The form's rows, each pointing at the entry stored for it, a refused one at the entry it would have replaced. */
  rows: BlockListRow[];
  /** The values this save added. */
  added: string[];
  /** Rows the server refused, with why and the value refused. */
  rowErrors: { index: number; value: string; message: string }[];
  /** A removal that failed. */
  error: string | null;
}

export async function saveBlockList(
  stored: readonly StoredBlockListEntry[],
  rows: readonly BlockListRow[],
  { add, remove }: { add: BlockListEntryAdd; remove: BlockListEntryRemove },
): Promise<BlockListSaveResult> {
  const { remove: toRemove, add: toAdd } = blockListChanges(stored, rows);
  const addedByRow = new Map<number, StoredBlockListEntry>();
  const keptByRow = new Map<number, StoredBlockListEntry>();
  const rowErrors: BlockListSaveResult['rowErrors'] = [];
  for (const { index, value, replaces } of toAdd) {
    const outcome = await add(value);
    if ('error' in outcome) {
      rowErrors.push({ index, value, message: outcome.error });
      if (replaces) keptByRow.set(index, replaces);
      continue;
    }
    addedByRow.set(index, outcome.entry);
  }

  const kept = new Set([...keptByRow.values()].map(entry => entry.id));
  const removed = new Set<string>();
  let error: string | null = null;
  for (const entry of toRemove.filter(({ id }) => !kept.has(id))) {
    const outcome = await remove(entry.id);
    if (outcome.error) {
      error = outcome.error;
      break;
    }
    removed.add(entry.id);
  }

  const added = [...addedByRow.values()];
  const storedNow = [...stored.filter(entry => !removed.has(entry.id)), ...added];
  const entryOfSender = new Map(storedNow.map(entry => [senderOf(entry.value), entry]));
  return {
    stored: storedNow,
    rows: rows.map((row, index) => {
      const entry = addedByRow.get(index) ?? entryOfSender.get(senderOf(row.value));
      if (entry) return { value: entry.value, entry };
      const replaced = keptByRow.get(index);
      return replaced ? { value: row.value, entry: replaced } : { value: row.value };
    }),
    added: added.map(entry => entry.value),
    rowErrors,
    error,
  };
}
