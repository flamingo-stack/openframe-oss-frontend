import type { LeftOutAccountFilterInput, ProfileFilterInput } from '@/__generated__/useProfileFiltersQuery.graphql';
import { OrgUserStatus } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { customerAndLicenseFilter, type UserSelections } from './users-filter';

/**
 * The Status funnel's two fixed options on the profiles list (CONTRACT.md 0.12 §2, "Status filter menu"), beside the
 * statuses `profileFilters` returns. Deprovisioned keeps the value Tenant Management's list sends for it, so a link
 * keeps its meaning with the flag on or off; Left out is the profiles list's own.
 */
export const DEPROVISIONED_STATUS = OrgUserStatus.DEPROVISIONED;
export const LEFT_OUT_STATUS = 'LEFT_OUT';

const FIXED_STATUSES: readonly string[] = [DEPROVISIONED_STATUS, LEFT_OUT_STATUS];

/**
 * The statuses of a link the list applies, in their order: the directory statuses, and Left out only on the profiles
 * list and for a person who may read it (`leftOut`). There Left out, then Deprovisioned, stands alone, as
 * `toProfileQuery` sends it. The rest are dropped before the Status funnel reads its ticks, so it never draws a pick
 * that narrows nothing (CU-17tkuw6h6c3); the next pick writes the URL without them.
 */
export function appliedStatuses(
  selected: readonly string[],
  { profiles, leftOut }: { profiles: boolean; leftOut: boolean },
): string[] {
  if (!profiles) return knownValues(OrgUserStatus, selected);
  if (leftOut && selected.includes(LEFT_OUT_STATUS)) return [LEFT_OUT_STATUS];
  if (selected.includes(DEPROVISIONED_STATUS)) return [DEPROVISIONED_STATUS];
  return knownValues(OrgUserStatus, selected);
}

/**
 * Which list the funnels read, and its narrowing. Left out reads `leftOutAccounts`, one row per directory account;
 * everything else reads `profiles`.
 */
export type ProfileListQuery =
  { list: 'profiles'; filter: ProfileFilterInput } | { list: 'leftOut'; filter: LeftOutAccountFilterInput };

/**
 * A new Status pick. Deprovisioned and Left out each stand alone: `profiles` lists only deprovisioned people when
 * `deprovisioned` is set, and while Left out is ticked no other status applies to its list (CONTRACT.md 0.12 §2, O7),
 * so ticking either one clears the others, and ticking a directory status clears both.
 *
 * TODO(CONTRACT.md O7, FE question #8, design): whether a directory status can be ticked together with Left out or
 * Deprovisioned. The API has no such filter; this is the engineering default until design answers.
 */
export function pickStatuses(previous: readonly string[], next: readonly string[]): string[] {
  const added = next.filter(value => !previous.includes(value));
  const fixed = [...added].reverse().find(value => FIXED_STATUSES.includes(value));
  if (fixed) return [fixed];
  if (added.length > 0) return next.filter(value => !FIXED_STATUSES.includes(value));
  return [...next];
}

/**
 * The funnels' selection as the profiles list sends it — null when nothing is ticked, so the query and the
 * empty-state guard read "unfiltered" off one value.
 */
export function toProfileQuery(selections: UserSelections): ProfileListQuery | null {
  const shared = customerAndLicenseFilter(selections);
  if (selections.status.includes(LEFT_OUT_STATUS)) return { list: 'leftOut', filter: shared };
  const deprovisioned = selections.status.includes(DEPROVISIONED_STATUS);
  const statuses = knownValues(OrgUserStatus, selections.status).filter(status => status !== DEPROVISIONED_STATUS);
  const filter: ProfileFilterInput = {
    ...shared,
    ...(deprovisioned ? { deprovisioned: true } : statuses.length > 0 && { statuses }),
  };
  return Object.keys(filter).length > 0 ? { list: 'profiles', filter } : null;
}
