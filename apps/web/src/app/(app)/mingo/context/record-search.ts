import {
  OPENFRAME_RECORD_TYPE,
  type OpenFrameRecordKind,
  recordLinkMarkdown,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { ChatContextItem } from '@flamingo-stack/openframe-frontend-core/components/chat';
import type { ChatRuntime } from '@flamingo-stack/openframe-frontend-core/contexts';
import type { IEnvironment } from 'relay-runtime';
import { searchRelayRecords } from './relay-items';
import { fetchPolicies, fetchQueriesPage, fetchTicketsPage } from './rest-items';

/** How many records a command offers. */
const RECORDS_OFFERED = 8;

type RecordSearch = (environment: IEnvironment, query: string) => Promise<ChatContextItem[]>;

const relay =
  (kind: Parameters<typeof searchRelayRecords>[1]): RecordSearch =>
  (environment, query) =>
    searchRelayRecords(environment, kind, query, RECORDS_OFFERED);

/** Every kind is found by the query its `@` picker lists it with. */
const SEARCHES: Record<OpenFrameRecordKind, RecordSearch> = {
  DEVICE: relay('DEVICE'),
  ORGANIZATION: relay('ORGANIZATION'),
  USER: relay('USER'),
  KB_ARTICLE: relay('KB_ARTICLE'),
  KB_FOLDER: relay('KB_FOLDER'),
  SCRIPT: relay('SCRIPT'),
  SCHEDULED_SCRIPT: relay('SCHEDULED_SCRIPT'),
  INSIGHT: relay('INSIGHT'),
  SOFTWARE: relay('SOFTWARE'),
  VULNERABILITY: relay('VULNERABILITY'),
  TICKET: async (_, query) => (await fetchTicketsPage(query, null)).items,
  POLICY: (_, query) => fetchPolicies(query),
  QUERY: async (_, query) => (await fetchQueriesPage(query, 0)).items,
};

/**
 * The records a playbook's command or form offers, found here with the person's own access: OpenFrame's records are
 * never searched by the hub. What is put after the command is the record's link, which the composer draws as its chip.
 */
export function openFrameRecordSearch(environment: IEnvironment): NonNullable<ChatRuntime['searchOpenFrameRecords']> {
  return async ({ kind, query }) => {
    const items = await SEARCHES[kind](environment, query);
    return items.slice(0, RECORDS_OFFERED).map(item => ({
      value: recordLinkMarkdown({ type: OPENFRAME_RECORD_TYPE[kind], id: item.id }, item.label),
      label: item.label,
    }));
  };
}
