import {
  appliedRulesOf,
  appliedSessionNotesOf,
  applyChunkToMessages,
  type ChatMessage,
  createMingoDecoder,
  createWireState,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { ChatLiveTailOptions } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { withMingoAppliedRules } from './use-mingo-applied-rules-live-tail';

const mocks = vi.hoisted(() => ({ graphql: vi.fn(), enabled: vi.fn(), waitForFlags: vi.fn() }));

vi.mock(import('../api/memory-api'), async importOriginal => ({
  ...(await importOriginal()),
  memoryGraphql: mocks.graphql,
}));
vi.mock('@/lib/feature-flags', () => ({
  featureFlagsAnswered: () => useFeatureFlagsStore.getState().isLoaded,
  featureFlags: { mingoMemory: { enabled: mocks.enabled } },
  waitForFeatureFlags: mocks.waitForFlags,
}));

const MARKER = { type: 'APPLIED_RULES', messageId: 'message-1', streamSeq: 21 };
const RULE = {
  entry: { id: 'rule-1' },
  revision: { id: 'rev-1', text: 'Patch on Sunday.', scope: { kind: 'TENANT', organizations: [] } },
};
const NOTE = { entry: { id: 'note-1' }, revision: { id: 'note-rev-1', text: 'Alice is out Wednesday.' } };
const RESULT = {
  lastChunkStreamSeq: 20,
  appliedMingoRules: [RULE],
  appliedMingoSessionNotes: [NOTE],
};
const MESSAGE = { id: MARKER.messageId, ...RESULT };
const onEvent = vi.fn<ChatLiveTailOptions['onEvent']>();
let root: ReturnType<typeof createRoot>;
let tail: ChatLiveTailOptions;

const useLiveTail = withMingoAppliedRules(options => {
  tail = options;
});

function Probe({ dialogId }: { dialogId: string }) {
  useLiveTail({
    dialogId,
    enabled: true,
    fromSeq: null,
    onEvent,
    onConnect: () => {},
    onResync: () => {},
  });
  return null;
}

function mount(dialogId = 'dialog-1') {
  act(() => root.render(<Probe dialogId={dialogId} />));
}

async function emit(event: unknown = MARKER) {
  await act(async () => tail.onEvent(event, 'admin-message'));
}

describe('Applied Rules live tail', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.enabled.mockReturnValue(true);
    mocks.waitForFlags.mockResolvedValue(undefined);
    useFeatureFlagsStore.getState().setLoaded();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot(document.createElement('div'));
  });

  afterEach(() => act(() => root.unmount()));

  it('fetches the authorized snapshot once and attaches it to the earlier answer on replay', async () => {
    const globalId = toGlobalId('Message', MARKER.messageId);
    mocks.graphql.mockImplementation(async (_query, variables) => ({
      node: variables.id === globalId ? MESSAGE : null,
    }));
    mount();
    await emit({ ...MARKER, appliedMingoRules: [{ text: 'stale payload from an old gateway' }] });

    expect(mocks.graphql).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('lastChunkStreamSeq'),
      { id: globalId },
      expect.any(AbortSignal),
    );
    expect(onEvent).toHaveBeenNthCalledWith(1, MARKER, 'admin-message');
    expect(onEvent).toHaveBeenNthCalledWith(
      2,
      { type: MARKER.type, messageId: MARKER.messageId, ...RESULT },
      'admin-message',
    );

    const decoder = createMingoDecoder();
    const [chunk] = decoder.decode(onEvent.mock.calls[1]?.[0]).chunks;
    if (!chunk) throw new Error('Expected the authorized Applied Rules result');
    const messages: ChatMessage[] = [
      { id: 'stream-14', role: 'assistant', metadata: { streamSeq: 20 }, parts: [] },
      { id: 'stream-28', role: 'assistant', metadata: { streamSeq: 30 }, parts: [] },
    ];
    const wire = createWireState();
    const updated = applyChunkToMessages(messages, chunk, wire);
    expect(updated[1]).toBe(messages[1]);
    expect(updated[0]?.parts[0]).toMatchObject({
      type: 'data-applied-rules',
      data: {
        messageId: MARKER.messageId,
        rules: [{ text: RULE.revision.text }],
        sessionNotes: [{ id: NOTE.entry.id, revisionId: NOTE.revision.id, text: NOTE.revision.text }],
      },
    });
    expect(applyChunkToMessages(messages.slice(1), chunk, wire)).toEqual(messages.slice(1));
  });

  it('updates the earlier answer when approval advances the live turn before the snapshots arrive', async () => {
    let finishRead: (response: { node: typeof MESSAGE }) => void = () => {};
    mocks.graphql.mockReturnValue(
      new Promise(resolve => {
        finishRead = resolve;
      }),
    );
    const wire = createWireState();
    wire.setMessageId('stream-14');
    let messages: ChatMessage[] = [{ id: 'stream-14', role: 'assistant', metadata: { streamSeq: 20 }, parts: [] }];
    const decoder = createMingoDecoder();
    onEvent.mockImplementation(event => {
      for (const chunk of decoder.decode(event).chunks) {
        messages = applyChunkToMessages(messages, chunk, wire);
      }
    });
    mount();
    await emit();
    await emit({
      type: 'APPROVAL_REQUEST',
      approvalRequestId: 'approval-1',
      approvalType: 'CLIENT',
      toolCalls: [{ toolExecutionRequestId: 'tool-1', toolName: 'createKnowledgeBaseArticle', requiresApproval: true }],
      streamSeq: 22,
    });
    messages = applyChunkToMessages(messages, { type: 'message-metadata', messageMetadata: { streamSeq: 22 } }, wire);
    await act(async () => finishRead({ node: MESSAGE }));

    expect(messages).toHaveLength(1);
    expect(messages[0]?.metadata?.streamSeq).toBe(22);
    expect(messages[0]?.parts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'data-applied-rules',
          data: expect.objectContaining({
            messageId: MARKER.messageId,
            rules: [
              { id: RULE.entry.id, revisionId: RULE.revision.id, text: RULE.revision.text, scope: RULE.revision.scope },
            ],
            sessionNotes: [{ id: NOTE.entry.id, revisionId: NOTE.revision.id, text: NOTE.revision.text }],
          }),
        }),
        expect.objectContaining({ type: 'dynamic-tool', toolCallId: 'tool-1' }),
      ]),
    );
  });

  it('rechecks access when the event is replayed after reconnect', async () => {
    mocks.graphql.mockResolvedValueOnce({ node: MESSAGE });
    mocks.graphql.mockResolvedValueOnce({ node: { ...MESSAGE, appliedMingoRules: [], appliedMingoSessionNotes: [] } });
    mount();
    await emit();
    act(() => tail.onCatchUpStart?.());
    await emit();

    expect(mocks.graphql).toHaveBeenCalledTimes(2);
    expect(onEvent.mock.lastCall?.[0]).toMatchObject({ appliedMingoRules: [], appliedMingoSessionNotes: [] });
  });

  it.each([
    { node: { ...MESSAGE, appliedMingoRules: [], appliedMingoSessionNotes: [] }, sequence: RESULT.lastChunkStreamSeq },
    { node: null, sequence: MARKER.streamSeq },
  ])(
    'replaces raw history attribution on an encoded replay marker after access is revoked ($sequence)',
    async ({ node, sequence }) => {
      const encodedId = toGlobalId('Message', MARKER.messageId);
      const decoder = createMingoDecoder();
      const wire = createWireState();
      let messages: ChatMessage[] = [
        {
          id: 'later-row-of-the-same-answer',
          role: 'assistant',
          metadata: { streamSeq: 30 },
          parts: [
            {
              type: 'data-applied-rules',
              id: MARKER.messageId,
              data: {
                messageId: MARKER.messageId,
                rules: appliedRulesOf([RULE]),
                sessionNotes: appliedSessionNotesOf([NOTE]),
              },
            },
          ],
        },
      ];
      onEvent.mockImplementation(event => {
        for (const chunk of decoder.decode(event).chunks) {
          messages = applyChunkToMessages(messages, chunk, wire);
        }
      });
      mocks.graphql.mockResolvedValue({ node });
      mount();
      await emit({ ...MARKER, messageId: encodedId });

      expect(mocks.graphql).toHaveBeenCalledExactlyOnceWith(
        expect.any(String),
        { id: encodedId },
        expect.any(AbortSignal),
      );
      expect(onEvent).toHaveBeenNthCalledWith(1, MARKER, 'admin-message');
      expect(messages).toHaveLength(1);
      expect(messages[0]?.parts).toEqual([
        {
          type: 'data-applied-rules',
          id: MARKER.messageId,
          data: {
            messageId: MARKER.messageId,
            lastChunkStreamSeq: sequence,
            rules: [],
            sessionNotes: [],
          },
        },
      ]);
    },
  );

  it('discards the previous dialog’s pending read when switching dialogs', async () => {
    let finishRead: (response: { node: typeof MESSAGE }) => void = () => {};
    mocks.graphql.mockReturnValue(
      new Promise(resolve => {
        finishRead = resolve;
      }),
    );
    mount();
    await emit();
    const signal = mocks.graphql.mock.calls[0]?.[2] as AbortSignal;
    mount('dialog-2');

    expect(signal.aborted).toBe(true);
    await act(async () => finishRead({ node: MESSAGE }));
    expect(onEvent).toHaveBeenCalledExactlyOnceWith(MARKER, 'admin-message');
  });

  it('passes text through without a request and drops markers while memory is disabled', async () => {
    mocks.enabled.mockReturnValue(false);
    mount();
    const text = { type: 'TEXT', text: 'Scheduled.', streamSeq: 20 };
    act(() => tail.onEvent(text, 'admin-message'));
    await emit();

    expect(mocks.graphql).not.toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledExactlyOnceWith(text, 'admin-message');
  });

  it('binds the answer while the flag loads and waits for it before reading snapshots', async () => {
    useFeatureFlagsStore.getState().reset();
    let finishFlags: () => void = () => {};
    mocks.waitForFlags.mockReturnValue(
      new Promise<void>(resolve => {
        finishFlags = resolve;
      }),
    );
    mocks.enabled.mockReturnValue(false);
    mocks.graphql.mockResolvedValue({ node: MESSAGE });
    mount();
    await emit();
    expect(mocks.graphql).not.toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledExactlyOnceWith(MARKER, 'admin-message');

    mocks.enabled.mockReturnValue(true);
    useFeatureFlagsStore.getState().setLoaded();
    await act(async () => finishFlags());
    expect(mocks.graphql).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenNthCalledWith(
      2,
      { type: MARKER.type, messageId: MARKER.messageId, ...RESULT },
      'admin-message',
    );
  });

  it('keeps the existing attribution when the GraphQL read fails temporarily', async () => {
    mocks.graphql.mockRejectedValue(new Error('Request failed with status 502'));
    mount();
    await emit();

    expect(onEvent).toHaveBeenCalledExactlyOnceWith(MARKER, 'admin-message');
  });

  it('accepts a global response ID for the same streamed message', async () => {
    mocks.graphql.mockResolvedValue({ node: { ...MESSAGE, id: toGlobalId('Message', MARKER.messageId) } });
    mount();
    await emit();

    expect(onEvent).toHaveBeenNthCalledWith(
      2,
      { type: MARKER.type, messageId: MARKER.messageId, ...RESULT },
      'admin-message',
    );
  });

  it.each([toGlobalId('Message', 'different-message'), toGlobalId('Dialog', MARKER.messageId)])(
    'does not attach a returned node with the wrong identity (%s)',
    async id => {
      mocks.graphql.mockResolvedValue({ node: { ...MESSAGE, id } });
      mount();
      await emit();

      expect(onEvent).toHaveBeenCalledExactlyOnceWith(MARKER, 'admin-message');
    },
  );
});
