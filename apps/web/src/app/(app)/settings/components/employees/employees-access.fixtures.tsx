import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactElement } from 'react';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, type GraphQLResponse, Network, RecordSource, Store, type Variables } from 'relay-runtime';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { nameRefusedPermissions, type Permission } from '@/lib/access';
import { decodeGlobalId, toGlobalId } from '@/lib/relay-id';
import { CompanyAndUsersTab } from '../tabs/company-and-users';

/**
 * The Employees page, and an employee's, with roles on, over the real gates, readers and dialogs and a real Relay store:
 * only the server is answered here. A test file mocks `react-relay` (`withArtifacts`), the session (`sessionOf(person)`), the toasts, the
 * router and `apiClient` (the customers search) itself: mocks are hoisted per file. The session's mock never imports this
 * file: the page below waits for that mock, so the import would wait for itself.
 */

/** Whoever `sessionOf` answers with in the running test file (`resetServer`). */
let person: TestPerson = { me: null };

export const ADMIN = { __typename: 'Role', id: 'ADMIN', name: 'Admin', description: 'Everything', locked: true };
export const TECHNICIAN = {
  __typename: 'Role',
  id: 'TECHNICIAN',
  name: 'Technician',
  description: 'Works on devices and tickets',
  locked: false,
};
export const NIGHT_SHIFT = {
  __typename: 'Role',
  id: '6900aa11bb22cc33dd44ee55',
  name: 'Night shift',
  description: null,
  locked: false,
};
export const READ_ONLY = {
  __typename: 'Role',
  id: 'READ_ONLY',
  name: 'Read-only',
  description: 'Sees everything, changes nothing',
  locked: false,
};
type TestRole = typeof ADMIN | typeof NIGHT_SHIFT;

export const CUSTOMERS: Record<string, string> = {
  'org-raw-acme': 'Acme',
  'org-raw-globex': 'Globex',
  'org-raw-initech': 'Initech',
};
export const customerRef = (id: string) => ({ id: toGlobalId('Organization', id), name: CUSTOMERS[id] });
/** Someone's customers as the backend sends them: every one, or these. */
export const customers = (ids: string[] | 'all') => ({
  all: ids === 'all',
  items: ids === 'all' ? [] : ids.map(customerRef),
});

export const userNode = (id: string, firstName: string, over: object = {}) => ({
  __typename: 'User',
  id: toGlobalId('User', id),
  firstName,
  lastName: 'Chen',
  email: `${firstName.toLowerCase()}@acme.test`,
  status: 'ACTIVE',
  image: null,
  roles: [],
  createdAt: '2026-03-14T09:00:00Z',
  role: TECHNICIAN as TestRole | null,
  customers: customers('all') as ReturnType<typeof customers> | null,
  canEdit: true,
  canRemove: true,
  reason: null as string | null,
  ...over,
});
export type UserNode = ReturnType<typeof userNode>;

export const invitationNode = (id: string, email: string, over: object = {}) => ({
  __typename: 'Invitation',
  id: toGlobalId('Invitation', id),
  email,
  status: 'PENDING',
  roles: [],
  role: TECHNICIAN as TestRole | null,
  customers: customers('all'),
  ...over,
});

const newServer = () => ({
  people: [] as UserNode[],
  invitations: [] as ReturnType<typeof invitationNode>[],
  /** What the signed-in person may give; null refuses the read. */
  grantable: { roles: [ADMIN, TECHNICIAN, READ_ONLY, NIGHT_SHIFT], customers: 'all' } as {
    roles: TestRole[];
    customers: string[] | 'all';
  } | null,
  /** null refuses the read. */
  defaultAccess: { preset: 'TECHNICIAN_ALL_CUSTOMERS', applies: true } as { preset: string; applies: boolean } | null,
  /** The answer of the next mutation, by its name. */
  mutations: {} as Record<string, (variables: Variables) => GraphQLResponse>,
  /** Every operation asked for, in order. */
  asked: [] as [name: string, variables: Variables][],
});
export const server = newServer();

/** A refusal as the app's network layer hands it to Relay: the reason already in the UI's words. */
export function refusal(code: string, extensions: object = {}): GraphQLResponse {
  const errors = [{ message: `${code} from the backend`, extensions: { code, ...extensions } }];
  nameRefusedPermissions(errors);
  return { data: null, errors } as unknown as GraphQLResponse;
}

const connection = <Node,>(nodes: Node[]) => ({
  filteredCount: nodes.length,
  edges: nodes.map((node, index) => ({ cursor: `c-${index}`, node })),
  pageInfo: { startCursor: 'c-0', endCursor: 'c-0', hasNextPage: false, hasPreviousPage: false },
});

const network = Network.create(async (operation, variables): Promise<GraphQLResponse> => {
  server.asked.push([operation.name, variables]);
  const mutation = server.mutations[operation.name];
  if (mutation) return mutation(variables);
  switch (operation.name) {
    case 'usersListTableQuery':
      return { data: { users: connection(server.people), userFilters: { statuses: [], roles: [] } } };
    case 'invitationsListTableQuery':
      return { data: { invitations: connection(server.invitations), invitationFilters: { statuses: [], roles: [] } } };
    // One person's page: the first.
    case 'employeeDetailsContentQuery':
      return { data: { node: server.people[0] ?? null } };
    case 'newOwnerCandidatesQuery': {
      const others = connection(server.people.filter(({ id }) => id !== variables.self));
      return { data: { others, candidates: others } };
    }
    case 'useGrantableAccessQuery': {
      if (!server.grantable) return refusal('INTERNAL_ERROR');
      const { roles, customers: own } = server.grantable;
      return { data: { grantableRoles: roles, grantableCustomers: customers(own) } };
    }
    case 'useDefaultAccessQuery':
    case 'defaultAccessCardQuery':
      return server.defaultAccess ? { data: { defaultAccess: server.defaultAccess } } : refusal('INTERNAL_ERROR');
    default: {
      // The names of picked customers.
      const nodes = ((variables.ids ?? []) as string[]).map(id => {
        const organizationId = decodeGlobalId(id)?.rawId ?? '';
        return { __typename: 'Organization', id, organizationId, name: CUSTOMERS[organizationId], image: null };
      });
      return { data: { nodes } };
    }
  }
});

/** `apiClient.post` of the customers search. */
export const searchCustomers = async () => ({
  ok: true,
  status: 200,
  data: {
    data: {
      organizations: {
        edges: Object.entries(CUSTOMERS).map(([organizationId, name]) => ({ node: { organizationId, name } })),
      },
    },
  },
});

/** The variables an operation was asked with, each time. */
export const sent = (name: string) =>
  server.asked.filter(([asked]) => asked === name).map(([, variables]) => variables);

/** Starts a test over: roles and the customer scope on, an Admin with every customer signed in as `me`. */
export function resetServer(signedIn: TestPerson) {
  person = signedIn;
  Object.assign(server, newServer());
  // An invitation sent opens its tab in the URL.
  window.history.replaceState(null, '', '/settings/employees');
  Element.prototype.scrollIntoView ??= () => undefined;
  Element.prototype.hasPointerCapture ??= () => false;
  answerFeatureFlags({ roles: true, 'roles-customer-scope': true, 'data-table-grid': true });
  signIn();
}

export function signIn(...without: Permission[]) {
  person.me = everythingBut(...without);
  useAuthStore.setState({ user: { id: 'me', email: 'me@acme.test' } as never });
}

export const settle = (ms = 20) =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });

export async function openPage(page: ReactElement = <CompanyAndUsersTab />) {
  const environment = new Environment({ network, store: new Store(new RecordSource()) });
  mount(
    <RelayEnvironmentProvider environment={environment}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        {page}
      </QueryClientProvider>
    </RelayEnvironmentProvider>,
  );
  await settle();
}

/** The dialog on top; a picker's open list is a `dialog` of its own, inside the popper's wrapper. */
export const dialog = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]'))
    .filter(element => !element.closest('[data-radix-popper-content-wrapper]'))
    .at(-1);
export const dialogText = () => dialog()?.textContent ?? '';
export const alertText = () => dialog()?.querySelector('[role="alert"]')?.textContent;

export const button = (label: string, scope: ParentNode = dialog() ?? document) => {
  const found = Array.from(scope.querySelectorAll('button')).find(b => b.textContent?.trim() === label);
  if (!found) throw new Error(`no button "${label}"`);
  return found;
};
export async function press(label: string, scope?: ParentNode) {
  await act(async () => button(label, scope).click());
  await settle();
}

/** The table's row of a person or an invitation, by a text in it. */
export function row(text: string): HTMLElement {
  const cells = Array.from(document.querySelectorAll<HTMLElement>('[data-grid-body] [data-grid-col]'));
  const found = cells.find(cell => cell.textContent?.includes(text))?.parentElement;
  if (!found) throw new Error(`no row "${text}"`);
  return found;
}

const menuItems = () => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
/** Opens a row's menu: its rows, as each reads, with whether it is disabled. */
export async function openMenu(text: string): Promise<[label: string, disabled: boolean][]> {
  const trigger = row(text).querySelector<HTMLButtonElement>('button[aria-label="More actions"]');
  await act(async () => {
    trigger?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
  });
  return menuItems().map(item => [item.textContent ?? '', item.getAttribute('aria-disabled') === 'true']);
}
export async function choose(text: string, label: string) {
  await openMenu(text);
  const item = menuItems().find(i => i.textContent === label);
  if (!item) throw new Error(`no menu item "${label}"`);
  await act(async () => item.click());
  await settle();
}

const options = () => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
export const select = (name: string) =>
  (dialog() ?? document).querySelector<HTMLButtonElement>(`button[role="combobox"][aria-label="${name}"]`);
/** Opens a Select by its name: what it offers, a disabled option marked. */
export async function openSelect(name: string) {
  const trigger = select(name);
  await act(async () => {
    trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  });
  return options().map(o => `${o.textContent}${o.getAttribute('aria-disabled') === 'true' ? ' (disabled)' : ''}`);
}
export async function pick(name: string, label: string) {
  await openSelect(name);
  const option = options().find(o => o.textContent === label);
  if (!option) throw new Error(`no option "${label}"`);
  await act(async () => option.click());
  await settle();
}

/** The two radios of the customers field, by label. */
export const customersRadio = (label: string) =>
  Array.from(dialog()?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? []).find(radio =>
    radio.closest('label, div')?.textContent?.includes(label),
  );
export async function pickCustomers(label: 'Every customer' | 'Selected customers') {
  await act(async () => customersRadio(label)?.click());
  await settle();
}
/** Opens the customers picker and turns these on or off. */
export async function togglePicks(...names: string[]) {
  for (const name of names) {
    await act(async () => dialog()?.querySelector<HTMLInputElement>('input[aria-label="Selected customers"]')?.focus());
    await settle();
    const option = options().find(o => o.textContent?.includes(name));
    if (!option) throw new Error(`no customer "${name}"`);
    await act(async () => option.click());
    await settle();
  }
}

export async function type(label: string, value: string) {
  const input = dialog()?.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!input) throw new Error(`no field "${label}"`);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
