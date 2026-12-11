'use client';

import { useDeferredValue } from 'react';
import { create } from 'zustand';
import { markListChanged } from '@/lib/list-refresh';
import { getQueryClient } from '@/lib/query-client';
import { policiesQueryKeys } from '../../monitoring/hooks/use-policies';
import { queriesQueryKeys } from '../../monitoring/hooks/use-queries';
import { MESSAGE_TYPE } from '../../tickets/constants';
import { dialogsQueryKeys } from '../../tickets/utils/query-keys';

/** The lists a Mingo write tool can change a row of. */
export type MingoCreatedEntity =
  'script' | 'scriptSchedule' | 'policy' | 'query' | 'ticket' | 'knowledgeBase' | 'mdmProfile';

/** The Relay lists, refreshed through a `fetchKey` (see `useMingoCreatedEpoch`). */
type RelayListEntity = Extract<MingoCreatedEntity, 'script' | 'scriptSchedule' | 'knowledgeBase'>;

/**
 * Mingo's write tools by the name the ai-agent publishes as `toolFunction`
 * (its `*ToolCallArguments.TOOL_NAME`), mapped to the list whose rows each one
 * adds, changes or removes. Assigning or unassigning devices changes a row's
 * device count; the knowledge base list shows folders as well as articles, so a
 * folder write refreshes it too. `createScript` is the pre-V2 name, still
 * registered on the server; `addScriptsToSchedule` and `assignDevicesToSchedule`
 * likewise sit beside their newer names.
 *
 * Left out on purpose: reads (`get*`, `list*`, `runLiveQuery`), tag writes,
 * ticket notes and replies, `assignItem` links and `proposeTicketClosure`, none
 * of which changes a row of these lists.
 */
const WRITE_TOOL_ENTITY: Readonly<Record<string, MingoCreatedEntity>> = {
  createScriptV2: 'script',
  createScript: 'script',
  updateScriptV2: 'script',
  deleteScriptV2: 'script',

  createScriptSchedule: 'scriptSchedule',
  updateScriptSchedule: 'scriptSchedule',
  deleteScriptSchedule: 'scriptSchedule',
  addScriptScheduleScripts: 'scriptSchedule',
  addScriptsToSchedule: 'scriptSchedule',
  assignScriptScheduleDevices: 'scriptSchedule',
  assignDevicesToSchedule: 'scriptSchedule',
  unassignScriptScheduleDevices: 'scriptSchedule',
  unassignDevicesFromSchedule: 'scriptSchedule',

  createPolicy: 'policy',
  updatePolicy: 'policy',
  deletePolicy: 'policy',
  assignDevicesToPolicy: 'policy',
  unassignDevicesFromPolicy: 'policy',

  createScheduledQuery: 'query',
  updateScheduledQuery: 'query',
  deleteScheduledQuery: 'query',
  assignDevicesToScheduledQuery: 'query',
  unassignDevicesFromScheduledQuery: 'query',

  createTicket: 'ticket',
  updateTicket: 'ticket',
  assignTicket: 'ticket',
  unassignTicket: 'ticket',
  confirmTicketClosure: 'ticket',

  createKnowledgeBaseArticle: 'knowledgeBase',
  createKnowledgeBaseFolder: 'knowledgeBase',
  updateKnowledgeBaseArticle: 'knowledgeBase',
  deleteKnowledgeBaseItem: 'knowledgeBase',
  moveKnowledgeBaseItem: 'knowledgeBase',
  renameKnowledgeBaseFolder: 'knowledgeBase',
  publishKnowledgeBaseArticle: 'knowledgeBase',
  unpublishKnowledgeBaseArticle: 'knowledgeBase',
  archiveKnowledgeBaseArticle: 'knowledgeBase',
  unarchiveKnowledgeBaseArticle: 'knowledgeBase',
  addTagToKnowledgeBaseItem: 'knowledgeBase',
  removeTagFromKnowledgeBaseItem: 'knowledgeBase',
  createMdmProfile: 'mdmProfile',
  assignMdmProfile: 'mdmProfile',
  updateMdmProfileIncidentRule: 'mdmProfile',
  deleteMdmProfile: 'mdmProfile',
  retryMdmProfile: 'mdmProfile',
};

/** What of a stream chunk tells whether a tool call changed something. */
interface ToolChunk {
  type?: string;
  toolFunction?: string;
  success?: boolean;
}

/** The list a finished tool call changed a row of, or null when it changed none. */
export function createdEntityOf(chunk: ToolChunk): MingoCreatedEntity | null {
  if (chunk.type !== MESSAGE_TYPE.EXECUTED_TOOL || chunk.success !== true || !chunk.toolFunction) return null;
  // An own key only: an inherited name (`toString`, `constructor`) is no tool.
  return Object.hasOwn(WRITE_TOOL_ENTITY, chunk.toolFunction) ? WRITE_TOOL_ENTITY[chunk.toolFunction] : null;
}

interface MingoCreatedEntitiesStore {
  /** Bumped once per write Mingo made; a Relay list passes its own as `fetchKey`. */
  epoch: Record<RelayListEntity, number>;
  bump: (entity: RelayListEntity) => void;
}

/**
 * Mingo creates, edits and deletes entities server-side, out of reach of the
 * pages' own mutations, so a list behind the chat would keep its old rows until
 * a reload.
 *
 * A mounted Relay query cannot be refetched from outside it (the reasoning is on
 * `bumpDeviceEpoch`): only a new `fetchKey` makes it fetch again, so each Relay
 * list reads its own counter from here. A react-query list is invalidated by key
 * instead. Either way only the written entity's list refreshes, and only when it
 * is on screen.
 */
export const useMingoCreatedEntitiesStore = create<MingoCreatedEntitiesStore>()(set => ({
  epoch: { script: 0, scriptSchedule: 0, knowledgeBase: 0 },
  bump: entity => set(state => ({ epoch: { ...state.epoch, [entity]: state.epoch[entity] + 1 } })),
}));

function refreshList(entity: MingoCreatedEntity): void {
  switch (entity) {
    case 'mdmProfile':
      markListChanged('mdmProfiles');
      return;
    case 'policy':
      void getQueryClient().invalidateQueries({ queryKey: policiesQueryKeys.lists() });
      return;
    case 'query':
      // Monitoring → Queries and a device's Queries tab; a query's own page is untouched.
      void getQueryClient().invalidateQueries({ queryKey: queriesQueryKeys.lists() });
      return;
    case 'ticket': {
      // The table and the board columns; ticket details and statistics are untouched.
      const queryClient = getQueryClient();
      void queryClient.invalidateQueries({ queryKey: dialogsQueryKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: dialogsQueryKeys.boardColumns() });
      return;
    }
    default:
      useMingoCreatedEntitiesStore.getState().bump(entity);
  }
}

/** Note a stream chunk; refreshes a list only when the chunk is a successful write. */
export function noteMingoToolExecuted(chunk: ToolChunk): void {
  const entity = createdEntityOf(chunk);
  if (entity) refreshList(entity);
}

/**
 * The counter a Relay list adds to its `fetchKey`, so a write by Mingo refetches
 * it. DEFERRED like `useDeviceEpoch`: a new `fetchKey` suspends, and deferred the
 * list keeps its rows on screen until the new ones arrive instead of dropping to
 * its skeleton.
 */
export function useMingoCreatedEpoch(entity: RelayListEntity): number {
  return useDeferredValue(useMingoCreatedEntitiesStore(state => state.epoch[entity]));
}
