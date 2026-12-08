import { describe, expect, it } from 'vitest';
import { HeldEmailReason } from '@/generated/schema-enums';
import {
  HELD_REASON_FILTER_OPTIONS,
  heldEmailErrorMessage,
  heldEmailReasonHint,
  heldEmailReasonTag,
  heldEmailsNotice,
  pickOneReason,
} from './held-email-presentation';

describe('pickOneReason', () => {
  it('keeps the reason just ticked, dropping the one before it (the API filters by one)', () => {
    expect(pickOneReason([HeldEmailReason.LOOP], [HeldEmailReason.LOOP, HeldEmailReason.NO_CUSTOMER])).toEqual([
      HeldEmailReason.NO_CUSTOMER,
    ]);
  });

  it('clears when the one reason is unticked', () => {
    expect(pickOneReason([HeldEmailReason.LOOP], [])).toEqual([]);
  });

  it('reads Select All as no filter', () => {
    expect(pickOneReason([], Object.values(HeldEmailReason))).toEqual([]);
  });

  it('takes the first of a selection that added nothing new', () => {
    expect(pickOneReason([HeldEmailReason.LOOP, HeldEmailReason.NO_CUSTOMER], [HeldEmailReason.NO_CUSTOMER])).toEqual([
      HeldEmailReason.NO_CUSTOMER,
    ]);
  });
});

describe('held email presentation', () => {
  it('offers every reason in the funnel, each with its tag label', () => {
    expect(HELD_REASON_FILTER_OPTIONS.map(option => option.value).sort()).toEqual(
      Object.values(HeldEmailReason).sort(),
    );
    expect(heldEmailReasonTag(HeldEmailReason.FAILED_DMARC)).toEqual({ label: 'Failed DMARC', variant: 'error' });
  });

  it('draws a reason newer than the SDL as its raw value', () => {
    expect(heldEmailReasonTag('SPAM')).toEqual({ label: 'SPAM', variant: 'grey' });
  });

  it('counts the waiting emails in the notice', () => {
    expect(heldEmailsNotice(1).title).toBe('1 email is waiting for review');
    expect(heldEmailsNotice(4).title).toBe('4 emails are waiting for review');
  });

  it("says a known refusal in its own words, and an unknown one in the server's", () => {
    expect(heldEmailErrorMessage({ code: 'HELD_EMAIL_ALREADY_RESOLVED', message: 'x' })).toBe(
      'Someone has already created a ticket from this email or discarded it.',
    );
    expect(heldEmailErrorMessage({ code: 'SOMETHING_NEW', message: 'Server says no' })).toBe('Server says no');
    expect(heldEmailErrorMessage({ code: null, message: '' })).toBe('Try again in a moment.');
  });
});

describe('held email copy from QA (2026-12-01)', () => {
  it('says an archived customer is archived, not gone (Q8)', () => {
    expect(heldEmailErrorMessage({ code: 'ORGANIZATION_NOT_FOUND', message: 'Customer is archived: 123' })).toBe(
      'This customer is archived. Restore it in Customers, or pick another one.',
    );
    expect(heldEmailErrorMessage({ code: 'ORGANIZATION_NOT_FOUND', message: 'Organization not found: 123' })).toBe(
      'This customer no longer exists. Pick another one.',
    );
  });

  it('explains Forwarded by hand (Q9) and Unverified sender, and nothing else', () => {
    expect(heldEmailReasonHint(HeldEmailReason.FORWARDED_BY_HAND)).toMatch(/Fw: or Fwd:.*From: line.*technician/);
    expect(heldEmailReasonHint(HeldEmailReason.UNVERIFIED_SENDER)).toMatch(
      /did not come through the mailbox's provider/,
    );
    expect(heldEmailReasonHint(HeldEmailReason.UNKNOWN_SENDER)).toBeNull();
    expect(heldEmailReasonHint('SOMETHING_NEW')).toBeNull();
  });
});

describe('Unverified sender (saas-lib #1241)', () => {
  it('has a tag of its own instead of the raw value', () => {
    expect(heldEmailReasonTag(HeldEmailReason.UNVERIFIED_SENDER)).toEqual({
      label: 'Unverified sender',
      variant: 'error',
    });
  });
});
