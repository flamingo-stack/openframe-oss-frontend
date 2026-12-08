import { isMessageTooLongRefusal, MESSAGE_TOO_LONG_TEXT } from '@/lib/chat-message-limit';

export { MESSAGE_TOO_LONG_TEXT };
export const MESSAGE_REFUSED_TEXT = "Mingo couldn't accept this message";

/**
 * Another Bean Validation refusal as graphql-java words it: a property path, then the constraint's message
 * (`sendMessage.input.currentPage.title: size must be …`). A raw path the user cannot act on.
 */
const VALIDATION_REFUSAL = /^[a-z_$][\w$]*(?:\.[a-z_$][\w$]*)+\s*:/i;

/**
 * What a failed Mingo send leaves in the thread (`useChatEngine`'s `sendFailureText`): plain words for a refusal of
 * the message itself, never the server's raw path. A refusal is not retried: the same message fails the same way, so
 * there is no "try again". Every other failure (a refusal the backend words for the user, a dropped connection) keeps
 * its own text, as the engine's default does. The limit itself is `CHAT_MESSAGE_MAX_LENGTH` (`@/lib/chat-message-limit`).
 */
export function mingoSendFailureText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (isMessageTooLongRefusal(text)) return MESSAGE_TOO_LONG_TEXT;
  if (VALIDATION_REFUSAL.test(text.trim())) return MESSAGE_REFUSED_TEXT;
  return text;
}
