import { describe, expect, it, vi } from 'vitest';

// The `graphql` tag needs the Relay transform, which vitest lacks.
vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: (_fragment: unknown, ref: unknown) => ref }));

import { OfflineError } from '@/lib/query-state';
import { mailboxRequestErrorMessage } from './mailbox-errors';

describe('mailboxRequestErrorMessage', () => {
  it("keeps the server's message", () => {
    const error = Object.assign(new Error('No data returned for operation `x`, got error(s):\nMailbox is locked'), {
      source: { errors: [{ message: 'Mailbox is locked' }] },
    });
    expect(mailboxRequestErrorMessage(error)).toBe('Mailbox is locked');
  });

  it('keeps what an offline request says', () => {
    const offline = new OfflineError('useSaveMailboxUpdateMutation');
    expect(mailboxRequestErrorMessage(offline)).toBe(offline.message);
  });

  it('falls back for an error with no message', () => {
    expect(mailboxRequestErrorMessage(null)).toBe('Try again in a moment.');
  });
});
