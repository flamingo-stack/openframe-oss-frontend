import {
  extractRecordLinks,
  openFrameRecordKindOf,
  parseRecordHref,
  type RecordLink,
  recordLinkMarkdown,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { ChatContextItem } from '@flamingo-stack/openframe-frontend-core/components/chat';
import type { ContextRefWithLabel } from './context-types';

/** A command and the record address right after it, as the hub writes one for an OpenFrame page (it knows no name). */
const COMMAND_WITH_ADDRESS = /^(\/[a-z][a-z0-9-]*)\s+(record:\/\/\S+)\s*$/;
const COMMAND = /^\/[a-z][a-z0-9-]*(?:\s|$)/;

/**
 * A playbook's command about the record on screen, as a person reads it: the hub answers
 * `/disk-cleanup record://device/<id>` and the page knows the device is ACME-LT-042. Any other message is unchanged.
 */
export function nameCommandRecord(message: string, view: ContextRefWithLabel | null): string {
  const [, command, address] = COMMAND_WITH_ADDRESS.exec(message) ?? [];
  const record = address ? parseRecordHref(address) : null;
  if (!record || !view || view.id !== record.id || openFrameRecordKindOf(record.type) !== view.type) return message;
  return `${command} ${recordLinkMarkdown(record, view.label)}`;
}

/**
 * The records a command names, attached to its message: the agent fills a playbook from the attached record, never from
 * the words after the command. One already attached (picked in the composer) is not repeated.
 */
export function withCommandRecords(text: string, attached: readonly ChatContextItem[] = []): ChatContextItem[] {
  const command = text.trim();
  if (!COMMAND.test(command)) return [...attached];
  const address = parseRecordHref(COMMAND_WITH_ADDRESS.exec(command)?.[2]);
  const named: (RecordLink & { label?: string })[] = address ? [address] : extractRecordLinks(command);
  const items = [...attached];
  for (const { type, id, label } of named) {
    const kind = openFrameRecordKindOf(type);
    if (!kind || items.some(item => item.type === kind && item.id === id)) continue;
    items.push({ type: kind, id, label: label ?? id });
  }
  return items;
}
