import { graphql, readInlineData } from 'react-relay';
import type { profileRow_profile$key } from '@/__generated__/profileRow_profile.graphql';

/** A profile as the profiles list draws its row. */
export const profileRowFragment = graphql`
  fragment profileRow_profile on MdmProfile @inline {
    id
    name
    organizationIds
    verified
    verifying
    pending
    failed
    createdAt
    incidentRule {
      createIncident
      severity
    }
  }
`;

export function toProfileListItem(ref: profileRow_profile$key) {
  const { id, name, organizationIds, verified, verifying, pending, failed, createdAt, incidentRule } = readInlineData(
    profileRowFragment,
    ref,
  );
  const { createIncident, severity } = incidentRule;
  return {
    id,
    name,
    organizationIds,
    verified,
    verifying,
    pending,
    failed,
    createdAt,
    incidentRule: { createIncident, severity },
  };
}

export type ProfileListItem = ReturnType<typeof toProfileListItem>;
