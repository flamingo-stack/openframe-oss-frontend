// The Block list rows of a mailbox form (contract part D). What a value may be is the server's to say: it answers a
// refused value with a user error naming its field, and the form marks that row. The form itself drops blank rows, marks a
// row that repeats one above it, and stops a link.

import { z } from 'zod';

/** A stored entry, as Edit Mailbox reads and saves it. */
export interface StoredBlockListEntry {
  id: string;
  value: string;
}

export interface BlockListRow {
  value: string;
  /** The stored entry the row opened with (Edit Mailbox); none for a row typed on this page. */
  entry?: StoredBlockListEntry;
}

/** A row that repeats an entry the Block list keeps (the server would refuse it as a duplicate). */
export const DUPLICATE_OF_STORED_MESSAGE = 'This sender is already in the Block list.';
/** A row that repeats a row above it that is not kept as stored: new, or a stored entry edited into this value. */
export const DUPLICATE_OF_ROW_MESSAGE = 'This sender is already listed above.';

/** A row with a colon in it: a link, not a sender. The gateway refuses a request that carries one (QA MINOR 8). */
export const NOT_A_SENDER_MESSAGE = 'Enter one email address or one domain, such as name@example.com or example.com.';

const DUPLICATE_MESSAGES: readonly string[] = [DUPLICATE_OF_STORED_MESSAGE, DUPLICATE_OF_ROW_MESSAGE];

export function isDuplicateMessage(message: string | undefined): boolean {
  return message != null && DUPLICATE_MESSAGES.includes(message);
}

/** A non-ASCII domain in its xn-- form, as the server stores it; any other text, or what is not a domain, as it is. */
function asciiDomain(domain: string): string {
  if (/^\p{ASCII}*$/u.test(domain) || /[\s/\\?#:@%]/.test(domain)) return domain;
  try {
    return new URL(`http://${domain}`).hostname;
  } catch {
    return domain;
  }
}

/** What the server drops at both ends of a value: whitespace, space separators and invisible format characters. */
const EDGES = /^[\s\p{Z}\p{Cf}]+|[\s\p{Z}\p{Cf}]+$/gu;

/**
 * A sender as the server stores it: without what surrounds it (`EDGES`), in lower case, a non-ASCII domain in its xn--
 * form. Two spellings of one sender are one entry.
 */
export function senderOf(value: string): string {
  const sender = value.replace(EDGES, '').toLowerCase();
  const domainStart = sender.lastIndexOf('@') + 1;
  return sender.slice(0, domainStart) + asciiDomain(sender.slice(domainStart));
}

/**
 * The rows that repeat another. The server matches a sender without regard to case (`UI-Check.Example.com` and
 * `ui-check.example.com` are one sender), so the form does too, before anything is sent. A row that repeats an entry
 * the save keeps is already in the Block list, wherever that entry's row stands. Otherwise the later of two rows is
 * marked: an edited row is a new value (the save adds it and removes the entry it replaces), so it is a row above, not
 * the Block list (QA 17tkuw6dfc6).
 */
export function blockListDuplicates(rows: readonly BlockListRow[]): { index: number; message: string }[] {
  const kept = new Set(rows.filter(keepsStoredEntry).map(row => senderOf(row.value)));
  const seen = new Set<string>();
  const duplicates: { index: number; message: string }[] = [];
  rows.forEach((row, index) => {
    const sender = senderOf(row.value);
    if (!sender || keepsStoredEntry(row)) return;
    if (kept.has(sender)) duplicates.push({ index, message: DUPLICATE_OF_STORED_MESSAGE });
    else if (seen.has(sender)) duplicates.push({ index, message: DUPLICATE_OF_ROW_MESSAGE });
    seen.add(sender);
  });
  return duplicates;
}

export const blockListRowsSchema = z
  .array(z.object({ value: z.string(), entry: z.object({ id: z.string(), value: z.string() }).optional() }))
  .superRefine((rows, ctx) => {
    rows.forEach((row, index) => {
      if (keepsStoredEntry(row) || !row.value.includes(':')) return;
      ctx.addIssue({ code: 'custom', path: [index, 'value'], message: NOT_A_SENDER_MESSAGE });
    });
    for (const { index, message } of blockListDuplicates(rows)) {
      ctx.addIssue({ code: 'custom', path: [index, 'value'], message });
    }
  });

/** The value a row sends: its text without the spaces around it. */
export function blockListRowValue(row: BlockListRow): string {
  return row.value.trim();
}

/** Whether a row still shows its stored entry unchanged, letter case aside, so a save keeps that entry. */
export function keepsStoredEntry(row: BlockListRow): boolean {
  return row.entry != null && senderOf(row.value) === senderOf(row.entry.value);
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
  return stored.map(entry => ({ value: entry.value, entry }));
}
