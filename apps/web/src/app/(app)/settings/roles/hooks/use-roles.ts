'use client';

import { useState } from 'react';
import { graphql } from 'react-relay';
import type { useRolesQuery } from '@/__generated__/useRolesQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { AccessLevel } from '@/generated/schema-enums';
import { knownValue, knownValues } from '@/lib/exhaustive-map';
import type { LevelDependency, LevelRules } from '../utils/level-rules';
import { type RoleRecord, toRoleRecord } from '../utils/role-record';

/**
 * The page's one read. `$list`: see `useNonSuspendingQuery`. The backend refuses `grantableRoles` to a person without
 * Manage on Users and roles, and a refused field fails the whole answer, so it is asked only of someone who has it.
 */
const rolesQuery = graphql`
  query useRolesQuery($list: Boolean!, $manage: Boolean!) {
    accessCatalogue @include(if: $list) {
      groups {
        group
        areas {
          area
          levels
          hiddenInEditor
        }
      }
      dependencies {
        area
        level
        requiredArea
        requiredLevel
      }
    }
    roles @include(if: $list) {
      id
      ...roleRecord_role
    }
    ... @include(if: $list) {
      grantableRoles @include(if: $manage) {
        id
      }
    }
  }
`;

type Catalogue = NonNullable<useRolesQuery['response']['accessCatalogue']>;

/** A section of the editor with the areas it draws. */
export interface EditorSection {
  group: string;
  areas: string[];
}

export interface RolesData {
  sections: EditorSection[];
  rules: LevelRules;
  /** Areas the backend keeps out of the editor for now (Audit log). */
  hiddenAreas: string[];
  roles: RoleRecord[];
  /** The roles the person may give, by id; null without Manage. */
  grantable: ReadonlySet<string> | null;
}

/** A dependency on a level this build does not know is left to the backend, which refuses a role that breaks it. */
function toDependency(dependency: Catalogue['dependencies'][number]): LevelDependency[] {
  const level = knownValue(AccessLevel, dependency.level);
  const requiredLevel = knownValue(AccessLevel, dependency.requiredLevel);
  return level && requiredLevel ? [{ ...dependency, level, requiredLevel }] : [];
}

function toRolesData({ accessCatalogue, roles, grantableRoles }: useRolesQuery['response']): RolesData | null {
  if (!accessCatalogue || !roles) return null;
  const areas = accessCatalogue.groups.flatMap(group => group.areas);
  const levels = new Map(areas.map(area => [area.area as string, knownValues(AccessLevel, area.levels)]));
  return {
    sections: accessCatalogue.groups
      .map(({ group, areas: own }) => ({
        group,
        areas: own.filter(area => !area.hiddenInEditor).map(area => area.area),
      }))
      .filter(section => section.areas.length > 0),
    rules: {
      dependencies: accessCatalogue.dependencies.flatMap(toDependency),
      levelsOf: area => levels.get(area) ?? [],
    },
    hiddenAreas: areas.filter(area => area.hiddenInEditor).map(area => area.area),
    roles: roles.map(toRoleRecord),
    grantable: grantableRoles ? new Set(grantableRoles.map(({ id }) => id)) : null,
  };
}

/**
 * The roles, the catalogue they are edited by, and what the person may give. `data` is null until it is read; with
 * `isLoading` false that is a failed read. Every visit asks again: what a role allows and who holds it change
 * elsewhere.
 */
export function useRoles(enabled: boolean, canManage: boolean) {
  const { data, isLoading, refetch } = useNonSuspendingQuery<useRolesQuery>(
    rolesQuery,
    { list: true, manage: canManage },
    enabled,
    'store-and-network',
  );
  const [isRefetching, setIsRefetching] = useState(false);
  return {
    data: toRolesData(data),
    isLoading: isLoading || isRefetching,
    /** Asks again. A failure leaves what was read before, or the failed state. */
    refetch: () => {
      setIsRefetching(true);
      return refetch()
        .catch(() => undefined)
        .finally(() => setIsRefetching(false));
    },
  };
}
