/** The account picker of a person with several directory accounts (Figma "IAM 20261225", 5.7): how it names each. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { profileAccountPicker_account$key } from '@/__generated__/profileAccountPicker_account.graphql';
import { AccountPicker } from './profile-account-picker';

vi.mock('react-relay', () => ({ graphql: () => ({}), useFragment: (_fragment: unknown, ref: unknown) => ref }));

const account = (id: string, email: string | null) => ({
  id,
  source: 'MICROSOFT_365',
  email,
  signInName: null,
});

function drawn(accounts: object[]): string {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <AccountPicker
        accounts={accounts as unknown as profileAccountPicker_account$key}
        selectedId="a-1"
        onSelect={() => undefined}
      />,
    ),
  );
  const text = host.textContent ?? '';
  act(() => root.unmount());
  return text;
}

describe('AccountPicker', () => {
  it('names an account by its directory and address, and by the directory alone with no address', () => {
    const text = drawn([account('a-1', 'jane@contoso.com'), account('a-2', null)]);
    expect(text).toContain('Microsoft 365, jane@contoso.com');
    expect(text).not.toContain('·');
    expect(text.match(/Microsoft 365/g)).toHaveLength(2);
  });

  it('is not drawn for a person with one account', () => {
    expect(drawn([account('a-1', 'jane@contoso.com')])).toBe('');
  });
});
