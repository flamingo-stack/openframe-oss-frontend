import {
  crumbClick,
  type ColumnCrumbs,
  PageTrailSlot,
  useColumnCrumbs,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { act, Component, type MouseEvent, type ReactNode, useEffect } from 'react';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, type GraphQLResponse, Network, RecordSource, Store, type Variables } from 'relay-runtime';
import { useAuthStore } from '@/app/(auth)/auth/stores';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import type { AccessLevel } from '@/generated/schema-enums';
import { nameRefusedPermissions, type Permission } from '@/lib/access';
import { useRoleDraftStore } from '../hooks/role-draft-store';
import type { HolderCounts } from '../utils/role-words';
import { RolesView } from './roles-view';

/**
 * The Roles page over the real gates, readers and dialogs and a real Relay store: only the server is answered here, by a
 * small copy of the backend's rules (versions, the hidden area, who holds a role). A test file mocks `react-relay`
 * (`withArtifacts`), the session (`sessionOf(person)`), the toasts and `next/navigation` itself: mocks are hoisted per
 * file. `?role=` is the window's own address: without Next's router the core lib's `useApiParams` reads and writes that.
 */

/** The catalogue on a few areas: Monitoring at Manage needs Devices, Unattended access needs Remote sessions, those Devices. */
const AREAS = {
  DEVICES_AND_REMOTE: ['DEVICES', 'REMOTE_SESSIONS', 'UNATTENDED_ACCESS'],
  AUTOMATION: ['MONITORING'],
  COMPANY: ['AUDIT_LOG', 'BILLING'],
};
const ALL_AREAS = Object.values(AREAS).flat();
const LEVELS: Partial<Record<string, AccessLevel[]>> = {
  UNATTENDED_ACCESS: ['NONE', 'MANAGE'],
  AUDIT_LOG: ['NONE', 'VIEW'],
};
const needs = (area: string, level: AccessLevel, requiredArea: string, requiredLevel: AccessLevel) => ({
  area,
  level,
  requiredArea,
  requiredLevel,
});
/** `showsAuditLog`: the backend no longer keeps the Audit log out of the editor; it has no Manage there. */
const catalogue = (showsAuditLog: boolean) => ({
  groups: Object.entries(AREAS).map(([group, areas]) => ({
    group,
    areas: areas.map(area => ({
      area,
      levels: LEVELS[area] ?? ['NONE', 'VIEW', 'MANAGE'],
      hiddenInEditor: area === 'AUDIT_LOG' && !showsAuditLog,
    })),
  })),
  dependencies: [
    needs('MONITORING', 'MANAGE', 'DEVICES', 'VIEW'),
    needs('REMOTE_SESSIONS', 'VIEW', 'DEVICES', 'VIEW'),
    needs('UNATTENDED_ACCESS', 'MANAGE', 'REMOTE_SESSIONS', 'MANAGE'),
  ],
});

type LevelsByArea = Partial<Record<string, AccessLevel>>;
const everyArea = (levels: LevelsByArea) => ALL_AREAS.map(area => ({ area, level: levels[area] ?? 'NONE' }));
const all = (level: AccessLevel) => everyArea(Object.fromEntries(ALL_AREAS.map(area => [area, level])));

const NOBODY: HolderCounts = { users: 0, invitations: 0, apiKeys: 0 };
const role = (id: string, name: string, over: object = {}) => ({
  __typename: 'Role',
  id,
  name,
  description: null as string | null,
  builtIn: true,
  locked: false,
  template: null as string | null,
  levels: all('NONE'),
  version: null as number | null,
  holders: NOBODY,
  ...over,
});
export type ServerRole = ReturnType<typeof role>;

/** A custom role made from Technician; nobody holds it. */
export const customRole = (id: string, name: string, over: object = {}): ServerRole =>
  role(id, name, {
    builtIn: false,
    template: 'TECHNICIAN',
    version: 3,
    levels: everyArea({ DEVICES: 'MANAGE', REMOTE_SESSIONS: 'MANAGE', MONITORING: 'VIEW', AUDIT_LOG: 'VIEW' }),
    ...over,
  });

const newServer = () => ({
  roles: [
    role('OWNER', 'Owner', { locked: true, levels: all('MANAGE'), holders: { ...NOBODY, users: 1 } }),
    role('ADMIN', 'Admin', { locked: true, levels: all('MANAGE') }),
    role('TECHNICIAN', 'Technician', {
      description: 'Works on devices',
      levels: everyArea({
        DEVICES: 'MANAGE',
        REMOTE_SESSIONS: 'MANAGE',
        UNATTENDED_ACCESS: 'MANAGE',
        MONITORING: 'MANAGE',
      }),
      holders: { users: 2, invitations: 1, apiKeys: 1 },
    }),
    customRole('r-night', 'Night shift', { description: 'On call at night' }),
  ] as ServerRole[],
  showsAuditLog: false,
  /** What the person may give, by id; null: every role but Owner. */
  grantable: null as string[] | null,
  /** The next read, or every one until it is turned off, fails. */
  readFails: false,
  /** Refuses the next mutation. */
  refuse: null as GraphQLResponse | null,
  /** What the next mutation's answer waits for. */
  holdUntil: null as Promise<void> | null,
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

/** Changes a role on the server: someone else did. */
export function changeRole(id: string, over: Partial<ServerRole>): void {
  server.roles = server.roles.map(r => (r.id === id ? { ...r, ...over } : r));
}
/** Someone else saves one level of a role. */
export function saveElsewhere(id: string, area: string, level: AccessLevel): void {
  const saved = server.roles.find(r => r.id === id);
  if (!saved) throw new Error(`no role "${id}"`);
  changeRole(id, {
    version: (saved.version ?? 0) + 1,
    levels: saved.levels.map(own => (own.area === area ? { area, level } : own)),
  });
}

const answers: Record<string, (variables: Variables) => GraphQLResponse> = {
  useRolesQuery: ({ manage }) => {
    if (server.readFails) return refusal('INTERNAL_ERROR');
    const given = server.roles.filter(r => (server.grantable ? server.grantable.includes(r.id) : r.id !== 'OWNER'));
    return {
      data: {
        accessCatalogue: catalogue(server.showsAuditLog),
        roles: server.roles,
        ...(manage && { grantableRoles: given }),
      },
    };
  },
  useSaveRoleMutation: ({ input }) => {
    const saved = server.roles.find(r => r.id === input.id);
    if (!saved) return refusal('ROLE_NOT_FOUND');
    if (saved.version !== input.version) return refusal('VERSION_CONFLICT');
    changeRole(saved.id, {
      name: input.name ?? saved.name,
      description: input.description ?? saved.description,
      levels: input.levels,
      version: (saved.version ?? 0) + 1,
    });
    return { data: { updateRole: { role: server.roles.find(r => r.id === input.id) } } };
  },
  newRoleFormMutation: ({ input }) => {
    const levels = everyArea(
      Object.fromEntries(input.levels.map(({ area, level }: { area: string; level: AccessLevel }) => [area, level])),
    );
    const made = customRole('r-new', input.name, { ...input, levels, version: 0 });
    server.roles = [...server.roles, made];
    return { data: { createRole: { role: made } } };
  },
  deleteRoleDialogMutation: ({ input }) => {
    server.roles = server.roles.filter(r => r.id !== input.id);
    return { data: { deleteRole: { deletedRoleId: input.id } } };
  },
};

const network = Network.create(async (operation, variables): Promise<GraphQLResponse> => {
  server.asked.push([operation.name, variables]);
  if (operation.operationKind === 'mutation') await server.holdUntil;
  if (operation.operationKind === 'mutation' && server.refuse) {
    const refused = server.refuse;
    server.refuse = null;
    return refused;
  }
  return answers[operation.name](variables);
});

/** The variables an operation was asked with, each time. */
export const sent = (name: string) =>
  server.asked.filter(([asked]) => asked === name).map(([, variables]) => variables);
export const lastSave = () => sent('useSaveRoleMutation').at(-1)?.input;

/** Starts a test over: roles on, an Admin signed in as `me`, no edits. */
export function resetServer(person: TestPerson): void {
  Object.assign(server, newServer());
  goTo('/settings/roles');
  Element.prototype.scrollIntoView ??= () => undefined;
  answerFeatureFlags({ roles: true });
  signIn(person);
  useRoleDraftStore.getState().setDraft(null);
}

export function signIn(person: TestPerson, roleId = 'ADMIN', ...without: Permission[]): void {
  Object.assign(person, { me: { ...everythingBut(...without), role: { id: roleId } } });
  useAuthStore.setState({ user: { id: 'me', email: 'me@acme.test' } as never });
}

/** The browser goes to an address: a link, or Back. */
export function goTo(href: string): void {
  window.history.replaceState(null, '', href);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export const settle = (ms = 10) =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });

class Caught extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null };
  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }
  render() {
    return this.state.message ?? this.props.children;
  }
}

/** What a breadcrumb asks the page before it leaves, as the header reads it. */
const header: { crumbs: ColumnCrumbs | null } = { crumbs: null };
function LeaveProbe() {
  const crumbs = useColumnCrumbs();
  useEffect(() => {
    header.crumbs = crumbs;
  });
  return null;
}
/** Clicks a breadcrumb: whether the page lets the user go (a promise while it asks). */
export async function leaveByBreadcrumb(): Promise<{ answer: unknown }> {
  let answer: unknown;
  await act(async () => {
    answer = header.crumbs?.onLeave?.('/settings');
  });
  return { answer };
}

/** The page's own part of the breadcrumbs: its levels, then its name. */
export const trail = () => [...(header.crumbs?.parents ?? []).map(({ label }) => label), header.crumbs?.title];
/** Clicks the level above an open role on a narrow page, by the breadcrumbs' own rule. */
export async function openRoleList(): Promise<void> {
  const [list] = header.crumbs?.parents ?? [];
  const event = { preventDefault: () => undefined } as MouseEvent<HTMLAnchorElement>;
  await act(async () =>
    crumbClick(list.href, { push: () => undefined, onLeave: header.crumbs?.onLeave, onClick: list.onClick })(event),
  );
}

/** Opens the page, at a role when `id` names one. */
export async function openPage(id?: string) {
  if (id) goTo(`?role=${id}`);
  const environment = new Environment({ network, store: new Store(new RecordSource()) });
  const { container } = mount(
    <RelayEnvironmentProvider environment={environment}>
      <Caught>
        <PageTrailSlot>
          <LeaveProbe />
          <RolesView />
        </PageTrailSlot>
      </Caught>
    </RelayEnvironmentProvider>,
  );
  await settle();
  return container;
}

export const dialog = () => document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]');

export function button(label: string, scope: ParentNode = dialog() ?? document): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll('button')).find(b => b.textContent?.trim() === label);
  if (!found) throw new Error(`no button "${label}"`);
  return found;
}
export async function press(target: string | HTMLElement, scope?: ParentNode) {
  await act(async () => (typeof target === 'string' ? button(target, scope) : target).click());
  await settle();
}

/** The cards of the list, by the role's name. */
export const roleCard = (name: string) => {
  const cards = Array.from(document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Roles"] button'));
  const found = cards.find(card => card.textContent?.startsWith(name));
  if (!found) throw new Error(`no role "${name}"`);
  return found;
};
/** The role in the editor. */
export const openedRole = () => document.querySelector('h2')?.textContent;

const levelButtons = (area: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${area}"] button`));
export const levelOn = (area: string) =>
  levelButtons(area).find(b => b.getAttribute('aria-pressed') === 'true')?.textContent;
/** The levels one may pick on an area. */
export const openLevels = (area: string) =>
  levelButtons(area)
    .filter(b => !b.disabled)
    .map(b => b.textContent);
export async function pickLevel(area: string, level: string) {
  const found = levelButtons(area).find(b => b.textContent === level);
  if (!found) throw new Error(`no level "${level}" on "${area}"`);
  await press(found);
}

/** The bar of unsaved changes: its lines; null without any. */
export const unsaved = () => {
  const items = document.querySelectorAll('section[aria-label="Unsaved changes"] li');
  return items.length > 0 ? Array.from(items, item => item.textContent) : null;
};

/** A field of the dialog, or of the editor, by its label. */
export function field(label: string): HTMLInputElement | HTMLTextAreaElement {
  const labels = Array.from((dialog() ?? document).querySelectorAll('label'));
  const id = labels.find(l => l.textContent === label)?.htmlFor;
  const found = id && document.getElementById(id);
  if (!found) throw new Error(`no field "${label}"`);
  return found as HTMLInputElement;
}
export async function type(label: string, value: string) {
  const input = field(label);
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
