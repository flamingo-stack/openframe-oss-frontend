/**
 * The most characters a chat message may have: the ai-agent's `@Size(max = 10000)` on `SendMessageInput.content`
 * (openframe-saas-tenant). Mingo, the ticket chat and the remote desktop chat all send through `sendMessage`; their
 * composers count down to it and refuse to send over it (`ChatInput`'s `maxLength`). Both count UTF-16 code units, the
 * backend's `String.length` and the editor's `length`.
 */
export const CHAT_MESSAGE_MAX_LENGTH = 10_000;

/** The limit as the texts write it: `10,000`. */
const MAX_LENGTH_TEXT = CHAT_MESSAGE_MAX_LENGTH.toLocaleString('en-US');

export const MESSAGE_TOO_LONG_TEXT = `Message is over ${MAX_LENGTH_TEXT} characters`;

/**
 * The ai-agent's refusal of a message over the limit, in any casing: `sendMessage.input.content: … 10000 …`, the limit
 * with or without its thousands separator.
 */
const CONTENT_LENGTH_REFUSAL = new RegExp(
  String.raw`\bsendMessage\.input\.content\b.*\b${MAX_LENGTH_TEXT.replaceAll(',', ',?')}\b`,
  'i',
);

/**
 * A Bean Validation refusal of `sendMessage`'s own input, as graphql-java words it: the property path first
 * (`sendMessage.input.content: …`). The input is checked before the mutation runs, so nothing was stored. Anchored on
 * the mutation's path: any other `a.b: …` text is not taken for one.
 */
const SEND_INPUT_REFUSAL = /^sendMessage\.input(?:\.[a-z_$][\w$]*)+\s*:/i;

const textOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).trim();

/** The ai-agent refused the message for being over {@link CHAT_MESSAGE_MAX_LENGTH}. */
export function isMessageTooLongRefusal(error: unknown): boolean {
  return CONTENT_LENGTH_REFUSAL.test(textOf(error));
}

/**
 * The ai-agent refused the message's input before storing it (over the limit, or another field it checks). A send
 * that failed any other way (no answer, a dropped connection) may have been stored.
 */
export function isSendMessageRefusal(error: unknown): boolean {
  return SEND_INPUT_REFUSAL.test(textOf(error));
}

export interface ChatSendToast {
  title: string;
  description: string;
  variant: 'destructive';
}

/**
 * What a chat says about a message the ai-agent refused ({@link isSendMessageRefusal}): its draft is back in the
 * composer, so the words say what to change. Never the raw property path. No "try again": the same message is refused
 * the same way.
 */
export function sendMessageRefusalToast(error: unknown): ChatSendToast {
  return isMessageTooLongRefusal(error)
    ? {
        title: 'Message not sent',
        description: `Messages can be up to ${MAX_LENGTH_TEXT} characters. Shorten it and send it again.`,
        variant: 'destructive',
      }
    : { title: 'Message not sent', description: "The chat couldn't accept this message.", variant: 'destructive' };
}

/**
 * A send that got no answer (a timeout, a dropped connection): the server may have stored it, so the user looks before
 * sending it again.
 */
export const SEND_UNKNOWN_OUTCOME_TOAST: ChatSendToast = {
  title: 'The message may have been sent',
  description: 'No answer came back. Check the chat before sending it again.',
  variant: 'destructive',
};
