import type { HeldPermissions } from '@/app/hooks/use-permission-gate';
import type { AccessLevel } from '@/generated/schema-enums';
import { areaLabel, needsPermissionReason } from '@/lib/access';
import { listText } from '@/lib/list-text';
import { type Levels, levelOf, reaches } from './level-rules';
import type { RoleRecord } from './role-record';
import { heldReason } from './role-words';

/** The backend's limit (`RoleService`). */
export const CUSTOM_ROLES_MAX = 50;

/** The signed-in person, as far as the Roles page asks: what they may change and give. The backend decides. */
export interface Editor {
  /** Users and roles Manage. */
  canManage: boolean;
  /** The role they hold, by id. */
  ownRoleId: string | null;
  /** Their own level per area (`ownLevels`): the highest they may give. */
  ownLevels: Levels;
  /** The roles they may give, by id: none above their own. Null without Manage, who may give none. */
  grantable: ReadonlySet<string> | null;
}

/** The person's level per area, from what `/me` permits them: Manage comes with View there. */
export function ownLevels(areas: readonly string[], held: ReadonlySet<string>): Levels {
  return Object.fromEntries(
    areas.map((area): [string, AccessLevel] => [
      area,
      held.has(`${area}_MANAGE`) ? 'MANAGE' : held.has(`${area}_VIEW`) ? 'VIEW' : 'NONE',
    ]),
  );
}

/** The signed-in person over the areas of the catalogue; `held`: what `/me` permits them (`useHeldPermissions`). */
export function editorOf(areas: readonly string[], held: HeldPermissions, rest: Omit<Editor, 'ownLevels'>): Editor {
  return { ...rest, ownLevels: ownLevels(areas, typeof held === 'string' ? new Set() : held) };
}

const BUILT_IN_OWNER = 'OWNER';

/** The Owner's role is never given, so there is no copying it either: the button is not drawn. */
export function isOwnerRole(role: RoleRecord): boolean {
  return role.id === BUILT_IN_OWNER;
}

const NEEDS_MANAGE = needsPermissionReason('USERS_AND_ROLES_MANAGE');

/** "This role allows more than your own: Billing and Audit log" */
function aboveOwnReason(role: RoleRecord, editor: Editor): string {
  const above = Object.keys(role.levels).filter(
    area => !reaches(levelOf(editor.ownLevels, area), levelOf(role.levels, area)),
  );
  return above.length > 0
    ? `This role allows more than your own on ${listText(above.map(areaLabel))}`
    : 'This role allows more than your own';
}

/** Why the person may not give, copy, change or delete the role; undefined when they may. */
function grantProblem(role: RoleRecord, editor: Editor): string | undefined {
  if (!editor.canManage) return NEEDS_MANAGE;
  return editor.grantable?.has(role.id) ? undefined : aboveOwnReason(role, editor);
}

/** The tenant has no room for another custom role: how many there are, and what to do. Null while there is. */
export function limitReached(roles: readonly RoleRecord[]): { title: string; description: string } | null {
  const custom = roles.filter(role => !role.builtIn).length;
  if (custom < CUSTOM_ROLES_MAX) return null;
  return {
    title: `${custom} of ${CUSTOM_ROLES_MAX} custom roles`,
    description: `A tenant can have up to ${CUSTOM_ROLES_MAX} custom roles. Delete one that nobody holds to add another.`,
  };
}

/** Why a role cannot be made; undefined when it can. */
export function createProblem(roles: readonly RoleRecord[], editor: Editor): string | undefined {
  return editor.canManage ? limitReached(roles)?.description : NEEDS_MANAGE;
}

/** Why the role cannot be edited; undefined when it can. */
export function editProblem(role: RoleRecord, editor: Editor): string | undefined {
  if (role.locked) return `${role.name} always has every level, so it cannot be edited`;
  if (!editor.canManage) return 'You can see roles but not change them: that needs Manage on Users and roles';
  if (role.id === editor.ownRoleId) return 'This is your own role: someone above you edits it';
  return grantProblem(role, editor);
}

/** Why the role cannot be copied; undefined when it can. */
export function duplicateProblem(role: RoleRecord, roles: readonly RoleRecord[], editor: Editor): string | undefined {
  return createProblem(roles, editor) ?? grantProblem(role, editor);
}

/** Why a custom role cannot be deleted; undefined when it can. */
export function deleteProblem(role: RoleRecord, editor: Editor): string | undefined {
  return grantProblem(role, editor) ?? heldReason(role.holders);
}
