import type { osUpdatesListQuery$variables } from '@/__generated__/osUpdatesListQuery.graphql';
import { forwardPage } from '@/app/hooks/forward-page';
import { OsUpdateClassification, OsUpdateSeverityFilter } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import type { SoftwareListFrameRenderProps } from '../../shared/software-list-frame';
import { OS_UPDATES_PAGE_SIZE } from './os-updates-columns';

type ListState = Pick<
  SoftwareListFrameRenderProps,
  'debouncedSearch' | 'deferredSelections' | 'sort' | 'pageVariables'
>;

/**
 * The OS updates list's variables: the search, the customers and the funnels narrow the page and its total; the
 * funnels' own options count within the search and the customers only, not within each other.
 */
export function osUpdatesListVariables(
  list: ListState,
  organizationIds: readonly string[],
): osUpdatesListQuery$variables {
  const scope = {
    search: list.debouncedSearch || null,
    organizationIds: organizationIds.length > 0 ? [...organizationIds] : null,
  };
  const classifications = knownValues(OsUpdateClassification, list.deferredSelections.classifications ?? []);
  const severities = knownValues(OsUpdateSeverityFilter, list.deferredSelections.severities ?? []);
  return {
    filter: {
      ...scope,
      classifications: classifications.length > 0 ? (classifications as OsUpdateClassification[]) : null,
      severities: severities.length > 0 ? (severities as OsUpdateSeverityFilter[]) : null,
    },
    optionsFilter: scope,
    sort: list.sort,
    ...forwardPage(list.pageVariables, OS_UPDATES_PAGE_SIZE),
  };
}
