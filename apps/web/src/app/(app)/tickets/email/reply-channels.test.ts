import { describe, expect, it } from 'vitest';
import { activeReplyChannel, defaultReplyChannel, emailRouteOf, replyChannelsOf } from './reply-channels';
import type { TicketEmail, TicketEmailReply } from './ticket-email-query';

const OFF: TicketEmailReply = {
  available: false,
  unavailableReason: 'MAILBOX_CANNOT_SEND',
  cc: [],
  toOptions: [],
  mailboxes: [],
};

const ONE_MAILBOX: TicketEmailReply = {
  available: true,
  unavailableReason: null,
  cc: [],
  toOptions: [],
  mailboxes: [{ suggested: true, mailbox: { id: 'mailbox-1' } }],
};

/** The QA ticket of 2026-11-25: from email, its sender matched to no one, its mailbox not signed in to send. */
const FROM_EMAIL: TicketEmail = {
  id: 't1',
  emailOrigin: { mailboxAddress: 'support@acme.test', senderAddress: 'jane@customer.test', cc: [] },
  requester: null,
  emailReply: OFF,
  chatReplyAvailable: false,
};

const REQUESTER = {
  name: 'Jane Doe',
  email: 'jane@customer.test',
  matchedAddress: 'jane@customer.test',
  linkedDevices: [{ machineId: 'm1' }],
};

describe('the channels a reply can take', () => {
  it('says why neither reaches an unmatched sender', () => {
    const channels = replyChannelsOf(FROM_EMAIL, false);
    expect(channels.chat).toEqual({
      available: false,
      reason: 'The sender is not matched to a directory user, so there is no device to chat with.',
    });
    expect(channels.email).toEqual({
      available: false,
      reason: "Replies by email are off: nobody has signed in to reply from this ticket's mailbox.",
    });
  });

  it('offers chat when the API says it reaches the requester', () => {
    expect(replyChannelsOf({ ...FROM_EMAIL, requester: REQUESTER, chatReplyAvailable: true }, false).chat).toEqual({
      available: true,
    });
  });

  it('says a matched requester without a device has no one to chat with', () => {
    const ticket = { ...FROM_EMAIL, requester: { ...REQUESTER, linkedDevices: [] } };
    expect(replyChannelsOf(ticket, false).chat).toMatchObject({
      available: false,
      reason: expect.stringMatching(/no device/),
    });
  });

  it('says a closed ticket is to be reopened first', () => {
    expect(replyChannelsOf(FROM_EMAIL, true).chat).toMatchObject({
      reason: 'The ticket is closed. Reopen it to chat.',
    });
    const closed = { ...FROM_EMAIL, emailReply: { ...OFF, unavailableReason: 'TICKET_CLOSED' as const } };
    expect(replyChannelsOf(closed, true).email).toMatchObject({ reason: 'The ticket is closed. Reopen it to reply.' });
  });

  it('offers email through the one mailbox, naming neither mailbox nor recipient', () => {
    expect(replyChannelsOf({ ...FROM_EMAIL, emailReply: ONE_MAILBOX }, false).email).toEqual({
      available: true,
      route: {},
      cc: [],
    });
  });

  it('names who else gets the reply (Cc)', () => {
    const reply = { ...ONE_MAILBOX, cc: ['boss@customer.test', 'it@customer.test'] };
    expect(replyChannelsOf({ ...FROM_EMAIL, emailReply: reply }, false).email).toMatchObject({
      available: true,
      cc: ['boss@customer.test', 'it@customer.test'],
    });
  });

  it('names the suggested mailbox when several can send (it is required then)', () => {
    const reply = {
      ...ONE_MAILBOX,
      mailboxes: [
        { suggested: false, mailbox: { id: 'mailbox-1' } },
        { suggested: true, mailbox: { id: 'mailbox-2' } },
      ],
    };
    expect(replyChannelsOf({ ...FROM_EMAIL, emailReply: reply }, false).email).toEqual({
      available: true,
      route: { mailboxId: 'mailbox-2' },
      cc: [],
    });
  });

  it('holds email back rather than pick a mailbox when several can send and none is suggested', () => {
    const reply = {
      ...ONE_MAILBOX,
      mailboxes: [
        { suggested: false, mailbox: { id: 'mailbox-1' } },
        { suggested: false, mailbox: { id: 'mailbox-2' } },
      ],
    };
    expect(replyChannelsOf({ ...FROM_EMAIL, emailReply: reply }, false).email).toEqual({
      available: false,
      reason: 'No support mailbox can send this reply.',
    });
  });

  it('sends to the suggested person of a device several people use (D33)', () => {
    const reply = {
      ...ONE_MAILBOX,
      toOptions: [
        { address: 'a@customer.test', suggested: false },
        { address: 'b@customer.test', suggested: true },
      ],
    };
    expect(replyChannelsOf({ ...FROM_EMAIL, emailReply: reply }, false).email).toEqual({
      available: true,
      route: { to: 'b@customer.test' },
      cc: [],
    });
  });

  it('holds email back when several people use the device and none is suggested', () => {
    const reply = { ...ONE_MAILBOX, toOptions: [{ address: 'a@customer.test', suggested: false }] };
    expect(replyChannelsOf({ ...FROM_EMAIL, emailReply: reply }, false).email).toMatchObject({
      available: false,
      reason: expect.stringMatching(/Several people use this device/),
    });
  });

  it('says so rather than sending when email is available with no mailbox', () => {
    const reply = { ...ONE_MAILBOX, mailboxes: [] };
    expect(replyChannelsOf({ ...FROM_EMAIL, emailReply: reply }, false).email).toMatchObject({ available: false });
  });

  it('a caller who is not a technician gets no email channel', () => {
    expect(replyChannelsOf({ ...FROM_EMAIL, emailReply: null }, false).email).toMatchObject({ available: false });
  });
});

describe('the channel the composer is on', () => {
  const both = (fromEmail: boolean) =>
    replyChannelsOf(
      {
        ...FROM_EMAIL,
        emailOrigin: fromEmail ? FROM_EMAIL.emailOrigin : null,
        requester: REQUESTER,
        chatReplyAvailable: true,
        emailReply: ONE_MAILBOX,
      },
      false,
    );

  it('opens on email for a ticket from email, on chat for any other', () => {
    expect(defaultReplyChannel(both(true))).toBe('email');
    expect(defaultReplyChannel(both(false))).toBe('chat');
  });

  it('opens on the only channel there is', () => {
    expect(defaultReplyChannel(replyChannelsOf({ ...FROM_EMAIL, emailReply: ONE_MAILBOX }, false))).toBe('email');
    const chatOnly = replyChannelsOf({ ...FROM_EMAIL, requester: REQUESTER, chatReplyAvailable: true }, false);
    expect(defaultReplyChannel(chatOnly)).toBe('chat');
  });

  it('keeps a pick while it is offered and falls back when it is not', () => {
    expect(activeReplyChannel(both(true), 'chat')).toBe('chat');
    const emailOnly = replyChannelsOf({ ...FROM_EMAIL, emailReply: ONE_MAILBOX }, false);
    expect(activeReplyChannel(emailOnly, 'chat')).toBe('email');
  });

  it('sends by email only while the composer is on email and email can reach the requester', () => {
    expect(emailRouteOf(both(true), 'email')).toEqual({});
    expect(emailRouteOf(both(true), 'chat')).toBeNull();
    expect(emailRouteOf(replyChannelsOf(FROM_EMAIL, false), 'email')).toBeNull();
    expect(emailRouteOf(null, 'email')).toBeNull();
  });
});
