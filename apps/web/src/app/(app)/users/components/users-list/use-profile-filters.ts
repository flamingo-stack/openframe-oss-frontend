'use client';

import type { DataTableFilterOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { useProfileFiltersQuery as ProfileFiltersQueryType } from '@/__generated__/useProfileFiltersQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { type FacetRow, useSeenLabels, withSelected } from '@/lib/facet-options';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { userStatusTag } from '../../utils/user-presentation';
import { DEPROVISIONED_STATUS, LEFT_OUT_STATUS, type ProfileListQuery } from './profiles-filter';
import type { UserFilterOptions } from './use-user-filters';
import { unnamedLicenseLabel, type UserSelections } from './users-filter';

/**
 * The profiles list's funnels (CONTRACT.md 0.12 §2): Customer, Status and, on a customer's tab, Licences, with how many
 * rows each option matches. `profileFilters` counts the profiles and the two fixed Status options (Deprovisioned,
 * Left out); while Left out is ticked, `leftOutAccountFilters` gives the Customer and Licence options their counts in
 * accounts, the rows the list then shows.
 */
const profileFiltersQuery = graphql`
  query useProfileFiltersQuery(
    $organizationId: ID
    $search: String
    $filter: ProfileFilterInput
    $leftOutFilter: LeftOutAccountFilterInput
    $leftOut: Boolean!
  ) {
    profileFilters(organizationId: $organizationId, search: $search, filter: $filter) {
      customers {
        value
        label
        count
      }
      statuses {
        value
        label
        count
      }
      licenses {
        value
        label
        count
      }
      deprovisioned
      leftOut
    }
    leftOutAccountFilters(organizationId: $organizationId, search: $search, filter: $leftOutFilter)
      @include(if: $leftOut) {
      customers {
        value
        label
        count
      }
      licenses {
        value
        label
        count
      }
    }
  }
`;

const STATUS_LABELS: Record<string, string> = {
  [DEPROVISIONED_STATUS]: userStatusTag(DEPROVISIONED_STATUS).label,
  [LEFT_OUT_STATUS]: 'Left out',
};

/** A Status option's words: the two fixed options by their names, a directory status by its tag. */
export function profileStatusLabel(value: string): string {
  return STATUS_LABELS[value] ?? userStatusTag(value).label;
}

function toOptions(
  facet: readonly FacetRow[],
  selected: readonly string[],
  labelOf: (value: string, served?: string) => string,
): DataTableFilterOption[] {
  return withSelected(
    facet.map(({ value, label, count }) => ({ id: value, label: labelOf(value, label), value, count })),
    selected,
    value => ({ id: value, label: labelOf(value), value, count: 0 }),
  );
}

/**
 * **Suspends** — render it inside the same boundary as the list it narrows. `query` is the list's narrowing (null:
 * nothing ticked), `selections` the funnels' ticks.
 */
export function useProfileFilters(
  organizationId: string | undefined,
  search: string,
  query: ProfileListQuery | null,
  selections: UserSelections,
): UserFilterOptions {
  const retryKey = useRetryKey();
  // A contact added, edited or removed changes the counts as it does the rows (`useListRefreshEpoch`).
  const changed = useListRefreshEpoch('directoryUsers');
  const leftOut = query?.list === 'leftOut';
  // RBAC: the Left out accounts are read with Cloud tenants View, so without it the option is not offered.
  const offersLeftOut = usePermissionGate('CLOUD_TENANTS_VIEW') !== 'denied';
  const data = useLazyLoadQuery<ProfileFiltersQueryType>(
    profileFiltersQuery,
    {
      organizationId: organizationId ?? null,
      search: search || null,
      // While Left out is ticked, its count and the statuses beside it are counted under the Customer and Licence
      // funnels alone: those are the fields its filter holds.
      filter: query?.filter ?? null,
      leftOutFilter: leftOut ? query.filter : null,
      leftOut,
    },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
  );
  const { profileFilters, leftOutAccountFilters } = data;
  // Left out's own Customer and Licence options while it is ticked: they count accounts, the rows below.
  const scoped = leftOutAccountFilters ?? profileFilters;
  // Memoized for its identity, not for speed: the seen labels move on when the answer's identity does, and
  // `profileFilters` also holds counts, which are not a facet.
  const facets = useMemo(() => ({ customers: scoped.customers, licenses: scoped.licenses }), [scoped]);
  const seen = useSeenLabels(facets);
  // `statuses` never holds Deprovisioned: its count is a field of its own, as is Left out's.
  const statuses: FacetRow[] = [
    ...profileFilters.statuses,
    { value: DEPROVISIONED_STATUS, label: STATUS_LABELS[DEPROVISIONED_STATUS], count: profileFilters.deprovisioned },
    ...(offersLeftOut
      ? [{ value: LEFT_OUT_STATUS, label: STATUS_LABELS[LEFT_OUT_STATUS], count: profileFilters.leftOut }]
      : []),
  ];
  return {
    customers: toOptions(
      scoped.customers,
      selections.customer,
      (value, served) => served ?? seen('customers', value) ?? value,
    ),
    statuses: toOptions(statuses, selections.status, profileStatusLabel),
    licenses: toOptions(
      scoped.licenses,
      selections.license,
      (value, served) => served ?? seen('licenses', value) ?? unnamedLicenseLabel(value),
    ),
  };
}
