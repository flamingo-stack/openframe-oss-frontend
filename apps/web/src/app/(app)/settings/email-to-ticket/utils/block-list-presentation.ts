// What the Block list says on screen (Figma settings 6236-119872, 6236-120311).

import { EmailBlockListEntryKind } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { pluralNoun } from '@/lib/pluralize';

/** The section's heading, the same on New Mailbox, Edit Mailbox and the details page. */
export const BLOCK_LIST_HEADING = {
  title: 'Block List',
  description: 'Emails from these addresses and domains are dropped. They never become tickets.',
} as const;

const KIND_LABEL = {
  [EmailBlockListEntryKind.ADDRESS]: 'Address',
  [EmailBlockListEntryKind.DOMAIN]: 'Domain',
} satisfies Record<EmailBlockListEntryKind, string>;

/** Beside a blocked value: an address or a whole domain. */
export function blockListKindLabel(kind: string): string {
  return presentationFor(KIND_LABEL, kind) ?? '';
}

/** DROPPED FOR 30 DAYS: "6 emails". */
export function blockListDroppedLabel(count: number): string {
  return `${count} ${pluralNoun(count, 'email')}`;
}

/** At most three senders by name; the rest are counted. */
function senderList(values: readonly string[]): string {
  const named = values.slice(0, 3).join(', ');
  const rest = values.length - 3;
  return rest > 0 ? `${named} and ${rest} more` : named;
}

/**
 * The toast of an Edit Mailbox save that the server took in part: the settings and some senders are saved, the rest
 * were refused and are marked on their rows. It names both, so nobody reads the save as lost.
 */
export function partialBlockListSaveToast(
  added: readonly string[],
  refused: readonly string[],
): { title: string; description: string } {
  const saved = added.length > 0 ? `Added to the Block list: ${senderList(added)}. ` : '';
  return {
    title: 'Mailbox saved in part',
    description: `${saved}Not added: ${senderList(refused)}. Fix the marked ${pluralNoun(refused.length, 'row')} and save again.`,
  };
}
