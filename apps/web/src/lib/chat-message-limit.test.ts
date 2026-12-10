import { describe, expect, it } from 'vitest';
import {
  isMessageTooLongRefusal,
  isSendMessageRefusal,
  MESSAGE_TOO_LONG_TEXT,
  sendMessageRefusalToast,
} from './chat-message-limit';

const TOO_LONG = 'sendMessage.input.content: Message content must not exceed 10000 characters';

describe('isMessageTooLongRefusal', () => {
  it('reads the over-limit refusal as the ai-agent sends it', () => {
    expect(isMessageTooLongRefusal(new Error(TOO_LONG))).toBe(true);
  });

  it('reads the older wording and any casing', () => {
    expect(
      isMessageTooLongRefusal(
        new Error('SENDMESSAGE.INPUT.CONTENT: MESSAGE CONTENT MUST BE BETWEEN 1 AND 10000 CHARACTERS'),
      ),
    ).toBe(true);
  });

  it('reads the limit written with a thousands separator', () => {
    expect(isMessageTooLongRefusal(new Error('sendMessage.input.content: must not exceed 10,000 characters'))).toBe(
      true,
    );
  });

  it('is not another field the ai-agent refused', () => {
    expect(
      isMessageTooLongRefusal(new Error('sendMessage.input.currentPage.title: size must be between 0 and 200')),
    ).toBe(false);
  });

  it('is not a content refusal naming another number', () => {
    expect(isMessageTooLongRefusal(new Error('sendMessage.input.content: must not exceed 20000 characters'))).toBe(
      false,
    );
  });
});

describe('the texts', () => {
  it('name the limit with its thousands separator', () => {
    expect(MESSAGE_TOO_LONG_TEXT).toBe('Message is over 10,000 characters');
    expect(sendMessageRefusalToast(new Error(TOO_LONG)).description).toBe(
      'Messages can be up to 10,000 characters. Shorten it and send it again.',
    );
  });
});

describe('isSendMessageRefusal', () => {
  it('is a refusal of the message over the limit', () => {
    expect(isSendMessageRefusal(new Error(TOO_LONG))).toBe(true);
  });

  it("is a refusal of another field of sendMessage's input", () => {
    expect(isSendMessageRefusal(new Error('sendMessage.input.currentPage.title: size must be between 0 and 200'))).toBe(
      true,
    );
  });

  it("is not another mutation's validation path: nothing says that message was refused", () => {
    expect(isSendMessageRefusal(new Error('resolveApprovalRequest.input.requestId: must not be blank'))).toBe(false);
  });

  it('is not a sentence with a colon', () => {
    expect(isSendMessageRefusal(new Error('Request failed: timeout'))).toBe(false);
  });

  it('is not a request with no answer, which may have been stored', () => {
    expect(isSendMessageRefusal(new Error('Request timed out after 30000ms'))).toBe(false);
  });

  it('is not the path quoted inside another text', () => {
    expect(isSendMessageRefusal(new Error(`Upstream said ${TOO_LONG}`))).toBe(false);
  });

  it('reads a non-Error failure too', () => {
    expect(isSendMessageRefusal(TOO_LONG)).toBe(true);
  });
});
