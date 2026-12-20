import type { DataTableFilterOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, readInlineData } from 'react-relay';
import type {
  osUpdatesFilterOptions_filters$data,
  osUpdatesFilterOptions_filters$key,
} from '@/__generated__/osUpdatesFilterOptions_filters.graphql';
import { OsUpdateSeverityFilter } from '@/generated/schema-enums';
import { classificationLabel, severityTag } from '../shared/os-update-presentation';

/** The funnels' facets of the OS updates list, read by `toOsUpdatesFilterOptions`, a plain function. */
const osUpdatesFilterOptionsFragment = graphql`
  fragment osUpdatesFilterOptions_filters on OsUpdateFilters @inline {
    classifications {
      value
      label
      count
    }
    severities {
      value
      label
      count
    }
  }
`;

/** The funnels' options, keyed as `OS_UPDATES_FILTER_KEYS`. */
export interface OsUpdatesFilterOptions {
  classifications: DataTableFilterOption[];
  severities: DataTableFilterOption[];
}

/** The options before the query has read them (the loading form's): none known yet. */
export const NO_OS_UPDATES_FILTER_OPTIONS: OsUpdatesFilterOptions = { classifications: [], severities: [] };

type Facet = osUpdatesFilterOptions_filters$data['classifications'] | osUpdatesFilterOptions_filters$data['severities'];

/** A value no update has is not offered; the word is the cell's, the server's for a value this build does not know. */
function toOptions(facet: Facet, labelFor: (value: string) => string | null): DataTableFilterOption[] {
  return facet.flatMap(option =>
    option.count > 0
      ? [{ id: option.value, value: option.value, label: labelFor(option.value) ?? option.label, count: option.count }]
      : [],
  );
}

function severityFilterLabel(value: string): string | null {
  return value === OsUpdateSeverityFilter.NONE ? 'Not rated' : (severityTag(value)?.label ?? null);
}

export function toOsUpdatesFilterOptions(ref: osUpdatesFilterOptions_filters$key): OsUpdatesFilterOptions {
  const filters = readInlineData(osUpdatesFilterOptionsFragment, ref);
  return {
    classifications: toOptions(filters.classifications, classificationLabel),
    severities: toOptions(filters.severities, severityFilterLabel),
  };
}
