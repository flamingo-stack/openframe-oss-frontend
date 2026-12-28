'use client';

import type { DataTableFilterOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMemo, useRef, useState } from 'react';
import { graphql } from 'react-relay';
import type { AuditEventFilterInput } from '@/__generated__/auditLogTableQuery.graphql';
import type { useAuditLogFacetsQuery as AuditLogFacetsQueryType } from '@/__generated__/useAuditLogFacetsQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { NO_CUSTOMER } from '@/lib/customer-params';
import { presentationFor } from '@/lib/exhaustive-map';
import { type FacetRow, useSeenLabels, withSelected } from '@/lib/facet-options';
import { AUDIT_ACTOR_TYPE_LABELS, AUDIT_OUTCOME_LABELS } from '../lib/audit-actor';
import {
  AUDIT_FACET_LIST,
  type AuditFacetAsk,
  auditFacetVariables,
  type AuditFilterColumn,
  noCustomerLabel,
} from '../lib/audit-filters';

/**
 * The funnels' options, read only when a funnel opens: one request per opening, asking only for the lists opened
 * (`@include` per list), under the list's filter WITHOUT `topLevelOnly` (`auditFacetVariables`). Every list counts the
 * events the other funnels and the search leave, without its own funnel (the backend's rule).
 */
const auditLogFacetsQuery = graphql`
  query useAuditLogFacetsQuery(
    $filter: AuditEventFilterInput
    $search: String
    $list: Boolean!
    $actorTypes: Boolean!
    $actions: Boolean!
    $targetTypes: Boolean!
    $organizations: Boolean!
    $outcomes: Boolean!
  ) {
    auditEventFilters(filter: $filter, search: $search) @include(if: $list) {
      actorTypes @include(if: $actorTypes) {
        value
        label
        count
      }
      actions @include(if: $actions) {
        value
        label
        count
      }
      targetTypes @include(if: $targetTypes) {
        value
        label
        count
      }
      organizations @include(if: $organizations) {
        value
        label
        count
      }
      withoutOrganizationCount @include(if: $organizations)
      outcomes @include(if: $outcomes) {
        value
        label
        count
      }
    }
  }
`;

type AuditFacetAnswer = NonNullable<AuditLogFacetsQueryType['response']['auditEventFilters']>;

export interface AuditLogFacets {
  /** A funnel opened. Funnels opened in one pass (the narrow layout's filter sheet opens them all) share one request. */
  open: (column: AuditFilterColumn) => void;
  /** The funnel's list is being read: its dropdown draws its loading rows. */
  loading: (column: AuditFilterColumn) => boolean;
  /**
   * The funnel's options from the last answer that held its list, then each tick that answer left out at zero
   * (`withSelected`); none before its list was ever answered (the dropdown loads it on opening). `labelOf` names a
   * tick no answer carries.
   */
  options: (
    column: AuditFilterColumn,
    selected: readonly string[],
    context: AuditOptionContext,
  ) => DataTableFilterOption[];
  /** What an action, a target type or a customer was called in the answers so far. */
  seenLabel: (column: 'action' | 'target' | 'customer', value: string) => string | undefined;
}

export interface AuditOptionContext {
  /** The tenant's own name: the Customer funnel's "<tenant> (no customer)". */
  tenantName: string | null | undefined;
  /** A tick's name when no answer carries it (the rows on screen, else the raw value). */
  labelOf: (column: 'action' | 'target' | 'customer', value: string) => string;
}

/** An option of these funnels: its value is always a string (an enum value, a code or an id). */
type AuditFilterOption = DataTableFilterOption & { value: string };

const byLabel = (a: AuditFilterOption, b: AuditFilterOption) => a.label.localeCompare(b.label);

const option = (value: string, label: string, count: number): AuditFilterOption => ({
  id: value,
  label,
  value,
  count,
});

/**
 * The funnel options of the audit list, loaded on opening. `filter` is the list's filter as the URL has it now (the
 * funnels' counts follow what the list shows), `search` the list's search.
 */
export function useAuditLogFacets(filter: AuditEventFilterInput, search: string): AuditLogFacets {
  const [ask, setAsk] = useState<AuditFacetAsk | null>(null);
  // An opening pass in progress: the openings of one pass (one tick) join the same ask.
  const passRef = useRef(false);

  const { data, isLoading } = useNonSuspendingQuery<AuditLogFacetsQueryType>(
    auditLogFacetsQuery,
    auditFacetVariables(ask),
    ask !== null,
  );
  const answer = data.auditEventFilters ?? null;

  // The answer's lists by funnel, for `useSeenLabels`, which tells a new answer by identity: memoized on the record
  // Relay hands back, never rebuilt per render.
  const seenAnswer = useMemo(() => (answer ? labelledLists(answer) : null), [answer]);
  const seen = useSeenLabels<string>(seenAnswer);

  const open = (column: AuditFilterColumn) => {
    const list = AUDIT_FACET_LIST[column];
    // Decided here, in the event, not in the updater (React may run an updater after this pass has ended).
    const joinsPass = passRef.current;
    if (!joinsPass) {
      passRef.current = true;
      queueMicrotask(() => {
        passRef.current = false;
      });
    }
    setAsk(previous =>
      joinsPass && previous
        ? { ...previous, lists: previous.lists.includes(list) ? previous.lists : [...previous.lists, list] }
        : { lists: [list], filter, search },
    );
  };

  const loading = (column: AuditFilterColumn) =>
    isLoading && ask !== null && ask.lists.includes(AUDIT_FACET_LIST[column]);

  const options = (
    column: AuditFilterColumn,
    selected: readonly string[],
    { tenantName, labelOf }: AuditOptionContext,
  ): DataTableFilterOption[] => {
    const rows: readonly FacetRow[] | undefined = answer?.[AUDIT_FACET_LIST[column]] ?? undefined;
    if (!rows) return [];
    switch (column) {
      case 'actor':
        return withSelected(
          rows.map(row =>
            option(row.value, presentationFor(AUDIT_ACTOR_TYPE_LABELS, row.value) ?? row.label, row.count),
          ),
          selected,
          value => option(value, presentationFor(AUDIT_ACTOR_TYPE_LABELS, value) ?? value, 0),
        );
      case 'outcome':
        return withSelected(
          rows.map(row => option(row.value, presentationFor(AUDIT_OUTCOME_LABELS, row.value) ?? row.label, row.count)),
          selected,
          value => option(value, presentationFor(AUDIT_OUTCOME_LABELS, value) ?? value, 0),
        );
      case 'customer': {
        const ownCount = answer?.withoutOrganizationCount ?? 0;
        const own = ownCount > 0 ? [option(NO_CUSTOMER, noCustomerLabel(tenantName), ownCount)] : [];
        const customers = rows.map(row => option(row.value, row.label, row.count)).sort(byLabel);
        return withSelected([...own, ...customers], selected, value =>
          option(value, value === NO_CUSTOMER ? noCustomerLabel(tenantName) : labelOf('customer', value), 0),
        );
      }
      case 'action':
      case 'target':
      default: {
        const named = rows.map(row => option(row.value, row.label, row.count)).sort(byLabel);
        const facet = column === 'action' ? 'action' : 'target';
        return withSelected(named, selected, value => option(value, labelOf(facet, value), 0));
      }
    }
  };

  return {
    open,
    loading,
    options,
    seenLabel: (column, value) => seen(column, value),
  };
}

/** The labelled lists an answer holds, keyed by the funnel that reads them (a list it did not ask for is absent). */
function labelledLists(answer: AuditFacetAnswer): Record<string, readonly FacetRow[]> {
  const lists: Record<string, readonly FacetRow[]> = {};
  if (answer.actions) lists.action = answer.actions;
  if (answer.targetTypes) lists.target = answer.targetTypes;
  if (answer.organizations) lists.customer = answer.organizations;
  return lists;
}
