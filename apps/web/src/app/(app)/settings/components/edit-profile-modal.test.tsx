/**
 * Edit Profile sends only the names the person changed (CU-17tkuw6b73x). A role without View on Users and roles may not
 * read its own profile, so the form opens without the names: saved as they stood, the empty fields erased them.
 * Over the real store, form and Relay; only the server is answered here.
 */

import { act, useState } from 'react';
import type { Variables } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type User, useAuthStore } from '@/app/(auth)/auth/stores';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import type { TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { toGlobalId } from '@/lib/relay-id';

const toast = vi.hoisted(() => vi.fn());
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () => {
  const { sessionOf } = await import('@/app/hooks/permission-gate.fixtures');
  return { ...sessionOf(person), authSessionQueryKey: ['me'] };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('@/lib/api-client', () => ({ REQUEST_TIMEOUT_MS: 30_000, apiClient: { post: async () => ({ ok: false }) } }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));

import { EditProfileModal } from './edit-profile-modal';
import { dialog, dialogText, openPage, press, resetServer, sent, server } from './employees/employees-access.fixtures';
import { UserIdentityRow } from './identity-row';

const MUTATION = 'editProfileModalMutation';
const ID = toGlobalId('User', 'me');

function Page() {
  const [isOpen, setIsOpen] = useState(false);
  const user = useAuthStore(state => state.user);
  return (
    <>
      <main>
        <UserIdentityRow user={user} loading={false} action={null} />
      </main>
      <button onClick={() => setIsOpen(true)}>open</button>
      <EditProfileModal isOpen={isOpen} onClose={() => setIsOpen(false)} user={user} />
    </>
  );
}

const field = (id: string) => {
  const input = dialog()?.querySelector<HTMLInputElement>(`#${id}`);
  if (!input) throw new Error(`no field "${id}"`);
  return input;
};
const fill = (id: string, value: string) =>
  act(async () => {
    const input = field(id);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const openForm = async (user: Partial<User>) => {
  useAuthStore.setState({ user: { id: 'me', email: 'ann@acme.test', roles: ['ADMIN'], ...user } });
  await openPage(<Page />);
  await press('open', document);
};
const inputs = () => sent(MUTATION).map(({ input }: Variables) => input);
const row = () => document.querySelector('main')?.textContent;

beforeEach(() => {
  stubLayoutApis();
  vi.clearAllMocks();
  resetServer(person);
  // The backend keeps the name it is not sent.
  server.mutations[MUTATION] = ({ input }: Variables) => ({
    data: { updateUser: { user: { id: ID, firstName: 'Ann', lastName: 'Lee', ...input } } },
  });
});

afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

describe('a person who may not read their own profile', () => {
  const UNREAD = { displayName: 'Ann Lee', roleName: 'Service desk' };

  it('is named by /me on the row and in the form, with the role they hold', async () => {
    await openForm(UNREAD);
    expect(row()).toContain('Ann Lee');
    expect(row()).toContain('Service desk');
    expect(row()).not.toContain('ADMIN');
    expect(field('edit-roles').value).toBe('Service desk');
    expect(dialogText()).toContain('Your name is Ann Lee. Leave a field empty to keep it.');
  });

  it('saving the form as it opened keeps both names', async () => {
    await openForm(UNREAD);
    await press('Update Profile');
    expect(inputs()).toEqual([{ id: ID }]);
    expect(useAuthStore.getState().user).toMatchObject({ firstName: 'Ann', lastName: 'Lee' });
    expect(dialog()).toBeUndefined();
  });

  it('changing the first name leaves the last one alone', async () => {
    await openForm(UNREAD);
    await fill('edit-firstName', 'Anna');
    await press('Update Profile');
    expect(inputs()).toEqual([{ id: ID, firstName: 'Anna' }]);
    expect(row()).toContain('Anna Lee');
  });

  it('a field typed in and emptied again is not sent', async () => {
    await openForm(UNREAD);
    await fill('edit-lastName', 'Li');
    await fill('edit-lastName', '');
    await press('Update Profile');
    expect(inputs()).toEqual([{ id: ID }]);
  });

  it('the profile read while the form is open is not overwritten by the empty fields', async () => {
    await openForm({});
    act(() => useAuthStore.getState().updateUser({ firstName: 'Ann', lastName: 'Lee' }));
    await press('Update Profile');
    expect(inputs()).toEqual([{ id: ID }]);
  });
});

describe('a person whose profile is read', () => {
  const READ = { firstName: 'Ann', lastName: 'Lee', displayName: 'Ann Lee', roleName: null };

  it('is drawn as before: the names in the fields, no hint, the legacy role', async () => {
    await openForm(READ);
    expect([field('edit-firstName').value, field('edit-lastName').value]).toEqual(['Ann', 'Lee']);
    expect(field('edit-roles').value).toBe('ADMIN');
    expect(dialogText()).not.toContain('Your name is');
    expect(row()).toContain('ADMIN');
  });

  it('a name they clear is cleared', async () => {
    await openForm(READ);
    await fill('edit-lastName', '');
    await press('Update Profile');
    expect(inputs()).toEqual([{ id: ID, lastName: '' }]);
    expect(row()).toContain('Ann');
    expect(row()).not.toContain('Lee');
  });
});
