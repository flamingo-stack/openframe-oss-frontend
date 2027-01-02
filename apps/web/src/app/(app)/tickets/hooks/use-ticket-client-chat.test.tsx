/* oxlint-disable no-unsafe-optional-chaining -- `(value?.field as Type).other` throws when `value` is missing, and in
 * a test that is the failure it should be. */
/**
 * What a ticket's client chat hands the lib's chat engine: the client side of the dialog's two sides, the direct-mode
 * barrier, the technician's own direct echo, the commands it sends, the events it refreshes the ticket on, and the
 * history pages it reads (with the end user's files behind their flag), and with email-to-ticket where a send goes,
 * which refusals it takes back and the reread an arriving email asks for. What it hands the page leaves out the
 * thread's ask and suggestion answers while a send would go by email. The engine does the rest; this pins only that the
 * ticket names them.
 */

import { MingoUserError } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { UnifiedChatState, UseChatEngineConfig } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROVAL_NEEDED_TEXT } from '@/app/components/approvals/approval-approvers';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { apiClient } from '@/lib/api-client';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { EmailReplyRefusedError } from '../email/send-ticket-reply';
import { ticketChatStore } from '../stores/ticket-chat-store';
import { useTicketClientChat } from './use-ticket-client-chat';

const { captured, engineActions, reloadHistory, service, publishEmail, chatSendFailure, toast, showToast, adminRole } =
  vi.hoisted(() => ({
    captured: {
      config: null as UseChatEngineConfig | null,
      active: undefined as boolean | undefined,
      chat: null as UnifiedChatState | null,
    },
    engineActions: { approve: vi.fn(), selectAsk: vi.fn(), pickSuggestion: vi.fn() },
    reloadHistory: vi.fn(),
    service: { sendMessage: vi.fn(), resolveApprovalRequest: vi.fn() },
    publishEmail: vi.fn(),
    chatSendFailure: vi.fn(),
    toast: vi.fn(),
    showToast: vi.fn(),
    adminRole: { gate: 'allowed' as PermissionGate },
  }));

vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', async importOriginal => ({
  ...(await importOriginal<object>()),
  useChatEngine: (engineConfig: UseChatEngineConfig, options?: { active?: boolean }) => {
    captured.config = engineConfig;
    captured.active = options?.active;
    return { messages: [], streamingPhase: 'idle', actions: engineActions, reloadHistory };
  },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  showToast,
}));
vi.mock('@/app/(app)/mingo/models/use-mingo-model-pricing', () => ({ useMingoModelPricing: vi.fn() }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => adminRole.gate }));
vi.mock('@/lib/nats/nats-app-config', () => ({
  useNatsAppConfig: () => ({ getWsUrl: () => 'wss://nats.test', onBeforeReconnect: undefined }),
}));
vi.mock('../services', () => ({ ticketService: service }));
vi.mock('../email/use-email-reply-publisher', () => ({
  useEmailReplyPublisher: () => ({ publishEmail, chatSendFailure }),
}));

let container: HTMLDivElement;
let root: Root;
const onTicketChanged = vi.fn();

const UNKNOWN_OUTCOME = {
  title: 'The message may have been sent',
  description: 'No answer came back. Check the chat before sending it again.',
  variant: 'destructive',
};

const EMAIL_ROUTE = { mailboxId: 'mailbox-2' };
const SENDING_ENVELOPE = {
  direction: 'OUTBOUND' as const,
  from: { address: 'support@acme.test' },
  to: [{ address: 'jane@customer.test' }],
  cc: [],
};

interface ProbeProps {
  dialogId: string | null;
  isDirectMode: boolean;
  email: boolean;
  /** The composer is on Reply by Email. */
  byEmail?: boolean;
}

function Probe({ dialogId, isDirectMode, email, byEmail = false }: ProbeProps) {
  const chat = useTicketClientChat({
    dialogId,
    isDirectMode,
    assistantName: 'Fae',
    baselineModel: { provider: 'Claude', modelName: 'claude-sonnet', displayName: 'Sonnet' },
    modelsByProvider: undefined,
    onTicketChanged,
    email: {
      enabled: email,
      ticketId: 'ticket-1',
      replyRoute: byEmail ? EMAIL_ROUTE : null,
      sendingEnvelope: byEmail ? SENDING_ENVELOPE : null,
    },
  });
  useEffect(() => {
    captured.chat = chat;
  });
  return null;
}

function config(): UseChatEngineConfig {
  if (!captured.config) throw new Error('the engine was not configured');
  return captured.config;
}

function liveTail() {
  const { transport } = config();
  if (transport.kind === 'stream') throw new Error('expected a live-tail transport');
  return transport;
}

function render(dialogId: string | null, isDirectMode = true, email = false, byEmail = false) {
  act(() => root.render(<Probe dialogId={dialogId} isDirectMode={isDirectMode} email={email} byEmail={byEmail} />));
}

describe('useTicketClientChat: the engine config', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminRole.gate = 'allowed';
    captured.config = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("shows the client side of the ticket's dialog, from the store of its two sides", () => {
    render('dialog-1');
    expect(config().store).toBe(ticketChatStore);
    expect(config().side).toBe('client');
    expect(config().dialogId).toBe('dialog-1');
    expect(config().chatTypeFilter).toBe('CLIENT_CHAT');
    expect(captured.active).toBe(true);
  });

  it('is idle while the ticket has no dialog', () => {
    render(null);
    expect(captured.active).toBe(false);
  });

  it("passes the direct mode on, and takes the technician's own ADMIN echo as theirs", () => {
    render('dialog-1', true);
    expect(config().directMode).toBe(true);
    expect(config().directMessages?.ownDirectOwnerType).toBe('ADMIN');
    expect(config().sendSupersedesPending).toBe(true);
    expect(config().modelProvider).toBe('Claude');
    expect(config().modelLabel).toBe('Sonnet');
  });

  it("sends into the dialog's client chat, and answers an approval then refreshes the ticket", async () => {
    render('dialog-1');
    const transport = liveTail();
    service.sendMessage.mockResolvedValueOnce(undefined);
    await expect(transport.publish('  hello  ', { dialogId: 'dialog-1' })).resolves.toBe(true);
    expect(service.sendMessage).toHaveBeenCalledWith('dialog-1', 'hello', 'CLIENT_CHAT');
    await expect(transport.publish('hello', { dialogId: null })).resolves.toBe(false);

    service.resolveApprovalRequest.mockResolvedValue(undefined);
    await transport.approve?.('request-1');
    await transport.reject?.('request-2');
    expect(service.resolveApprovalRequest).toHaveBeenNthCalledWith(1, 'request-1', true);
    expect(service.resolveApprovalRequest).toHaveBeenNthCalledWith(2, 'request-2', false);
    expect(onTicketChanged).toHaveBeenCalledTimes(2);
  });

  it('says why an answer to an approval did not go through, and who has to approve what the role does not allow', () => {
    const refused = Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' });
    render('dialog-1');
    config().onActionError?.('approve', refused);
    config().onActionError?.('reject', refused);
    expect(toast).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ title: 'Approval Failed', variant: 'destructive' }),
    );
    expect(toast).toHaveBeenNthCalledWith(2, expect.objectContaining({ title: 'Rejection Failed' }));

    adminRole.gate = 'denied';
    render('dialog-1');
    config().onActionError?.('approve', refused);
    expect(showToast).toHaveBeenCalledExactlyOnceWith({
      title: 'Could not approve',
      description: APPROVAL_NEEDED_TEXT,
      variant: 'warning',
      duration: 5000,
    });
  });

  it('draws a send by email as that email until the stored reply is read, and a chat send as a message', () => {
    render('dialog-1', true, true, true);
    expect(config().emailOfSend?.()).toEqual(SENDING_ENVELOPE);
    render('dialog-1', true, true, false);
    expect(config().emailOfSend?.()).toBeUndefined();
  });

  it('refreshes the ticket on its own event, and leaves the thread to the engine, which draws its card', () => {
    render('dialog-1', true);
    config().observers?.onTicketEvent?.({ kind: 'REOPENED' });
    expect(onTicketChanged).toHaveBeenCalledTimes(1);
    expect(reloadHistory).not.toHaveBeenCalled();
  });

  it('reads the thread and the ticket again when an email arrives live, on an email-to-ticket chat only', async () => {
    vi.useFakeTimers();
    try {
      const chunk = { type: 'DIRECT_MESSAGE', channel: 'EMAIL', ownerType: 'EMAIL', messageId: 'message-1' };
      render('dialog-1', true, false);
      config().transformChunk?.(chunk);
      await vi.runAllTimersAsync();
      expect(reloadHistory).not.toHaveBeenCalled();
      expect(onTicketChanged).not.toHaveBeenCalled();

      render('dialog-1', true, true);
      expect(config().transformChunk?.(chunk)).toBe(chunk);
      await vi.runAllTimersAsync();
      expect(reloadHistory).toHaveBeenCalledTimes(1);
      expect(onTicketChanged).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends by email while the composer is on Reply by Email, and takes back a refused reply', async () => {
    render('dialog-1', true, true, true);
    const transport = liveTail();
    publishEmail.mockResolvedValueOnce(true);
    await expect(transport.publish('  hello  ', { dialogId: 'dialog-1' })).resolves.toBe(true);
    expect(publishEmail).toHaveBeenCalledWith('ticket-1', EMAIL_ROUTE, 'hello');
    expect(service.sendMessage).not.toHaveBeenCalled();
    // The bubble the engine drew is a chat one: the thread is read again, so it becomes the stored email.
    expect(reloadHistory).toHaveBeenCalledTimes(1);
    expect(config().sendRefused?.(new EmailReplyRefusedError([{ message: 'Too large.' }]))).toBe(true);
    expect(config().sendRefused?.(new Error('No answer.'))).toBe(false);
  });

  it('leaves the thread alone when a reply by email was refused: nothing was stored', async () => {
    render('dialog-1', true, true, true);
    const refusal = new EmailReplyRefusedError([{ message: 'Too large.' }]);
    publishEmail.mockRejectedValueOnce(refusal);
    await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(refusal);
    expect(reloadHistory).not.toHaveBeenCalled();
  });

  it('leaves a pending approval pending under a reply by email, as the backend does', () => {
    render('dialog-1', true, true, false);
    expect(config().sendSupersedesPending).toBe(true);
    render('dialog-1', true, true, true);
    expect(config().sendSupersedesPending).toBe(false);
  });

  it('hands a failed chat message to the email side behind the flag, which may throw it as a refusal', async () => {
    const failed = new MingoUserError([{ code: 'EMAIL_REPLY_CHAT_NOT_AVAILABLE', message: 'Chat is not available.' }]);
    const refusal = new EmailReplyRefusedError(failed.errors);
    service.sendMessage.mockRejectedValueOnce(failed).mockRejectedValueOnce(failed);
    chatSendFailure.mockReturnValueOnce(refusal);
    render('dialog-1', true, true, false);
    const transport = liveTail();

    await expect(transport.publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(refusal);
    expect(chatSendFailure).toHaveBeenCalledWith('ticket-1', failed);
    expect(config().sendRefused?.(refusal)).toBe(true);

    chatSendFailure.mockClear();
    render('dialog-1', true, false, false);
    await expect(transport.publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(failed);
    expect(chatSendFailure).not.toHaveBeenCalled();
  });

  describe('a chat message over the limit', () => {
    const tooLong = new Error('sendMessage.input.content: Message content must not exceed 10000 characters');

    it('is taken back, and the toast says the limit in plain words, never the raw path', async () => {
      render('dialog-1');
      service.sendMessage.mockRejectedValueOnce(tooLong);
      await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(tooLong);
      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith({
        title: 'Message not sent',
        description: 'Messages can be up to 10,000 characters. Shorten it and send it again.',
        variant: 'destructive',
      });
      expect(JSON.stringify(toast.mock.calls)).not.toMatch(/sendMessage\.input/i);
      expect(config().sendRefused?.(tooLong)).toBe(true);
    });

    it('is said once on an email-to-ticket chat too, where the email side hands it back as it came', async () => {
      render('dialog-1', true, true, false);
      service.sendMessage.mockRejectedValueOnce(tooLong);
      chatSendFailure.mockReturnValueOnce(tooLong);
      await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(tooLong);
      expect(toast).toHaveBeenCalledTimes(1);
      expect(config().sendRefused?.(tooLong)).toBe(true);
    });

    it('is not a send that got no answer: its bubble stays and no refusal is said', async () => {
      render('dialog-1');
      const timeout = new Error('Request timed out after 30000ms');
      service.sendMessage.mockRejectedValueOnce(timeout);
      await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(timeout);
      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(UNKNOWN_OUTCOME);
      expect(config().sendRefused?.(timeout)).toBe(false);
    });
  });

  describe('a send that got no answer', () => {
    // What Firefox throws for a dropped connection (QA 17tkuw6eaad); Chrome says `Failed to fetch`.
    const dropped = new TypeError('NetworkError when attempting to fetch resource.');

    it('leaves no turn in the thread, by chat or by email: the toast says what happened', async () => {
      render('dialog-1');
      const serverError = new Error('Internal Server Error');
      service.sendMessage.mockRejectedValueOnce(dropped).mockRejectedValueOnce(serverError);
      await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(dropped);
      await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(serverError);
      expect(config().sendFailureText?.(dropped)).toBeNull();
      expect(config().sendFailureText?.(serverError)).toBeNull();

      render('dialog-1', true, true, true);
      const emailDropped = new TypeError('Failed to fetch');
      publishEmail.mockRejectedValueOnce(emailDropped);
      await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(emailDropped);
      expect(config().sendFailureText?.(emailDropped)).toBeNull();
    });

    it("keeps the engine's own sentence for a send that never went out: no toast says it", () => {
      render('dialog-1');
      // The engine throws this before `publish` when the dialog never became readable or subscribed.
      const notConnected = new Error('The chat could not connect. Please try again.');
      expect(config().sendFailureText?.(notConnected)).toBe('The chat could not connect. Please try again.');
      expect(toast).not.toHaveBeenCalled();
    });

    it('keeps its bubble, and the toast says it may have been sent, never the raw browser error', async () => {
      render('dialog-1');
      service.sendMessage.mockRejectedValueOnce(dropped);
      await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(dropped);
      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(UNKNOWN_OUTCOME);
      expect(JSON.stringify(toast.mock.calls)).not.toMatch(/NetworkError/i);
      expect(config().sendRefused?.(dropped)).toBe(false);
    });

    it('is said once on an email-to-ticket chat, where the email side hands it back as it came', async () => {
      render('dialog-1', true, true, false);
      service.sendMessage.mockRejectedValueOnce(dropped);
      chatSendFailure.mockReturnValueOnce(dropped);
      await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(dropped);
      expect(chatSendFailure).toHaveBeenCalledWith('ticket-1', dropped);
      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(UNKNOWN_OUTCOME);
    });

    it('is not said for a chat message the email side turned into a refusal: that side says it', async () => {
      const failed = new MingoUserError([
        { code: 'EMAIL_REPLY_CHAT_NOT_AVAILABLE', message: 'Chat is not available.' },
      ]);
      const refusal = new EmailReplyRefusedError(failed.errors);
      render('dialog-1', true, true, false);
      service.sendMessage.mockRejectedValueOnce(failed);
      chatSendFailure.mockReturnValueOnce(refusal);
      await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(refusal);
      expect(toast).not.toHaveBeenCalled();
    });

    it('by email is said by the email side alone: no second toast', async () => {
      render('dialog-1', true, true, true);
      publishEmail.mockRejectedValueOnce(dropped);
      await expect(liveTail().publish('hello', { dialogId: 'dialog-1' })).rejects.toBe(dropped);
      expect(toast).not.toHaveBeenCalled();
      expect(service.sendMessage).not.toHaveBeenCalled();
    });
  });

  it('reads the channel when the message goes, not when the chat was built', async () => {
    render('dialog-1', true, true, false);
    const transport = liveTail();
    render('dialog-1', true, true, true);
    publishEmail.mockResolvedValueOnce(true);
    await transport.publish('hello', { dialogId: 'dialog-1' });
    expect(publishEmail).toHaveBeenCalledTimes(1);
    expect(service.sendMessage).not.toHaveBeenCalled();
  });

  describe('what it hands the page', () => {
    it("leaves out the thread's ask and suggestion answers while a send would go by email", () => {
      render('dialog-1', true, true, false);
      expect(captured.chat?.actions).toBe(engineActions);

      render('dialog-1', true, true, true);
      expect(captured.chat?.actions.selectAsk).toBeUndefined();
      expect(captured.chat?.actions.pickSuggestion).toBeUndefined();
      expect(captured.chat?.actions.approve).toBe(engineActions.approve);
    });
  });

  describe('the history pages', () => {
    const ATTACHMENTS = /attachments \{/;
    const EMAIL = /\.\.\. on EmailData/;

    beforeEach(() => {
      useFeatureFlagsStore.getState().reset();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      useFeatureFlagsStore.getState().reset();
    });

    function postedQueries() {
      return vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue({ ok: true, status: 200, data: { data: { messages: null } } });
    }
    const lastQuery = (post: ReturnType<typeof postedQueries>) =>
      (post.mock.calls.at(-1)?.[1] as { query: string }).query;
    function readPage() {
      const read = config().history?.fetchDialogMessages;
      if (!read) throw new Error('the history has no page read');
      return read({ dialogId: 'dialog-1' });
    }
    const flags = (enabled: boolean) =>
      useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-chat-attachments', enabled }]);

    it("asks for the end user's files only while their flag is on", async () => {
      const post = postedQueries();
      render('dialog-1');

      flags(false);
      await readPage();
      expect(lastQuery(post)).not.toMatch(ATTACHMENTS);

      flags(true);
      await readPage();
      expect(lastQuery(post)).toMatch(ATTACHMENTS);
      expect(lastQuery(post)).not.toMatch(EMAIL);
    });

    it('asks which playbook a tap started only while playbooks are on', async () => {
      const post = postedQueries();
      render('dialog-1');

      useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-playbooks', enabled: false }]);
      await readPage();
      expect(lastQuery(post)).not.toContain('playbookCommand');

      useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-playbooks', enabled: true }]);
      await readPage();
      expect(lastQuery(post)).toContain('playbookCommand');
    });

    it('asks for the files beside the emails on an email-to-ticket chat', async () => {
      const post = postedQueries();
      render('dialog-1', true, true);

      flags(true);
      await readPage();
      expect(lastQuery(post)).toMatch(ATTACHMENTS);
      expect(lastQuery(post)).toMatch(EMAIL);
    });

    it('reads the page again until it holds the email that arrived live', async () => {
      const messages = (...ids: string[]) => ({
        ok: true,
        status: 200,
        data: {
          data: {
            messages: {
              edges: ids.map(id => ({ node: { id, createdAt: '2026-12-10T00:00:00Z', messageData: [] } })),
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        },
      });
      flags(false);
      vi.useFakeTimers();
      try {
        render('dialog-1', true, true);
        config().transformChunk?.({
          type: 'DIRECT_MESSAGE',
          channel: 'EMAIL',
          ownerType: 'EMAIL',
          messageId: 'message-1',
        });
        const post = vi
          .spyOn(apiClient, 'post')
          .mockResolvedValueOnce(messages('message-0'))
          .mockResolvedValueOnce(messages('message-1', 'message-0'));
        const page = readPage();
        await vi.runAllTimersAsync();
        expect((await page).messages?.map(message => message.id)).toContain('message-1');
        expect(post).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('holds a page until the flags answer, so the first page asks for the files too', async () => {
      const post = postedQueries();
      render('dialog-1');

      const page = readPage();
      await Promise.resolve();
      expect(post).not.toHaveBeenCalled();

      flags(true);
      await page;
      expect(lastQuery(post)).toMatch(ATTACHMENTS);
    });

    it('reads the page without the files when the flags never answer', async () => {
      vi.useFakeTimers();
      try {
        const post = postedQueries();
        render('dialog-1');

        const page = readPage();
        await vi.advanceTimersByTimeAsync(4_999);
        expect(post).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        await page;
        expect(lastQuery(post)).not.toMatch(ATTACHMENTS);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
