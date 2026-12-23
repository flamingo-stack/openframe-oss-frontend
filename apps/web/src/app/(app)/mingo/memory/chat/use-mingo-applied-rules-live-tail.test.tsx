import {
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
import { withMingoAppliedRules } from './use-mingo-applied-rules-live-tail';

const mocks = vi.hoisted(() => ({ graphql: vi.fn(), enabled: vi.fn(), waitForFlags: vi.fn() }));

vi.mock(import('../api/memory-api'), async importOriginal => ({
  ...(await importOriginal()),
  memoryGraphql: mocks.graphql,
}));
vi.mock('@/lib/feature-flags', () => ({
  featureFlags: { mingoMemory: { enabled: mocks.enabled } },
  waitForFeatureFlags: mocks.waitForFlags,
}));

const MARKER = { type: 'APPLIED_RULES', messageId: 'message-1', streamSeq: 21 };
const RULE = {
  entry: { id: 'rule-1' },
  revision: { id: 'rev-1', text: 'Patch on Sunday.', scope: { kind: 'TENANT', organizations: [] } },
};
const MESSAGE = { id: MARKER.messageId, lastChunkStreamSeq: 20, appliedMingoRules: [RULE] };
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
    expect(onEvent).toHaveBeenCalledExactlyOnceWith(
      { type: MARKER.type, messageId: MARKER.messageId, lastChunkStreamSeq: 20, appliedMingoRules: [RULE] },
      'admin-message',
    );

    const decoder = createMingoDecoder();
    const [chunk] = decoder.decode(onEvent.mock.calls[0]?.[0]).chunks;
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
      data: { messageId: MARKER.messageId, rules: [{ text: RULE.revision.text }] },
    });
    expect(applyChunkToMessages(messages.slice(1), chunk, wire)).toEqual(messages.slice(1));
  });

  it('rechecks access when the event is replayed after reconnect', async () => {
    mocks.graphql.mockResolvedValueOnce({ node: MESSAGE });
    mocks.graphql.mockResolvedValueOnce({ node: { ...MESSAGE, appliedMingoRules: [] } });
    mount();
    await emit();
    act(() => tail.onCatchUpStart?.());
    await emit();

    expect(mocks.graphql).toHaveBeenCalledTimes(2);
    expect(onEvent.mock.lastCall?.[0]).toMatchObject({ appliedMingoRules: [] });
  });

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
    expect(onEvent).not.toHaveBeenCalled();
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

  it('holds a marker until the feature flag is known', async () => {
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

    mocks.enabled.mockReturnValue(true);
    await act(async () => finishFlags());
    expect(mocks.graphql).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledTimes(1);
  });

  it('drops a marker if GraphQL no longer returns the message', async () => {
    mocks.graphql.mockResolvedValue({ node: null });
    mount();
    await emit();

    expect(onEvent).not.toHaveBeenCalled();
  });

  it('accepts a global response ID for the same streamed message', async () => {
    mocks.graphql.mockResolvedValue({ node: { ...MESSAGE, id: toGlobalId('Message', MARKER.messageId) } });
    mount();
    await emit();

    expect(onEvent).toHaveBeenCalledExactlyOnceWith(
      { type: MARKER.type, messageId: MARKER.messageId, lastChunkStreamSeq: 20, appliedMingoRules: [RULE] },
      'admin-message',
    );
  });

  it.each([toGlobalId('Message', 'different-message'), toGlobalId('Dialog', MARKER.messageId)])(
    'does not attach a returned node with the wrong identity (%s)',
    async id => {
      mocks.graphql.mockResolvedValue({ node: { ...MESSAGE, id } });
      mount();
      await emit();

      expect(onEvent).not.toHaveBeenCalled();
    },
  );
});
