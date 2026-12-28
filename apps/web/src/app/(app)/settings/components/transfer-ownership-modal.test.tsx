/**
 * Transfer Ownership (CU-17tkuw6b73z): the Owner hands the workspace over from their own page and stays, as an Admin.
 * Over the real picker, dialog and Relay store; only the server is answered here.
 */

import { QueryClient } from '@tanstack/react-query';
import { act, useState } from 'react';
import type { Variables } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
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
  usePathname: () => '/settings/employees',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('@/lib/api-client', () => ({ REQUEST_TIMEOUT_MS: 30_000, apiClient: { post: async () => ({ ok: false }) } }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));

import {
  ADMIN,
  button,
  dialog,
  dialogText,
  openPage,
  press,
  refusal,
  resetServer,
  sent,
  server,
  settle,
  userNode,
} from './employees/employees-access.fixtures';
import { TransferOwnershipModal, useCanTransferOwnership } from './transfer-ownership-modal';

const OWNER = { ...ADMIN, id: 'OWNER', name: 'Owner' };

/** The menu that offers it, as the profile card and the own page do. */
function Menu() {
  const [isOpen, setIsOpen] = useState(false);
  const isOffered = useCanTransferOwnership();
  return (
    <>
      {isOffered && <button onClick={() => setIsOpen(true)}>open</button>}
      <TransferOwnershipModal isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}
const openDialog = async () => {
  await openPage(<Menu />);
  await press('open', document);
};
const pickOwner = async (name: string) => {
  await act(async () => dialog()?.querySelector<HTMLInputElement>('input')?.focus());
  await settle();
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(o =>
    o.textContent?.includes(name),
  );
  await act(async () => option?.click());
  await settle();
};
/** The Owner holds one permission more than an Admin. */
const signInAs = (who: 'Owner' | 'Admin') => {
  const { permissions } = everythingBut();
  person.me = { permissions: who === 'Owner' ? [...permissions, 'OWNERSHIP_TRANSFER'] : permissions };
};
const invalidated = vi.spyOn(QueryClient.prototype, 'invalidateQueries');

beforeEach(() => {
  stubLayoutApis();
  vi.clearAllMocks();
  resetServer(person);
  signInAs('Owner');
  useAuthStore.setState({ user: { id: 'me', email: 'me@acme.test', organizationName: 'Acme IT' } as never });
  server.people = [userNode('me', 'Olive', { role: OWNER }), userNode('u-1', 'Maya'), userNode('u-2', 'Jerome')];
});

afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

describe('who is offered it', () => {
  it.each([
    ['Owner', true, true],
    ['Admin', true, false],
    ['Owner', false, false],
    // With roles off every permission is allowed: that alone must not offer it.
    ['Admin', false, false],
  ] as const)('%s, roles on: %s', async (who, rolesOn, isOffered) => {
    signInAs(who);
    answerFeatureFlags({ roles: rolesOn, 'roles-customer-scope': rolesOn });
    await openPage(<Menu />);
    expect(document.querySelector('button') !== null).toBe(isOffered);
  });
});

describe('handing the workspace over', () => {
  it('to the person picked: the Owner is told they become an Admin, and what they may do is read again', async () => {
    server.mutations.transferOwnershipModalMutation = ({ newOwnerId }: Variables) => ({
      data: {
        transferOwnership: {
          previousOwner: userNode('me', 'Olive', { role: ADMIN, roles: ['ADMIN'] }),
          newOwner: { ...userNode('u-2', 'Jerome', { role: OWNER, roles: ['OWNER'] }), id: newOwnerId },
        },
      },
    });
    await openDialog();
    expect(dialogText()).toContain('becomes the Owner of Acme IT, and you become an Admin');
    expect(button('Transfer Ownership').disabled).toBe(true);
    await pickOwner('Jerome');
    await press('Transfer Ownership');

    expect(sent('transferOwnershipModalMutation')).toEqual([{ newOwnerId: toGlobalId('User', 'u-2') }]);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Ownership transferred', description: 'Jerome Chen is now the Owner' }),
    );
    expect(invalidated).toHaveBeenCalledWith({ queryKey: ['me'] });
    expect(dialog()).toBeUndefined();
  });

  it('refused: the reason, and the person picked stays', async () => {
    server.mutations.transferOwnershipModalMutation = () => refusal('CONFLICT');
    await openDialog();
    await pickOwner('Maya');
    await press('Transfer Ownership');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Ownership not transferred' }));
    expect(invalidated).not.toHaveBeenCalled();
    expect(dialog()?.querySelector<HTMLInputElement>('input')?.value).toBe('Maya Chen');
    expect(button('Transfer Ownership').disabled).toBe(false);
  });

  it('nobody to hand it to: says so, with no word of deleting the workspace', async () => {
    server.people = [userNode('me', 'Olive', { role: OWNER })];
    await openDialog();
    expect(dialogText()).toContain("You're the only active member of Acme IT");
    expect(dialogText()).toContain('Invite another member first.');
    expect(dialogText()).not.toContain('delete');
    expect(button('Transfer Ownership').disabled).toBe(true);
  });
});
