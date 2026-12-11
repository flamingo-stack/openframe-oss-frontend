/**
 * A ticket's client chat on the lib's real chat engine: a chat message the live tail draws around a reread of the
 * thread stays on the page. The page read replaces the thread and may lack the message, and the tail does not deliver
 * it again, so the thread is read once more. Only the live tail, the history read and the send are stood in for.
 */

import type { ChatMessage } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type {
  ChatLiveTailOptions,
  FetchDialogMessagesResult,
  UnifiedChatState,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { useTicketClientChat } from './use-ticket-client-chat';
import { TICKET_REREAD_MS } from './use-ticket-refresh';

const feed = vi.hoisted(() => ({
  onEvent: null as ((payload: unknown) => void) | null,
  history: vi.fn(),
}));

vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', async importOriginal => ({
  ...(await importOriginal<object>()),
  jetStreamLiveTail: () => (options: ChatLiveTailOptions) => {
    feed.onEvent =
      options.enabled && options.fromSeq !== undefined ? payload => options.onEvent(payload, 'message') : null;
  },
  createMingoGraphqlHistory: () => feed.history,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('../../mingo/hooks/use-mingo-unified-chat-state', () => ({ postMingoGraphql: vi.fn() }));
vi.mock('@/lib/nats/nats-app-config', () => ({
  useNatsAppConfig: () => ({ getWsUrl: () => 'wss://nats.test', onBeforeReconnect: undefined }),
}));
vi.mock('../services', () => ({ ticketService: { sendMessage: vi.fn(), resolveApprovalRequest: vi.fn() } }));
vi.mock('../email/use-email-reply-publisher', () => ({
  useEmailReplyPublisher: () => ({ publishEmail: vi.fn(), chatSendFailure: vi.fn() }),
}));

const line = (streamSeq: number, text: string): ChatMessage => ({
  id: `h-${streamSeq}`,
  role: 'user',
  metadata: { createdAt: `2026-12-10T10:00:0${streamSeq}Z`, streamSeq, author: { name: 'User', authorType: 'user' } },
  parts: [{ type: 'text', text }],
});
const FIRST = line(1, 'first');
const SECOND = line(3, 'second');
const pageOf = (...thread: ChatMessage[]): FetchDialogMessagesResult => ({ thread, nextCursor: null });

const REOPENED = { type: 'TICKET_EVENT', kind: 'REOPENED', streamSeq: 2 };
const SECOND_LIVE = { type: 'DIRECT_MESSAGE', ownerType: 'CLIENT', text: 'second', streamSeq: 3 };

const seen: { chat: UnifiedChatState | null } = { chat: null };
const onTicketChanged = vi.fn();

function Probe({ email }: { email: boolean }) {
  const chat = useTicketClientChat({
    dialogId: 'dialog-1',
    isDirectMode: true,
    assistantName: 'Fae',
    baselineModel: null,
    modelsByProvider: undefined,
    onTicketChanged,
    email: { enabled: email, ticketId: 'ticket-1', replyRoute: null },
  });
  useEffect(() => {
    seen.chat = chat;
  });
  return null;
}

const texts = () =>
  seen.chat?.messages.map(message => message.parts.map(part => (part.type === 'text' ? part.text : '')).join(''));
const deliver = (payload: unknown) => act(() => feed.onEvent?.(payload));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** The next page read, answered when the test says so. */
function holdPage() {
  let answer: (page: FetchDialogMessagesResult) => void = () => {};
  feed.history.mockReturnValueOnce(new Promise(resolve => (answer = resolve)));
  return (page: FetchDialogMessagesResult) =>
    act(async () => {
      answer(page);
      await vi.advanceTimersByTimeAsync(0);
    });
}

let root: Root;

async function open(email: boolean) {
  feed.history.mockResolvedValueOnce(pageOf(FIRST));
  act(() => root.render(<Probe email={email} />));
  await pass(0);
  expect(texts()).toEqual(['first']);
  expect(feed.history).toHaveBeenCalledTimes(1);
}

describe.each([
  ['an email-to-ticket chat', true],
  ['a chat without email-to-ticket', false],
])('a live chat message around a reread of the thread, in %s', (_name, email) => {
  beforeEach(async () => {
    vi.useFakeTimers();
    feed.onEvent = null;
    feed.history.mockReset().mockResolvedValue(pageOf(FIRST, SECOND));
    onTicketChanged.mockReset();
    useFeatureFlagsStore.getState().setFlags([]);
    root = createRoot(document.createElement('div'));
    await open(email);
  });

  afterEach(() => {
    act(() => root.unmount());
    useFeatureFlagsStore.getState().reset();
    vi.useRealTimers();
  });

  it('comes back when it arrived while the page was being read', async () => {
    const answer = holdPage();
    await deliver(REOPENED);
    await pass(TICKET_REREAD_MS);
    expect(feed.history).toHaveBeenCalledTimes(2);

    await deliver(SECOND_LIVE);
    expect(texts()).toEqual(['first', 'second']);
    await answer(pageOf(FIRST));
    expect(texts()).toEqual(['first']);

    await pass(60_000);
    expect(texts()).toEqual(['first', 'second']);
    expect(feed.history).toHaveBeenCalledTimes(3);
  });

  it('comes back when the page read right after it lacks it', async () => {
    const answer = holdPage();
    await deliver(REOPENED);
    await pass(TICKET_REREAD_MS / 2);
    await deliver(SECOND_LIVE);
    await pass(TICKET_REREAD_MS / 2);
    await answer(pageOf(FIRST));

    await pass(60_000);
    expect(texts()).toEqual(['first', 'second']);
    expect(feed.history).toHaveBeenCalledTimes(3);
  });

  it('asks for no page when none is read around it', async () => {
    await deliver(SECOND_LIVE);
    await pass(60_000);
    expect(texts()).toEqual(['first', 'second']);
    expect(feed.history).toHaveBeenCalledTimes(1);
    expect(onTicketChanged).not.toHaveBeenCalled();

    await deliver({ ...REOPENED, streamSeq: 4 });
    await pass(60_000);
    expect(feed.history).toHaveBeenCalledTimes(2);
  });
});
