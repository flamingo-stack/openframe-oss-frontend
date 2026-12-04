/**
 * A chat message on an email ticket that chat cannot reach is refused before it is stored: the page says so as it says
 * a refused reply by email, reads the ticket's email side again (the composer then stops offering chat) and throws it
 * as a refusal, which takes the bubble back and the draft back into the box. Any other failure goes on as it came.
 */

import { MingoUserError } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ticketsQueryKeys } from '../utils/query-keys';
import { refusalToast } from './reply-errors';
import { isEmailReplyRefusal } from './send-ticket-reply';
import { useEmailReplyPublisher } from './use-email-reply-publisher';

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));

let publisher: ReturnType<typeof useEmailReplyPublisher> | undefined;
let client: QueryClient;
let container: HTMLDivElement;
let root: Root;

function Probe() {
  const next = useEmailReplyPublisher();
  useEffect(() => {
    publisher = next;
  });
  return null;
}

function chatSendFailure(error: unknown): unknown {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
  if (!publisher) throw new Error('the publisher did not render');
  return publisher.chatSendFailure('ticket-1', error);
}

beforeEach(() => {
  toast.mockReset();
  publisher = undefined;
  client = new QueryClient();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('a chat message that failed on the ticket', () => {
  it('says a refusal for want of chat, reads the email side again and throws it as a refusal', () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const failed = new MingoUserError([{ code: 'EMAIL_REPLY_CHAT_NOT_AVAILABLE', message: 'Chat is not available.' }]);

    const thrown = chatSendFailure(failed);

    expect(isEmailReplyRefusal(thrown)).toBe(true);
    expect(toast).toHaveBeenCalledWith(refusalToast(failed.code, failed.message));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ticketsQueryKeys.email('ticket-1') });
  });

  it('says nothing of any other failure and passes it on as it came', () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const other = new MingoUserError([{ code: 'DIALOG_CLOSED', message: 'The dialog is closed.' }]);

    expect(chatSendFailure(other)).toBe(other);
    expect(toast).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });
});
