/**
 * Add Users and the default for new people on the Employees page with roles on (CU-17tkuw6b73z), over the real gates,
 * readers and dialogs: what an invitation is sent with, what stays in the form when an email is refused, and who may
 * change what new people get. Only the server is answered here.
 */

import type { Variables } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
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
  return sessionOf(person);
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
vi.mock('@/lib/api-client', () => ({
  REQUEST_TIMEOUT_MS: 30_000,
  apiClient: { post: async () => (await import('./employees-access.fixtures')).searchCustomers() },
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));

import {
  alertText,
  button,
  choose,
  customers,
  customersRadio,
  dialog,
  dialogText,
  invitationNode,
  openPage,
  openSelect,
  pick,
  pickCustomers,
  press,
  READ_ONLY,
  refusal,
  resetServer,
  row,
  select,
  sent,
  server,
  signIn,
  TECHNICIAN,
  togglePicks,
  type,
} from './employees-access.fixtures';

const DEFAULT = 'Default for new people (Technician, every customer)';
const invited = () => sent('inviteUsersModalMutation').map(({ input }) => input);

/** The backend invites everyone but these, each with this reason, and gives this access. */
const answerInvites = (access: object = {}, refused: Record<string, string> = {}) => {
  server.mutations.inviteUsersModalMutation = ({ input }: Variables) => {
    const emails: string[] = input.emails;
    const taken = emails.filter(email => !refused[email]);
    server.invitations = taken.map((email, index) => invitationNode(`i-${index}`, email, access));
    return {
      data: {
        inviteUsers: {
          invitationEdges: server.invitations.map(node => ({ node })),
          userErrors: emails.flatMap((email, index) =>
            refused[email] ? [{ field: ['emails', `${index}`], message: refused[email] }] : [],
          ),
        },
      },
    };
  };
};
const openForm = async () => {
  await openPage();
  await press('Add Users', document);
};
/** The fields of the form, each with the reason under it. */
const emailRows = () =>
  Array.from(dialog()?.querySelectorAll<HTMLInputElement>('input[type="email"]') ?? []).map(input => [
    input.value,
    document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent ?? '',
  ]);

beforeEach(() => {
  stubLayoutApis();
  vi.clearAllMocks();
  resetServer(person);
});

afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
  window.localStorage.clear();
});

describe('inviting people', () => {
  it('with the default: no access is named, and the toast names what the backend gave', async () => {
    answerInvites({ role: READ_ONLY });
    await openForm();
    expect(select('Role')?.textContent).toBe(DEFAULT);
    expect(customersRadio('Every customer')).toBeUndefined();
    expect(button('Send Invites').disabled).toBe(true);

    await type('Email 1', ' jordan@acme.test ');
    await press('Send Invites');
    expect(invited()).toEqual([{ emails: ['jordan@acme.test'] }]);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Invites sent', description: '1 user invited as Read-only' }),
    );
    expect(dialog()).toBeUndefined();
    // The page shows the invitation that went out.
    expect(row('jordan@acme.test').textContent).toContain('Read-only');
  });

  it('a Technician for three customers: everyone gets them, and the pending invitations show them', async () => {
    const three = ['org-raw-acme', 'org-raw-globex', 'org-raw-initech'];
    answerInvites({ customers: customers(three) });
    await openForm();
    await type('Email 1', 'jordan@acme.test');
    await press('Add More Users');
    await type('Email 2', 'kai@acme.test');
    // An empty row is nobody.
    await press('Add More Users');
    await pick('Role', 'Technician');
    await pickCustomers('Selected customers');
    await togglePicks('Acme', 'Globex', 'Initech');
    await press('Send Invites');

    expect(invited()).toEqual([
      {
        emails: ['jordan@acme.test', 'kai@acme.test'],
        access: {
          roleId: 'TECHNICIAN',
          customers: { all: false, ids: three.map(id => toGlobalId('Organization', id)) },
        },
      },
    ]);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: '2 users invited as Technician' }));
    expect(row('kai@acme.test').textContent).toContain('Technician3 customersAcme, Globex, Initech');
  });

  it('an email with a typo never leaves the form', async () => {
    await openForm();
    await type('Email 1', 'jordan@acme');
    await press('Send Invites');
    expect(invited()).toEqual([]);
    expect(emailRows()).toEqual([['jordan@acme', 'Enter an email address']]);
  });

  it('a refused email stays with its reason under it, and the ones that went out leave the form', async () => {
    answerInvites({}, { 'kai@acme.test': 'Already a member' });
    await openForm();
    await type('Email 1', 'jordan@acme.test');
    await press('Add More Users');
    await type('Email 2', 'kai@acme.test');
    await press('Send Invites');

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: '1 of 2 invites sent' }));
    expect(emailRows()).toEqual([['kai@acme.test', 'Already a member']]);
    // Sent again after the reason is gone: only the one that stayed.
    answerInvites();
    await press('Send Invites');
    expect(invited().at(-1)).toEqual({ emails: ['kai@acme.test'] });
    expect(dialog()).toBeUndefined();
  });

  it('the grant is refused: the reason, and what was entered stays', async () => {
    server.mutations.inviteUsersModalMutation = () => refusal('GRANT_NOT_ALLOWED', { reason: 'ROLE_ABOVE_YOURS' });
    await openForm();
    await type('Email 1', 'jordan@acme.test');
    await pick('Role', 'Admin');
    server.grantable = { roles: [TECHNICIAN], customers: 'all' };
    await press('Send Invites');
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Invite failed', description: 'This role allows more than your own' }),
    );
    expect(emailRows()).toEqual([['jordan@acme.test', '']]);
    expect(alertText()).toBe('You cannot give the role Admin: pick another');
    expect(button('Send Invites').disabled).toBe(true);
  });

  it('a person limited to some customers cannot give the default: they pick a role, with their own customers', async () => {
    server.grantable = { roles: [TECHNICIAN], customers: ['org-raw-acme'] };
    answerInvites({ customers: customers(['org-raw-acme']) });
    await openForm();
    await type('Email 1', 'jordan@acme.test');
    expect(dialogText()).toContain('You cannot give the default (Technician, every customer): pick a role.');
    expect(button('Send Invites').disabled).toBe(true);
    expect(await openSelect('Role')).toEqual([`${DEFAULT} (disabled)`, 'Technician']);
    await pick('Role', 'Technician');
    await press('Send Invites');
    expect(invited()).toEqual([
      {
        emails: ['jordan@acme.test'],
        access: { roleId: 'TECHNICIAN', customers: { all: false, ids: [toGlobalId('Organization', 'org-raw-acme')] } },
      },
    ]);
  });

  it('the roles cannot be read: said so, and the default can still be sent', async () => {
    server.grantable = null;
    answerInvites();
    await openForm();
    expect(alertText()).toContain("Couldn't load the roles you can give.");
    await type('Email 1', 'jordan@acme.test');
    await press('Send Invites');
    expect(invited()).toEqual([{ emails: ['jordan@acme.test'] }]);
  });

  it('until roles are on in the backend, the default is Admin and says so', async () => {
    server.defaultAccess = { preset: 'TECHNICIAN_ALL_CUSTOMERS', applies: false };
    await openForm();
    expect(select('Role')?.textContent).toBe('Default for new people (Admin, every customer)');
  });

  it('the customer scope off: a role alone', async () => {
    answerFeatureFlags({ roles: true, 'roles-customer-scope': false, 'data-table-grid': true });
    answerInvites();
    await openForm();
    await type('Email 1', 'jordan@acme.test');
    await pick('Role', 'Technician');
    expect(customersRadio('Every customer')).toBeUndefined();
    await press('Send Invites');
    expect(invited()).toEqual([{ emails: ['jordan@acme.test'], access: { roleId: 'TECHNICIAN' } }]);
  });
});

describe('the pending invitations', () => {
  const openInvitations = async () => {
    window.history.replaceState(null, '', '/settings/employees?tab=invitations');
    await openPage();
  };

  it('show the role and customers each will get, and a role deleted since as deleted', async () => {
    server.invitations = [
      invitationNode('i-1', 'jordan@acme.test', { customers: customers(['org-raw-globex']) }),
      invitationNode('i-2', 'kai@acme.test', { role: null, customers: customers([]) }),
    ];
    await openInvitations();
    expect(row('jordan@acme.test').textContent).toContain('TechnicianGlobex');
    expect(row('kai@acme.test').textContent).toContain('Deleted roleNo customers');
  });

  it('are not edited: revoking says how to give other access', async () => {
    server.invitations = [invitationNode('i-1', 'jordan@acme.test')];
    await openInvitations();
    await choose('jordan@acme.test', 'Revoke');
    expect(document.querySelector('[role="alertdialog"], [role="dialog"]')?.textContent).toContain(
      'To give them another role or other customers, invite them again.',
    );
  });
});

describe('the default for new people', () => {
  const card = () => document.querySelector<HTMLElement>('section[aria-label="Default for new people"]');
  const saved = () => sent('defaultAccessCardMutation').map(({ input }) => input);
  const LABEL = 'Default for new people';

  beforeEach(() => {
    server.mutations.defaultAccessCardMutation = ({ input }: Variables) => ({
      data: { setDefaultAccess: { preset: input.preset, applies: true } },
    });
  });

  it('is changed from the card, and Add Users then starts from it', async () => {
    await openPage();
    expect(button('Save', card() ?? document).disabled).toBe(true);
    expect(await openSelect(LABEL)).toEqual([
      'Admin, every customer',
      'Technician, every customer',
      'Technician, no customers',
      'Read-only, every customer',
    ]);
    await pick(LABEL, 'Read-only, every customer');
    await press('Save', card() ?? document);
    expect(saved()).toEqual([{ preset: 'READ_ONLY_ALL_CUSTOMERS' }]);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Default for new people saved', description: 'Read-only, every customer' }),
    );
    expect(select(LABEL)?.textContent).toBe('Read-only, every customer');
    expect(button('Save', card() ?? document).disabled).toBe(true);
  });

  it('refused: the reason, and the pick stays', async () => {
    server.mutations.defaultAccessCardMutation = () => refusal('GRANT_NOT_ALLOWED', { reason: 'ROLE_ABOVE_YOURS' });
    await openPage();
    await pick(LABEL, 'Admin, every customer');
    await press('Save', card() ?? document);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Default not saved', description: 'This role allows more than your own' }),
    );
    expect(select(LABEL)?.textContent).toBe('Admin, every customer');
    expect(button('Save', card() ?? document).disabled).toBe(false);
  });

  it('refused because their own access changed: it is read again, and the pick stays but cannot be saved', async () => {
    server.mutations.defaultAccessCardMutation = () => {
      server.grantable = { roles: [TECHNICIAN], customers: 'all' };
      return refusal('GRANT_NOT_ALLOWED', { reason: 'ROLE_ABOVE_YOURS' });
    };
    await openPage();
    await pick(LABEL, 'Admin, every customer');
    await press('Save', card() ?? document);
    expect(sent('useGrantableAccessQuery')).toHaveLength(2);
    expect(card()?.textContent).toContain('You cannot pick a default wider than your own access.');
    expect(select(LABEL)?.textContent).toBe('Admin, every customer');
    expect(button('Save', card() ?? document).disabled).toBe(true);
    await pick(LABEL, 'Technician, no customers');
    expect(button('Save', card() ?? document).disabled).toBe(false);
  });

  it('a person who only sees users reads it, and is told why they cannot change it', async () => {
    signIn('USERS_AND_ROLES_MANAGE');
    await openPage();
    expect(select(LABEL)?.textContent).toBe('Technician, every customer');
    expect(select(LABEL)?.disabled).toBe(true);
    expect(button('Save', card() ?? document).disabled).toBe(true);
    expect(sent('useGrantableAccessQuery')).toEqual([]);
  });

  it('nothing wider than their own access can be picked', async () => {
    server.grantable = { roles: [TECHNICIAN], customers: 'all' };
    await openPage();
    expect(card()?.textContent).toContain('You cannot pick a default wider than your own access.');
    expect(await openSelect(LABEL)).toEqual([
      'Admin, every customer (disabled)',
      'Technician, every customer',
      'Technician, no customers',
      'Read-only, every customer (disabled)',
    ]);
  });

  it('says when it is not used yet', async () => {
    server.defaultAccess = { preset: 'TECHNICIAN_ALL_CUSTOMERS', applies: false };
    await openPage();
    expect(card()?.textContent).toContain('Not used yet: until roles are on, new people become Admins.');
  });

  it('the customer scope off: "no customers" is not offered, and still named where it is saved', async () => {
    answerFeatureFlags({ roles: true, 'roles-customer-scope': false, 'data-table-grid': true });
    await openPage();
    expect(await openSelect(LABEL)).not.toContain('Technician, no customers');
    unmountAll();
    document.body.innerHTML = '';

    server.defaultAccess = { preset: 'TECHNICIAN_NO_CUSTOMERS', applies: true };
    await openPage();
    expect(select(LABEL)?.textContent).toBe('Technician, no customers');
  });

  it('cannot be read: the card says so alone, the list stays', async () => {
    server.defaultAccess = null;
    server.people = [];
    await openPage();
    expect(document.body.textContent).toContain("Couldn't load the default for new people.");
    expect(document.body.textContent).toContain('Users');
    expect(sent('usersListTableQuery')).toHaveLength(1);
    server.defaultAccess = { preset: 'ADMIN_ALL_CUSTOMERS', applies: true };
    await press('Try Again', document);
    expect(select(LABEL)?.textContent).toBe('Admin, every customer');
  });
});
