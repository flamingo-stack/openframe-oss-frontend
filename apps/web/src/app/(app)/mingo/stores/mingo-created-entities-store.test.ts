import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { queriesQueryKeys } from '../../monitoring/hooks/use-queries';
import { createdEntityOf, noteMingoToolExecuted, useMingoCreatedEntitiesStore } from './mingo-created-entities-store';

const invalidateQueries = vi.fn();
vi.mock('@/lib/query-client', () => ({ getQueryClient: () => ({ invalidateQueries }) }));

const executed = (toolFunction: string, success = true) => ({ type: 'EXECUTED_TOOL', toolFunction, success });

/**
 * Mingo's writes happen server-side, so the list behind the chat learns about
 * them only from the stream. These pin which chunk refreshes which list, and
 * that every other list is left alone.
 */
describe('mingo created entities', () => {
  beforeEach(() => {
    invalidateQueries.mockClear();
    useMingoCreatedEntitiesStore.setState({ epoch: { script: 0, scriptSchedule: 0, knowledgeBase: 0 } });
  });

  it.each([
    ['script', ['createScriptV2', 'createScript', 'updateScriptV2', 'deleteScriptV2']],
    [
      'scriptSchedule',
      [
        'createScriptSchedule',
        'updateScriptSchedule',
        'deleteScriptSchedule',
        'addScriptScheduleScripts',
        'addScriptsToSchedule',
        'assignScriptScheduleDevices',
        'assignDevicesToSchedule',
        'unassignScriptScheduleDevices',
        'unassignDevicesFromSchedule',
      ],
    ],
    ['policy', ['createPolicy', 'updatePolicy', 'deletePolicy', 'assignDevicesToPolicy', 'unassignDevicesFromPolicy']],
    [
      'query',
      [
        'createScheduledQuery',
        'updateScheduledQuery',
        'deleteScheduledQuery',
        'assignDevicesToScheduledQuery',
        'unassignDevicesFromScheduledQuery',
      ],
    ],
    ['ticket', ['createTicket', 'updateTicket', 'assignTicket', 'unassignTicket', 'confirmTicketClosure']],
    [
      'knowledgeBase',
      [
        'createKnowledgeBaseArticle',
        'createKnowledgeBaseFolder',
        'updateKnowledgeBaseArticle',
        'deleteKnowledgeBaseItem',
        'moveKnowledgeBaseItem',
        'renameKnowledgeBaseFolder',
        'publishKnowledgeBaseArticle',
        'unpublishKnowledgeBaseArticle',
        'archiveKnowledgeBaseArticle',
        'unarchiveKnowledgeBaseArticle',
        'addTagToKnowledgeBaseItem',
        'removeTagFromKnowledgeBaseItem',
      ],
    ],
  ])('maps every %s write tool to its list', (entity, tools) => {
    for (const tool of tools) expect(createdEntityOf(executed(tool)), tool).toBe(entity);
  });

  it('ignores a failed write, a tool still running and any other tool', () => {
    expect(createdEntityOf(executed('createScriptV2', false))).toBeNull();
    expect(createdEntityOf(executed('createScheduledQuery', false))).toBeNull();
    expect(createdEntityOf({ type: 'EXECUTING_TOOL', toolFunction: 'createScheduledQuery' })).toBeNull();
    expect(createdEntityOf({ type: 'EXECUTED_TOOL', toolFunction: 'createScheduledQuery' })).toBeNull();
    expect(createdEntityOf(executed('runCommandV2'))).toBeNull();
    expect(createdEntityOf({ type: 'TEXT' })).toBeNull();
  });

  it.each([
    'getScheduledQuery',
    'listScheduledQueries',
    'runLiveQuery',
    'getPolicy',
    'listScriptsV2',
    'createTag',
    'updateTag',
    'deleteTag',
    'addTicketNote',
    'sendTicketReply',
    'assignItem',
    'proposeTicketClosure',
  ])('refreshes no list for %s', tool => {
    expect(createdEntityOf(executed(tool))).toBeNull();
  });

  it('takes no inherited object key for a tool', () => {
    expect(createdEntityOf(executed('toString'))).toBeNull();
    expect(createdEntityOf(executed('constructor'))).toBeNull();
  });

  it('bumps only the written Relay list', () => {
    noteMingoToolExecuted(executed('createKnowledgeBaseArticle'));
    noteMingoToolExecuted(executed('updateScriptV2'));

    expect(useMingoCreatedEntitiesStore.getState().epoch).toEqual({ script: 1, scriptSchedule: 0, knowledgeBase: 1 });
    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it('invalidates only the policy list for a policy', () => {
    noteMingoToolExecuted(executed('createPolicy'));

    expect(invalidateQueries).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['policies', 'list'] });
    expect(useMingoCreatedEntitiesStore.getState().epoch).toEqual({ script: 0, scriptSchedule: 0, knowledgeBase: 0 });
  });

  it('invalidates only the query lists for a scheduled query, its details untouched', () => {
    noteMingoToolExecuted(executed('createScheduledQuery'));
    noteMingoToolExecuted(executed('updateScheduledQuery'));

    expect(invalidateQueries.mock.calls).toEqual([
      [{ queryKey: ['queries', 'list'] }],
      [{ queryKey: ['queries', 'list'] }],
    ]);
    expect(useMingoCreatedEntitiesStore.getState().epoch).toEqual({ script: 0, scriptSchedule: 0, knowledgeBase: 0 });
  });

  it('invalidates the ticket table and board columns for a ticket', () => {
    noteMingoToolExecuted(executed('createTicket'));

    expect(invalidateQueries.mock.calls).toEqual([
      [{ queryKey: ['dialogs', 'list'] }],
      [{ queryKey: ['dialogs', 'boardColumn'] }],
    ]);
  });

  it('refreshes nothing for a chunk that wrote nothing', () => {
    noteMingoToolExecuted(executed('createScriptV2', false));
    noteMingoToolExecuted(executed('getScheduledQuery'));
    noteMingoToolExecuted({ type: 'TEXT' });

    expect(invalidateQueries).not.toHaveBeenCalled();
    expect(useMingoCreatedEntitiesStore.getState().epoch).toEqual({ script: 0, scriptSchedule: 0, knowledgeBase: 0 });
  });
});

/** The key the store invalidates must reach the lists the pages read, whatever their params, and nothing else. */
describe('queriesQueryKeys.lists', () => {
  it("matches every list (the Queries tab's and a device tab's) and no query's own page", async () => {
    const client = new QueryClient();
    client.setQueryData(queriesQueryKeys.list(), []);
    client.setQueryData(queriesQueryKeys.list({ team_id: 3 }), []);
    client.setQueryData(queriesQueryKeys.detail(7), {});

    await client.invalidateQueries({ queryKey: queriesQueryKeys.lists() });

    const invalidated = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;
    expect(invalidated(queriesQueryKeys.list())).toBe(true);
    expect(invalidated(queriesQueryKeys.list({ team_id: 3 }))).toBe(true);
    expect(invalidated(queriesQueryKeys.detail(7))).toBe(false);
  });
});
