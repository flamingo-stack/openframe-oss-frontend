import { describe, expect, it } from 'vitest';
import { MailboxProvider, MailboxReceivingState, MailboxReplyState } from '@/generated/schema-enums';
import type { Instant } from '@/lib/graphql-scalars';
import {
  mailboxProviderPresentation,
  RECEIVING_FILTER_OPTIONS,
  receivingStateDetailLine,
  receivingStateLine,
  receivingStateTag,
  replyStateLine,
} from './mailbox-presentation';

const AT = '2026-11-19T09:00:00Z' as Instant;

describe('mailboxProviderPresentation', () => {
  it('names each provider and gives its forwarding steps', () => {
    for (const provider of Object.values(MailboxProvider)) {
      const presentation = mailboxProviderPresentation(provider);
      expect(presentation.label).not.toBe(provider);
      expect(presentation.radioDescription).not.toBe('');
      expect(presentation.forwardingSteps).toHaveLength(3);
      expect(presentation.guideUrl).toMatch(/^https:\/\//);
    }
  });

  it('keeps an unknown provider readable, with no steps to follow', () => {
    const presentation = mailboxProviderPresentation('ZOHO');
    expect(presentation.forwardingSteps).toEqual([]);
    expect(presentation.radioDescription).toBe('');
    expect(presentation.guideUrl).toBeNull();
  });
});

describe('receiving state', () => {
  it('tags every state, an unknown one as itself in grey', () => {
    expect(receivingStateTag(MailboxReceivingState.RECEIVING).variant).toBe('success');
    expect(receivingStateTag(MailboxReceivingState.NOT_RECEIVING).variant).toBe('error');
    expect(receivingStateTag(MailboxReceivingState.WAITING_FOR_TEST_EMAIL).label).toBe('Waiting for the test email');
    expect(receivingStateTag('SOMETHING_NEW')).toEqual({ label: 'SOMETHING_NEW', variant: 'grey' });
  });

  it('offers every state in the funnel', () => {
    expect(RECEIVING_FILTER_OPTIONS.map(option => option.value)).toEqual([
      MailboxReceivingState.RECEIVING,
      MailboxReceivingState.WAITING_FOR_TEST_EMAIL,
      MailboxReceivingState.NOT_RECEIVING,
    ]);
  });

  it('says when the last email came, or that none has', () => {
    const base = { receivingState: MailboxReceivingState.RECEIVING, lastFinishedTestAt: null };
    expect(receivingStateLine({ ...base, lastEmailAt: null })).toBe('No email yet');
    expect(receivingStateLine({ ...base, lastEmailAt: AT })).toMatch(/^Last email /);
  });

  it('names the failed test when nothing is received', () => {
    const mailbox = { receivingState: MailboxReceivingState.NOT_RECEIVING, lastEmailAt: AT, lastFinishedTestAt: AT };
    expect(receivingStateLine(mailbox)).toMatch(/^Last test failed /);
    expect(receivingStateDetailLine(mailbox)).toMatch(/^Last test failed: /);
  });

  it('says a mailbox not receiving has not been tested yet when no test has finished', () => {
    const mailbox = {
      receivingState: MailboxReceivingState.NOT_RECEIVING,
      lastEmailAt: null,
      lastFinishedTestAt: null,
    };
    expect(receivingStateLine(mailbox)).toBe('Not tested yet');
    expect(receivingStateDetailLine(mailbox)).toBe('Not tested yet');
  });

  it('gives a receiving mailbox the time of its last test', () => {
    expect(
      receivingStateDetailLine({ receivingState: MailboxReceivingState.RECEIVING, lastFinishedTestAt: AT }),
    ).toMatch(/^Last Test: /);
  });
});

describe('replyStateLine', () => {
  it('has no line while connected, and says why replies are off otherwise', () => {
    expect(replyStateLine(MailboxReplyState.CONNECTED)).toBeNull();
    expect(replyStateLine(MailboxReplyState.NOT_CONNECTED)).toMatch(/off/);
    expect(replyStateLine(MailboxReplyState.CANNOT_SEND)).toMatch(/off/);
  });
});
