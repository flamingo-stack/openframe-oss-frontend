/**
 * The send-only sign-in card's form and copy (contract part A, F20, F83, D45; Figma 4527-132452, 4527-132509,
 * 4527-132567), and the address the provider sends the admin back to.
 */

import { describe, expect, it } from 'vitest';
import {
  checkingAlert,
  deniedAlert,
  EMAIL_SIGN_IN_PARAM,
  emailSignInReturnOf,
  grantedAlert,
  outcomeToast,
  returnToast,
  sendAsCardForm,
  signInHint,
  signInLabel,
  signInReturnUrl,
} from './send-as-presentation';

const NOBODY = { replyState: 'NOT_CONNECTED', outcome: null, account: null };

describe('sendAsCardForm', () => {
  it('is granted while replies leave as the mailbox, whatever the last attempt said', () => {
    expect(sendAsCardForm({ ...NOBODY, replyState: 'CONNECTED', outcome: 'GRANTED' }, false)).toBe('granted');
    expect(sendAsCardForm({ ...NOBODY, replyState: 'CONNECTED', outcome: 'SEND_AS_DENIED' }, false)).toBe('granted');
  });

  it('is denied after a refused Send As, until someone signs out or in', () => {
    expect(sendAsCardForm({ ...NOBODY, outcome: 'SEND_AS_DENIED', account: 'a@x.test' }, false)).toBe('denied');
    expect(sendAsCardForm({ ...NOBODY, replyState: 'CANNOT_SEND', outcome: 'SEND_AS_DENIED' }, false)).toBe('denied');
  });

  it('offers the sign-in when nobody signed in, after a cancelled, expired or failed attempt, and when it broke', () => {
    expect(sendAsCardForm(NOBODY, false)).toBe('sign-in');
    for (const outcome of ['CONSENT_DECLINED', 'EXPIRED', 'ERROR']) {
      expect(sendAsCardForm({ ...NOBODY, outcome, account: 'a@x.test' }, false)).toBe('sign-in');
    }
    expect(sendAsCardForm({ ...NOBODY, replyState: 'CANNOT_SEND' }, false)).toBe('sign-in');
  });

  it('is checking once the token is in and no outcome is set, or while the page waits for a PENDING return', () => {
    expect(sendAsCardForm({ ...NOBODY, account: 'a@x.test' }, false)).toBe('checking');
    expect(sendAsCardForm(NOBODY, true)).toBe('checking');
  });

  it('a decided attempt is not checking, even while the page still waits', () => {
    expect(sendAsCardForm({ ...NOBODY, outcome: 'ERROR' }, true)).toBe('sign-in');
  });
});

describe('copy', () => {
  const input = { supportAddress: 'support@acme.test', account: 'kai@acme.test' };

  it('names the provider on the button', () => {
    expect(signInLabel('MICROSOFT_365')).toBe('Sign in with Microsoft');
    expect(signInLabel('GOOGLE_WORKSPACE')).toBe('Sign in with Google');
  });

  it('says the Figma lines on granted and denied, Microsoft and Google', () => {
    expect(grantedAlert({ ...input, provider: 'MICROSOFT_365' })).toEqual({
      title: 'Signed in as kai@acme.test',
      description: 'Microsoft confirmed Send As on support@acme.test.',
    });
    expect(deniedAlert({ ...input, provider: 'MICROSOFT_365' })).toEqual({
      title: "kai@acme.test can't send as support@acme.test",
      description:
        'Ask your Microsoft 365 admin to give this account Send As permission for the mailbox, then sign in again.',
    });
    expect(grantedAlert({ ...input, provider: 'GOOGLE_WORKSPACE' }).description).toBe(
      'Google confirmed Send As on support@acme.test.',
    );
    expect(deniedAlert({ ...input, provider: 'GOOGLE_WORKSPACE' }).description).toContain('Google Workspace admin');
  });

  it('names the account being checked, or says "the account" before it is known', () => {
    expect(checkingAlert({ ...input, provider: 'MICROSOFT_365' }).description).toContain('kai@acme.test');
    expect(checkingAlert({ ...input, account: null, provider: 'MICROSOFT_365' }).description).toContain('the account');
  });

  it('never says replies come from OpenFrame (D45)', () => {
    for (const state of ['NOT_CONNECTED', 'CANNOT_SEND']) expect(signInHint(state)).not.toMatch(/OpenFrame/);
    expect(signInHint('CANNOT_SEND')).toMatch(/stopped working/);
  });

  it('says nothing while replies by email are on, and reads a state it does not know as off', () => {
    expect(signInHint('CONNECTED')).toBeNull();
    expect(signInHint('SOMETHING_NEW')).toBe(signInHint('NOT_CONNECTED'));
  });
});

describe('the way back', () => {
  it('reads only the four answers of the callback', () => {
    expect(emailSignInReturnOf('PENDING')).toBe('PENDING');
    expect(emailSignInReturnOf('EXPIRED')).toBe('EXPIRED');
    expect(emailSignInReturnOf('GRANTED')).toBeNull();
    expect(emailSignInReturnOf('toString')).toBeNull();
    expect(emailSignInReturnOf(null)).toBeNull();
  });

  it('says a refusal at once and nothing for PENDING', () => {
    expect(returnToast('PENDING')).toBeNull();
    expect(returnToast('CONSENT_DECLINED')?.title).toBe('Sign-in cancelled');
    expect(returnToast('EXPIRED')?.description).toMatch(/admin has to approve/);
    expect(returnToast('ERROR')?.variant).toBe('destructive');
  });

  const microsoft = { provider: 'MICROSOFT_365', supportAddress: 'support@acme.test', account: 'kai@acme.test' };

  it('says how the check ended; a refused Send As is the alert where the page has the card', () => {
    expect(outcomeToast('GRANTED', microsoft, true)).toEqual({
      title: 'Signed in',
      description: 'Replies by email now leave as support@acme.test.',
      variant: 'success',
    });
    expect(outcomeToast('SEND_AS_DENIED', microsoft, true)).toBeNull();
    expect(outcomeToast('EXPIRED', microsoft, true)?.title).toBe('Sign-in expired');
  });

  it('says a refused Send As in a toast on a page without the card (the Mailbox page), as the card says it', () => {
    expect(outcomeToast('SEND_AS_DENIED', microsoft, false)).toEqual({
      ...deniedAlert(microsoft),
      variant: 'destructive',
    });
  });

  it('returns to this https page without an earlier answer, keeping its other params', () => {
    const location = {
      protocol: 'https:',
      origin: 'https://acme.openframe.test',
      pathname: '/settings/email-to-ticket/new',
      search: `?id=TWFpbGJveDox&${EMAIL_SIGN_IN_PARAM}=ERROR`,
    };
    expect(signInReturnUrl(location)).toBe('https://acme.openframe.test/settings/email-to-ticket/new?id=TWFpbGJveDox');
    expect(signInReturnUrl({ ...location, search: `?${EMAIL_SIGN_IN_PARAM}=ERROR` })).toBe(
      'https://acme.openframe.test/settings/email-to-ticket/new',
    );
  });

  it('leaves the return to the server off https (local development)', () => {
    expect(
      signInReturnUrl({ protocol: 'http:', origin: 'http://localhost:3000', pathname: '/x', search: '' }),
    ).toBeNull();
  });
});
