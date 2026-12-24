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

/** The statuses that stand alone on the profiles list, the one that wins first. */
const FIXED_STATUSES: readonly string[] = [LEFT_OUT_STATUS, DEPROVISIONED_STATUS];

/** What the profiles list applies of the picked statuses: Left out or Deprovisioned alone, else the directory ones. */
function profileStatuses(selected: readonly string[]): string[] {
  const alone = FIXED_STATUSES.find(status => selected.includes(status));
  return alone ? [alone] : knownValues(OrgUserStatus, selected);
}

/**
 * The statuses of a link the list applies, in their order: the directory statuses, and Left out only on the profiles
 * list and for a person who may read it (`leftOut`). The rest are dropped before the Status funnel reads its ticks, so
 * it never draws a pick that narrows nothing (CU-17tkuw6h6c3); the next pick writes the URL without them.
 */
export function appliedStatuses(
  selected: readonly string[],
  { profiles, leftOut }: { profiles: boolean; leftOut: boolean },
): string[] {
  if (!profiles) return knownValues(OrgUserStatus, selected);
  return profileStatuses(leftOut ? selected : selected.filter(status => status !== LEFT_OUT_STATUS));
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
  const applied = profileStatuses(selections.status);
  if (applied.includes(LEFT_OUT_STATUS)) return { list: 'leftOut', filter: shared };
  const statuses = knownValues(OrgUserStatus, applied);
  const filter: ProfileFilterInput = {
    ...shared,
    ...(applied.includes(DEPROVISIONED_STATUS) ? { deprovisioned: true } : statuses.length > 0 && { statuses }),
  };
  return Object.keys(filter).length > 0 ? { list: 'profiles', filter } : null;
}
