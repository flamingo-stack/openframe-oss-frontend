import { isMessageTooLongRefusal, MESSAGE_TOO_LONG_TEXT } from '@/lib/chat-message-limit';

export const MESSAGE_REFUSED_TEXT = "Mingo couldn't accept this message";
export const MINGO_UNAVAILABLE_TEXT = 'Mingo is restarting. Wait a few seconds, then send your message again.';

/**
 * Another Bean Validation refusal as graphql-java words it: a property path, then the constraint's message
 * (`sendMessage.input.currentPage.title: size must be …`). A raw path the user cannot act on.
 */
const VALIDATION_REFUSAL = /^[a-z_$][\w$]*(?:\.[a-z_$][\w$]*)+\s*:/i;

/** The gateway had nobody to give the message to: what a service answers for the few seconds it is being replaced. A 504
 *  is not here: that one may still be at work on it. */
const NOBODY_ANSWERED: ReadonlySet<unknown> = new Set([502, 503]);

/** The HTTP status a failed request carries (`extractGraphQlData`). */
const statusOf = (error: unknown): unknown => (error instanceof Error && 'status' in error ? error.status : undefined);

/**
 * What a failed Mingo send leaves in the thread (`useChatEngine`'s `sendFailureText`): plain words for a refusal of
 * the message itself, never the server's raw path. A refusal is not retried: the same message fails the same way, so
 * there is no "try again"; one nobody took in is, because it goes through a moment later. Every other failure (a refusal the backend words for the user, a dropped connection) keeps
 * its own text, as the engine's default does. The limit itself is `CHAT_MESSAGE_MAX_LENGTH` (`@/lib/chat-message-limit`).
 */
export function mingoSendFailureText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (isMessageTooLongRefusal(text)) return MESSAGE_TOO_LONG_TEXT;
  if (VALIDATION_REFUSAL.test(text.trim())) return MESSAGE_REFUSED_TEXT;
  if (NOBODY_ANSWERED.has(statusOf(error))) return MINGO_UNAVAILABLE_TEXT;
  return text;
}
