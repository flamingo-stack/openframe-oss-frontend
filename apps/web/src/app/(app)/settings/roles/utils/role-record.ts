import { graphql, readInlineData } from 'react-relay';
import type { roleRecord_role$key } from '@/__generated__/roleRecord_role.graphql';
import type { AccessLevel } from '@/generated/schema-enums';
import type { Long } from '@/lib/graphql-scalars';
import type { Levels } from './level-rules';
import type { HolderCounts } from './role-words';

const roleRecordFragment = graphql`
  fragment roleRecord_role on Role @inline {
    id
    name
    description
    builtIn
    locked
    template
    levels {
      area
      level
    }
    version
    holders {
      users
      invitations
      apiKeys
    }
  }
`;

/** A role as the Roles page reads it: the list, the editor and the answers of its mutations. */
export interface RoleRecord {
  id: string;
  name: string;
  /** Empty for none. */
  description: string;
  builtIn: boolean;
  /** Owner and Admin: never edited. */
  locked: boolean;
  /** The built-in role a custom one was copied from, by id. */
  template: string | null;
  /** Every area, in the catalogue's order, the ones the editor does not draw included. */
  levels: Levels;
  /** Null for a built-in role that was never edited. */
  version: Long | null;
  holders: HolderCounts;
}

export function toRoleRecord(ref: roleRecord_role$key): RoleRecord {
  const role = readInlineData(roleRecordFragment, ref);
  return {
    id: role.id,
    name: role.name,
    description: role.description ?? '',
    builtIn: role.builtIn,
    locked: role.locked,
    template: role.template ?? null,
    // The cast lets a level newer than this build through as it came, so that a save sends it back unchanged.
    levels: Object.fromEntries(role.levels.map(({ area, level }) => [area, level as AccessLevel])),
    version: role.version ?? null,
    holders: role.holders,
  };
}
