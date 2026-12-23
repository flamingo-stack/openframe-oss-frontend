/**
 * Pins how Send to Client reads the ai-agent's `sendInstallerLink` (CU-17tkuw6h9rz). "Not sent" is said only when it is
 * known: a refusal before sending, or a FAILED delivery. Everything else, no answer included, may have been sent.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', () => ({ apiClient: { post } }));

import { sendInstallerLink } from './send-installer-link';

const INPUT = {
  link: 'https://acme.openframe.ai/install/?token=Xq7K',
  to: 'client@example.com',
  mailboxId: 'TWFpbGJveDox',
};
const NOT_CONFIRMED = 'The server did not confirm it. Check with the client before sending it again.';

const answer = (sendInstallerLinkPayload: object) => ({
  ok: true,
  status: 200,
  data: { data: { sendInstallerLink: sendInstallerLinkPayload } },
});
const delivered = (state: string, failureReason: string | null = null) =>
  answer({ delivery: { state, failureReason }, userErrors: [] });
const refused = (code: string, message: string, field: string[] | null = null) =>
  answer({ delivery: null, userErrors: [{ code, message, field }] });
const topLevelError = (message: string, extensions?: object) => ({
  ok: true,
  status: 200,
  data: { data: null, errors: [{ message, ...(extensions ? { extensions } : {}) }] },
});

beforeEach(() => post.mockReset());

describe('sendInstallerLink', () => {
  it('sends the link, the address and the mailbox to the ai-agent', async () => {
    post.mockResolvedValue(delivered('SENT'));
    await expect(sendInstallerLink(INPUT)).resolves.toEqual({ state: 'SENT' });
    expect(post).toHaveBeenCalledExactlyOnceWith('/chat/graphql', {
      query: expect.stringContaining('sendInstallerLink(input: $input)'),
      variables: { input: INPUT },
    });
  });

  it("gives the mailbox provider's reason for a failed and for an unconfirmed delivery", async () => {
    post.mockResolvedValue(delivered('FAILED', 'Gmail refused the email (400).'));
    await expect(sendInstallerLink(INPUT)).resolves.toEqual({
      state: 'NOT_SENT',
      reason: 'Gmail refused the email (400).',
      problem: null,
    });
    post.mockResolvedValue(delivered('UNCONFIRMED', 'Gmail did not answer in time.'));
    await expect(sendInstallerLink(INPUT)).resolves.toEqual({
      state: 'UNCONFIRMED',
      reason: 'Gmail did not answer in time.',
    });
  });

  it.each([
    ['VALIDATION_ERROR', 'Enter a valid email address', ['to'], 'address'],
    ['EMAIL_REPLY_NOT_AVAILABLE', 'Email cannot be sent from this mailbox.', null, 'mailbox'],
    ['EMAIL_REPLY_NO_MAILBOX', 'No mailbox is connected.', null, 'mailbox'],
    ['EMAIL_REPLY_MAILBOX_NOT_ALLOWED', 'That mailbox is not connected.', null, 'mailbox'],
    ['INSTALLER_LINK_NOT_FOUND', 'This installer link is no longer valid.', null, 'link'],
    ['INSTALLER_LINK_EMAIL_LIMITED', 'Too many installer emails today. Copy the link instead.', null, null],
  ])("reads %s as not sent, in the server's words", async (code, message, field, problem) => {
    post.mockResolvedValue(refused(code, message, field));
    await expect(sendInstallerLink(INPUT)).resolves.toEqual({ state: 'NOT_SENT', reason: message, problem });
  });

  it.each([
    ['no permission', topLevelError('Access denied', { code: 'FORBIDDEN', httpStatus: 403 }), 'Access denied'],
    ['an id of another type', topLevelError('Invalid id', { code: 'INVALID_ID', httpStatus: 400 }), 'Invalid id'],
    [
      'a backend without the mutation',
      topLevelError("Field 'sendInstallerLink' is undefined", { classification: 'ValidationError' }),
      "Field 'sendInstallerLink' is undefined",
    ],
    [
      'a router without the mutation',
      topLevelError('Cannot query field "sendInstallerLink" on type "Mutation".'),
      'Cannot query field "sendInstallerLink" on type "Mutation".',
    ],
    ['an app too old', { ok: false, status: 426, error: 'Update required' }, 'Update required'],
  ])('knows nothing was sent after %s', async (_case, response, reason) => {
    post.mockResolvedValue(response);
    await expect(sendInstallerLink(INPUT)).resolves.toEqual({ state: 'NOT_SENT', reason, problem: null });
  });

  it.each([
    ['no answer', { ok: false, status: 0, error: 'Request timed out after 30000ms' }],
    ['a gateway timeout', { ok: false, status: 504, error: 'Gateway Timeout' }],
    ['a server error', topLevelError('Internal error', { code: 'INTERNAL_ERROR', httpStatus: 500 })],
    ['an empty answer', { ok: true, status: 200, data: {} }],
  ])('does not say "not sent" after %s', async (_case, response) => {
    post.mockResolvedValue(response);
    await expect(sendInstallerLink(INPUT)).resolves.toEqual({ state: 'UNCONFIRMED', reason: NOT_CONFIRMED });
  });
});
