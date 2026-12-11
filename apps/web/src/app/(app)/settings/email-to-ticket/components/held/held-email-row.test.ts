import { describe, expect, it, vi } from 'vitest';
import { HeldEmailReason } from '@/generated/schema-enums';

// The `graphql` tag needs the Relay transform, which vitest lacks.
vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: vi.fn() }));

import {
  discardHeldEmailWarning,
  heldEmailSubject,
  keepsRequesterOnCustomerChange,
  needsRequester,
  NO_SUBJECT,
} from './held-email-row';

describe('needsRequester', () => {
  it('needs one when the row has no sender address, a name alone included', () => {
    const row = { id: 'h1', reason: HeldEmailReason.UNKNOWN_SENDER };
    expect(needsRequester(row)).toBe(true);
    expect(needsRequester({ ...row, senderName: 'Alex Lee' })).toBe(true);
    expect(needsRequester({ ...row, senderAddress: 'alex@acme.test' })).toBe(false);
  });

  it("reads a hand forward by the original sender's address, not the technician's", () => {
    const row = { id: 'h1', reason: HeldEmailReason.FORWARDED_BY_HAND, senderAddress: 'tech@msp.test' };
    expect(needsRequester(row)).toBe(true);
    expect(needsRequester({ ...row, forwardedForAddress: 'alex@acme.test' })).toBe(false);
  });
});

describe('keepsRequesterOnCustomerChange', () => {
  const person = { accountId: 'account-1', displayName: 'Alex Lee', email: 'alex@acme.test' };

  it('keeps only the suggested person who came without a customer', () => {
    const row = { id: 'h1', suggestedPerson: { ...person, organization: null } };
    expect(keepsRequesterOnCustomerChange(row, 'account-1')).toBe(true);
    expect(keepsRequesterOnCustomerChange(row, 'account-2')).toBe(false);
    expect(keepsRequesterOnCustomerChange(row, null)).toBe(false);
    const withCustomer = { id: 'h1', suggestedPerson: { ...person, organization: { id: 'o1', name: 'Acme' } } };
    expect(keepsRequesterOnCustomerChange(withCustomer, 'account-1')).toBe(false);
    expect(keepsRequesterOnCustomerChange({ id: 'h1' }, null)).toBe(false);
  });
});

describe('discardHeldEmailWarning', () => {
  it('names the sender, or just the email when it has none', () => {
    expect(discardHeldEmailWarning({ id: 'h1', senderAddress: 'alex@acme.test' })).toBe(
      'The email from alex@acme.test is deleted and will not become a ticket. This cannot be undone.',
    );
    expect(discardHeldEmailWarning({ id: 'h1' })).toBe(
      'This email is deleted and will not become a ticket. This cannot be undone.',
    );
  });
});

describe('heldEmailSubject', () => {
  it('says an empty subject is none, as a missing one', () => {
    expect(heldEmailSubject({ id: 'h1', reason: HeldEmailReason.LOOP, subject: '' })).toBe(NO_SUBJECT);
    expect(heldEmailSubject({ id: 'h1', reason: HeldEmailReason.LOOP, subject: null })).toBe(NO_SUBJECT);
  });
});
