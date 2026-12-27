import { describe, expect, it } from 'vitest';
import { isAddedByHand, isLiveLink, leftOutReasonLabel, mergedStatus, phoneTypeLabel } from './profile-presentation';

describe('mergedStatus', () => {
  it('shows the most active of the accounts', () => {
    expect(mergedStatus(['SUSPENDED', 'ACTIVE'])).toBe('ACTIVE');
    expect(mergedStatus(['DEPROVISIONED', 'PROVISIONED', 'SUSPENDED'])).toBe('PROVISIONED');
  });

  it('puts a status this build does not know last', () => {
    expect(mergedStatus(['ARCHIVED', 'SUSPENDED'])).toBe('SUSPENDED');
    expect(mergedStatus(['ARCHIVED'])).toBe('ARCHIVED');
  });

  it('is null for a person with no account', () => {
    expect(mergedStatus([])).toBeNull();
  });
});

describe('linked accounts', () => {
  it('counts only active and blocked links as live, so Not linked is drawn for a gone or unlinked one', () => {
    expect(isLiveLink('ACTIVE')).toBe(true);
    expect(isLiveLink('BLOCKED_IN_SYSTEM')).toBe(true);
    expect(isLiveLink('GONE')).toBe(false);
    expect(isLiveLink('UNLINKED')).toBe(false);
  });
});

describe('labels', () => {
  it('names phone types and left-out reasons, raw value when unknown', () => {
    expect(phoneTypeLabel('MOBILE')).toBe('Mobile');
    expect(phoneTypeLabel('FAX')).toBe('FAX');
    expect(leftOutReasonLabel('GUEST')).toBe('Guest account');
    expect(leftOutReasonLabel('SHARED_MAILBOX')).toBe('SHARED_MAILBOX');
  });

  it('marks only a field added in OpenFrame as added by hand', () => {
    expect(isAddedByHand('HAND')).toBe(true);
    expect(isAddedByHand('DIRECTORY')).toBe(false);
  });
});
