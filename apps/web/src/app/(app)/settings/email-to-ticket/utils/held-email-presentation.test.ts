import { describe, expect, it } from 'vitest';
import { HeldEmailReason } from '@/generated/schema-enums';
import {
  HELD_REASON_FILTER_OPTIONS,
  heldEmailErrorMessage,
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
