import type { AccessArea, AccessLevel } from '@/generated/schema-enums';
import { areaLabel, levelLabel } from '@/lib/access';
import type { Long } from '@/lib/graphql-scalars';
import { type Levels, levelOf } from './level-rules';
import type { RoleRecord } from './role-record';

/**
 * The edits of one role: only what the person changed, never a copy of the role. They lie on top of the role as it was
 * last read, so when someone else saves it meanwhile, both changes are on screen and the next Save sends both.
 */
export interface RoleDraft {
  roleId: string;
  /** For the words about it once the role itself is gone. */
  roleName: string;
  /** The role's version the edits began on. */
  version: Long | null;
  levels: Levels;
  /** As typed; undefined while not edited. */
  name?: string;
  description?: string;
}

/** What the editor shows and Save sends: the role with the edits on it. */
export interface EditedRole {
  name: string;
  description: string;
  levels: Levels;
}

export function newDraft({ id, name, version }: RoleRecord): RoleDraft {
  return { roleId: id, roleName: name, version, levels: {} };
}

export function withEdits(role: RoleRecord, draft: RoleDraft | null): EditedRole {
  return {
    name: draft?.name ?? role.name,
    description: draft?.description ?? role.description,
    levels: { ...role.levels, ...draft?.levels },
  };
}

/** The areas whose level differs from the role's, as edits. */
export function levelEdits(role: RoleRecord, levels: Levels): Levels {
  return Object.fromEntries(Object.entries(levels).filter(([area, level]) => level !== levelOf(role.levels, area)));
}

/** One edit that is still a change of the role as last read. */
export interface RoleChange {
  /** The area, or the field. */
  key: string;
  words: string;
}

export interface RoleChanges {
  fields: RoleChange[];
  levels: RoleChange[];
}

export const NO_CHANGES: RoleChanges = { fields: [], levels: [] };

export function hasChanges({ fields, levels }: RoleChanges): boolean {
  return fields.length > 0 || levels.length > 0;
}

export function changesOf(role: RoleRecord, draft: RoleDraft): RoleChanges {
  const edited = withEdits(role, draft);
  const fields: RoleChange[] = [];
  if (edited.name.trim() !== role.name) {
    fields.push({ key: 'name', words: `Name: ${role.name} → ${edited.name.trim() || 'empty'}` });
  }
  if (edited.description.trim() !== role.description) fields.push({ key: 'description', words: 'Description' });
  // In the role's own order of areas, not in the order they were clicked.
  const levels = Object.entries(levelEdits(role, edited.levels)).map(([area, level]) => ({
    key: area,
    words: `${areaLabel(area)}: ${levelLabel(levelOf(role.levels, area))} → ${levelLabel(level)}`,
  }));
  return { fields, levels };
}

/** The levels as the backend takes them: every area, because one left out would become None. */
export function levelInputs(levels: Levels): { area: AccessArea; level: AccessLevel }[] {
  return Object.entries(levels).map(([area, level]) => ({ area: area as AccessArea, level }));
}

/**
 * The save of the edits over the role as last read. A built-in role takes its levels only. Null keeps a name or a
 * description that was not edited, so another person's change of it is not undone; an empty description clears it.
 */
export function updateInput(role: RoleRecord, draft: RoleDraft) {
  const edited = withEdits(role, draft);
  const changed = (value: string, saved: string) => (role.builtIn || value.trim() === saved ? null : value.trim());
  return {
    id: role.id,
    version: role.version,
    name: changed(edited.name, role.name),
    description: changed(edited.description, role.description),
    levels: levelInputs(edited.levels),
  };
}
