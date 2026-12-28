/**
 * The refusals of the client-identity decisions (CONTRACT.md 0.12 §4): each shows its message, and a pair, an account
 * or a link someone else just decided reads as already decided.
 */

import { describe, expect, it } from 'vitest';
import {
  ALREADY_DECIDED_TITLE,
  decisionErrorMessage,
  decisionErrorsDescription,
  decisionRefusalToast,
  isAlreadyDecided,
} from './identity-decisions';

const refusal = (code: string, message = '') => ({ code, message });

describe('decisionErrorMessage', () => {
  it.each([
    ['DUPLICATE_NOT_FOUND', 'Someone already decided this.'],
    ['ACCOUNT_NOT_FOUND', 'This account no longer exists in the directory.'],
    ['ACCOUNT_ALREADY_LINKED', 'This account already belongs to a person.'],
    ['ACCOUNT_DEPROVISIONED', 'This account was deleted in the directory.'],
    ['PROFILE_NOT_FOUND', 'This person no longer exists. Refresh the page.'],
    ['NOT_A_CONTACT', "You can't do this for this person. Refresh the page."],
    ['LINKED_ACCOUNT_NOT_FOUND', 'This account is already unlinked.'],
    ['PROFILE_FOLDED', 'This person was joined with another profile. Open that profile to continue.'],
  ])('shows %s as its message', (code, message) => {
    expect(decisionErrorMessage(refusal(code))).toBe(message);
  });

  it("shows the API's own words for a code this build does not know, and a fallback without any", () => {
    expect(decisionErrorMessage(refusal('NEW_CODE', 'Something new.'))).toBe('Something new.');
    expect(decisionErrorMessage(refusal('NEW_CODE'))).toBe('Try again in a moment.');
  });

  it('says each message once', () => {
    expect(decisionErrorsDescription([refusal('ACCOUNT_NOT_FOUND'), refusal('ACCOUNT_NOT_FOUND')])).toBe(
      'This account no longer exists in the directory.',
    );
  });

  it("names the account's directory where the caller knows it", () => {
    expect(decisionErrorMessage(refusal('ACCOUNT_DEPROVISIONED'), 'GOOGLE_WORKSPACE')).toBe(
      'This account was deleted in Google Workspace.',
    );
  });
});

describe('decisionRefusalToast', () => {
  it.each(['DUPLICATE_NOT_FOUND', 'ACCOUNT_ALREADY_LINKED', 'LINKED_ACCOUNT_NOT_FOUND'])(
    'reads %s as already decided, not as a failure',
    code => {
      expect(isAlreadyDecided([refusal(code)])).toBe(true);
      expect(decisionRefusalToast('Could not do it', [refusal(code)])).toMatchObject({
        title: ALREADY_DECIDED_TITLE,
        variant: 'info',
      });
    },
  );

  it('reads any other refusal as the action failing, with its message', () => {
    expect(decisionRefusalToast('Could not do it', [refusal('ACCOUNT_DEPROVISIONED')])).toEqual({
      title: 'Could not do it',
      description: 'This account was deleted in the directory.',
      variant: 'destructive',
    });
  });
});
