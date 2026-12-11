import { describe, expect, it, vi } from 'vitest';

// The `graphql` tag needs the Relay transform, which vitest lacks.
vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: (_fragment: unknown, ref: unknown) => ref }));

import { OfflineError } from '@/lib/query-state';
import { mailboxRequestErrorMessage } from './mailbox-errors';

describe('mailboxRequestErrorMessage', () => {
  it.each([
    ['the gateway refused', 'Relay fetch failed: 502 Bad Gateway'],
    ['that got no answer in time', 'Relay fetch timed out after 30000ms: useBlockListMutationsAddMutation'],
  ])('says a request %s in plain words, not as transport text (QA MINOR 8)', (_name, message) => {
    expect(mailboxRequestErrorMessage(new Error(message))).toBe(
      'The request did not go through. Try again in a moment; if it keeps failing, contact support.',
    );
  });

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
