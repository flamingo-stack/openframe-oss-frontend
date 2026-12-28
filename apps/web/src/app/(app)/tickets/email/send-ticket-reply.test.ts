/**
 * Reply by Email (`sendTicketReply`, T7): what goes out, how the stored reply's state is read, and that a refusal
 * (nothing stored) is told apart from any other failure; a chat message chat cannot deliver refused the same way; the
 * composer's draft back only after a refusal; and what the page says for each (`reply-errors`).
 */

import { MingoUserError } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { deliveryToast, refusalMakesSideStale, refusalToast } from './reply-errors';
import {
  asChatReplyRefusal,
  EmailReplyRefusedError,
  isEmailReplyRefusal,
  sendRestoringRefusedDraft,
  sendTicketEmailReply,
} from './send-ticket-reply';

const answer = (sendTicketReply: unknown) =>
  vi.spyOn(apiClient, 'post').mockResolvedValue({ ok: true, status: 200, data: { data: { sendTicketReply } } });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('sendTicketEmailReply', () => {
  it('sends the ticket, EMAIL, the text and only the route the email side named', async () => {
    const post = answer({ message: { id: 'm1', parts: [{}, { deliveryState: 'DELIVERED' }] }, userErrors: [] });
    await expect(sendTicketEmailReply('ticket-1', 'Hello', { mailboxId: 'mailbox-2' })).resolves.toEqual({
      state: 'DELIVERED',
      failureReason: null,
    });
    const body = post.mock.calls[0]?.[1] as { query: string; variables: { input: unknown } };
    expect(body.query).toMatch(/sendTicketReply\(input: \$input\)/);
    expect(body.variables.input).toEqual({
      ticketId: 'ticket-1',
      channel: 'EMAIL',
      content: 'Hello',
      mailboxId: 'mailbox-2',
    });
  });

  it('reads a failed send as a state with its reason, not as an error', async () => {
    answer({
      message: {
        id: 'm1',
        parts: [{ deliveryState: 'FAILED', deliveryFailureReason: 'Microsoft 365 refused the email (550).' }],
      },
      userErrors: [],
    });
    await expect(sendTicketEmailReply('ticket-1', 'Hello', {})).resolves.toEqual({
      state: 'FAILED',
      failureReason: 'Microsoft 365 refused the email (550).',
    });
  });

  it('throws a refusal with its code when the server stored nothing', async () => {
    answer({ message: null, userErrors: [{ code: 'EMAIL_REPLY_TOO_LARGE', message: 'too large', field: null }] });
    const error = await sendTicketEmailReply('ticket-1', 'Hello', {}).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EmailReplyRefusedError);
    expect(isEmailReplyRefusal(error)).toBe(true);
    expect((error as EmailReplyRefusedError).code).toBe('EMAIL_REPLY_TOO_LARGE');
    expect(isEmailReplyRefusal(new Error('network'))).toBe(false);
  });
});

describe('a chat message chat cannot deliver', () => {
  it('is refused as a reply by email is, keeping what the server said', () => {
    const failed = new MingoUserError([{ code: 'EMAIL_REPLY_CHAT_NOT_AVAILABLE', message: 'Chat is not available.' }]);
    const refusal = asChatReplyRefusal(failed);
    expect(isEmailReplyRefusal(refusal)).toBe(true);
    expect(refusal).toMatchObject({ code: 'EMAIL_REPLY_CHAT_NOT_AVAILABLE', message: 'Chat is not available.' });
  });

  it('leaves any other failure as it came', () => {
    const other = new MingoUserError([{ code: 'DIALOG_CLOSED', message: 'The dialog is closed.' }]);
    expect(asChatReplyRefusal(other)).toBe(other);
    const network = new Error('504');
    expect(asChatReplyRefusal(network)).toBe(network);
  });
});

describe('the composer draft', () => {
  const failing =
    (error: unknown) =>
    (_text: string, { onSendFailed }: { onSendFailed: (error: unknown) => void }) => {
      onSendFailed(error);
      return Promise.resolve(false);
    };

  it('comes back for a refused reply, which stored nothing', async () => {
    const refused = failing(new EmailReplyRefusedError([{ message: 'Too large.' }]));
    await expect(sendRestoringRefusedDraft(refused, 'Hello')).resolves.toBe(false);
  });

  it('comes back for a chat message the ai-agent refused over the limit, which stored nothing', async () => {
    const tooLong = failing(new Error('sendMessage.input.content: Message content must not exceed 10000 characters'));
    await expect(sendRestoringRefusedDraft(tooLong, 'Hello')).resolves.toBe(false);
  });

  it('stays out after a send with no answer, which may have gone out', async () => {
    await expect(sendRestoringRefusedDraft(failing(new Error('504')), 'Hello')).resolves.toBe(true);
  });

  it('stays out after a timeout, which may have gone out', async () => {
    const timeout = failing(new Error('Request timed out after 30000ms'));
    await expect(sendRestoringRefusedDraft(timeout, 'Hello')).resolves.toBe(true);
  });

  it('stays out after a send that went', async () => {
    await expect(sendRestoringRefusedDraft(() => Promise.resolve(true), 'Hello')).resolves.toBe(true);
  });
});

describe('what the page says', () => {
  it('says nothing for a delivered reply, the reason for a failed one, and to look later for one still sending', () => {
    expect(deliveryToast({ state: 'DELIVERED', failureReason: null })).toBeNull();
    expect(deliveryToast({ state: 'FAILED', failureReason: 'Not delivered (5.1.1).' })).toMatchObject({
      description: 'Not delivered (5.1.1).',
      variant: 'destructive',
    });
    expect(deliveryToast({ state: 'SENDING', failureReason: null })?.description).toMatch(/Reload/);
  });

  it('gives a refusal a sentence by its code, else the server message', () => {
    expect(refusalToast('EMAIL_REPLY_TOO_LARGE', 'x').description).toMatch(/3 MB for Microsoft 365/);
    expect(refusalToast('SOMETHING_NEW', 'The server said so.').description).toBe('The server said so.');
  });

  it('reads the email side again after a refusal that says it moved', () => {
    expect(refusalMakesSideStale('EMAIL_REPLY_NOT_AVAILABLE')).toBe(true);
    expect(refusalMakesSideStale('EMAIL_REPLY_TOO_LARGE')).toBe(false);
    expect(refusalMakesSideStale('TICKET_NOT_FOUND')).toBe(false);
    expect(refusalMakesSideStale('SOMETHING_NEW')).toBe(false);
    expect(refusalMakesSideStale(undefined)).toBe(false);
  });
});
