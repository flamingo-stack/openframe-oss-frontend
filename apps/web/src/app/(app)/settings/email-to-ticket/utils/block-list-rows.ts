// The Block list rows of a mailbox form (contract part D). What a value may be is the server's to say: it answers a
// refused value with a user error naming its field, and the form marks that row. The form itself drops blank rows and
// marks a row that repeats one above it.

import { z } from 'zod';

export interface BlockListRow {
  value: string;
  /** The stored entry the row shows (Edit Mailbox); none for a row typed on this page. */
  entryId?: string;
}

/** A row that repeats a stored entry above it (the server would refuse it as a duplicate). */
export const DUPLICATE_OF_STORED_MESSAGE = 'This sender is already in the Block list.';
/** A row that repeats another new row above it. */
export const DUPLICATE_OF_ROW_MESSAGE = 'This sender is already listed above.';

const DUPLICATE_MESSAGES: readonly string[] = [DUPLICATE_OF_STORED_MESSAGE, DUPLICATE_OF_ROW_MESSAGE];

export function isDuplicateMessage(message: string | undefined): boolean {
  return message != null && DUPLICATE_MESSAGES.includes(message);
}

/**
 * The rows that repeat a row above them. The server matches a sender without regard to case (`UI-Check.Example.com`
 * and `ui-check.example.com` are one sender), so the form does too: the later row is marked, before anything is sent.
 */
export function blockListDuplicates(rows: readonly BlockListRow[]): { index: number; message: string }[] {
  const first = new Map<string, BlockListRow>();
  const duplicates: { index: number; message: string }[] = [];
  rows.forEach((row, index) => {
    const key = blockListRowValue(row).toLowerCase();
    if (!key) return;
    const earlier = first.get(key);
    if (!earlier) {
      first.set(key, row);
      return;
    }
    duplicates.push({ index, message: earlier.entryId ? DUPLICATE_OF_STORED_MESSAGE : DUPLICATE_OF_ROW_MESSAGE });
  });
  return duplicates;
}

export const blockListRowsSchema = z
  .array(z.object({ value: z.string(), entryId: z.string().optional() }))
  .superRefine((rows, ctx) => {
    for (const { index, message } of blockListDuplicates(rows)) {
      ctx.addIssue({ code: 'custom', path: [index, 'value'], message });
    }
  });

/** A stored entry, as Edit Mailbox reads and saves it. */
export interface StoredBlockListEntry {
  id: string;
  value: string;
}

/** The value a row sends: its text without the spaces around it. */
export function blockListRowValue(row: BlockListRow): string {
  return row.value.trim();
}

/** The values Save Mailbox sends (`activateMailbox.blockList`): blank rows dropped. */
export function blockListValues(rows: readonly BlockListRow[]): string[] {
  return rows.map(blockListRowValue).filter(Boolean);
}

/**
 * The row a refusal of Save Mailbox points at: `blockList.<i>` counts the values sent (blank rows dropped), from zero.
 */
export function blockListRowOfField(rows: readonly BlockListRow[], field: string | null | undefined): number | null {
  const match = field?.match(/^blockList\.(\d+)$/);
  if (!match) return null;
  const sentIndex = Number(match[1]);
  let seen = -1;
  for (const [index, row] of rows.entries()) {
    if (blockListRowValue(row)) seen += 1;
    if (seen === sentIndex) return index;
  }
  return null;
}

/** The rows Edit Mailbox opens with: one per stored entry, newest first as the server lists them. */
export function blockListRowsOf(stored: readonly StoredBlockListEntry[]): BlockListRow[] {
  return stored.map(entry => ({ value: entry.value, entryId: entry.id }));
}
