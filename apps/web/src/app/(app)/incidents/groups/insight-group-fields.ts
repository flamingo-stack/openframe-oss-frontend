import { graphql, readInlineData } from 'react-relay';
import type { insightGroupFields_insightGroup$key } from '@/__generated__/insightGroupFields_insightGroup.graphql';
import { getFullImageUrl } from '@/lib/image-url';
import { type IncidentGroupRow, toIncidentGroupRow } from './insight-group-row-fields';

/**
 * Step 2 of the insight group ladder: the details page. Spreads the row step and adds the state line's
 * facts (who acknowledged it and until when, whether the system resolved it) and the customer's logo.
 */
export const insightGroupFieldsFragment = graphql`
  fragment insightGroupFields_insightGroup on InsightGroup @inline {
    ...insightGroupRowFields_insightGroup
    acknowledgedAt
    acknowledgedByName
    autoResolvedAt
    organization {
      image {
        imageUrl
        hash
      }
    }
  }
`;

export interface IncidentGroup extends IncidentGroupRow {
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
  autoResolvedAt: string | null;
  organizationImageUrl?: string;
}

export function toIncidentGroup(ref: insightGroupFields_insightGroup$key): IncidentGroup {
  const node = readInlineData(insightGroupFieldsFragment, ref);
  return {
    ...toIncidentGroupRow(node),
    acknowledgedAt: node.acknowledgedAt ?? null,
    acknowledgedByName: node.acknowledgedByName ?? null,
    autoResolvedAt: node.autoResolvedAt ?? null,
    organizationImageUrl: getFullImageUrl(node.organization?.image?.imageUrl, node.organization?.image?.hash),
  };
}
