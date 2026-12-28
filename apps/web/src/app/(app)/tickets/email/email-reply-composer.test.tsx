/**
 * The email-to-ticket composer holds the chat's 10,000-character limit on both channels: the count past 9,000, the
 * limit in words and no send over it, a message of exactly the limit sent. Its line names who else a reply by email
 * goes to.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_MESSAGE_MAX_LENGTH } from '@/lib/chat-message-limit';
import { EmailReplyComposer } from './email-reply-composer';
import type { ReplyChannel, ReplyChannels } from './reply-channels';

const CHANNELS: ReplyChannels = {
  chat: { available: true },
  email: { available: true, route: { mailboxId: 'mailbox-1' }, cc: [] },
  fromEmail: true,
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function setup(channel: ReplyChannel, channels: ReplyChannels = CHANNELS) {
  const onSend = vi.fn(() => Promise.resolve(true));
  act(() =>
    root.render(
      <EmailReplyComposer
        reply={{ channels, channel, onChannelChange: vi.fn() }}
        loading={false}
        closed={false}
        onSend={onSend}
        sending={false}
        maxLength={CHAT_MESSAGE_MAX_LENGTH}
      />,
    ),
  );
  return { onSend };
}

function editor(): HTMLElement {
  const el = container.querySelector<HTMLElement>('[role="textbox"]');
  if (!el) throw new Error('no editor');
  return el;
}

function sendButton(): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>('button[aria-label="Send message"]');
  if (!button) throw new Error('no Send button');
  return button;
}

/** Type the way the browser does: mutate the DOM, then fire `input` so the editor reads it back. */
function type(text: string) {
  act(() => {
    editor().textContent = text;
    editor().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const lengthNote = () => container.querySelector('[data-testid="chat-input-length-note"]')?.textContent ?? null;

describe.each<ReplyChannel>(['email', 'chat'])('EmailReplyComposer on %s', channel => {
  it('shows the count against the limit past 9,000 characters', () => {
    setup(channel);
    type('a'.repeat(9_000));
    expect(lengthNote()).toBeNull();
    type('a'.repeat(9_001));
    expect(lengthNote()).toContain('9,001 / 10,000');
  });

  it('sends a message of exactly 10,000 characters', () => {
    const { onSend } = setup(channel);
    type('a'.repeat(10_000));
    act(() => sendButton().click());
    expect(onSend).toHaveBeenCalledWith('a'.repeat(10_000));
  });

  it('over 10,000 says the limit and does not send, by the button or Enter', () => {
    const { onSend } = setup(channel);
    type('a'.repeat(10_001));
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Messages can be up to 10,000 characters');
    expect(sendButton().disabled).toBe(true);
    act(() => {
      editor().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe('the Cc of a reply by email', () => {
  const withCc: ReplyChannels = {
    ...CHANNELS,
    email: { available: true, route: {}, cc: ['boss@customer.test', 'it@customer.test'] },
  };

  it('is named on the email channel, and only there', () => {
    setup('email', withCc);
    expect(container.textContent).toContain('Cc: boss@customer.test, it@customer.test');
    setup('chat', withCc);
    expect(container.textContent).not.toContain('Cc:');
  });

  it('draws no line when the reply has none', () => {
    setup('email');
    expect(container.textContent).not.toContain('Cc:');
  });
});
