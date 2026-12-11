import { graphql, useLazyLoadQuery } from 'react-relay';
import type { useIncidentProfileQuery as UseIncidentProfileQueryType } from '@/__generated__/useIncidentProfileQuery.graphql';

/** The profile that raised the incident, and what the incident's device last reported for each of its profiles. */
const useIncidentProfileQuery = graphql`
  query useIncidentProfileQuery($id: ID!) {
    insight(id: $id) {
      mdmProfileId
      machine {
        mdm {
          profiles {
            profileId
            name
            detail
            updatedAt
          }
        }
      }
    }
  }
`;

/** The incident's profile and the device's last report of it; `null` for an incident no profile raised. */
export function useIncidentProfile(incidentId: string) {
  const { insight } = useLazyLoadQuery<UseIncidentProfileQueryType>(
    useIncidentProfileQuery,
    { id: incidentId },
    { fetchPolicy: 'store-or-network' },
  );
  const profileId = insight.mdmProfileId;
  if (!profileId) return null;
  const report = insight.machine?.mdm?.profiles.find(profile => profile.profileId === profileId);
  return {
    profileId,
    name: report?.name ?? null,
    detail: report?.detail ?? null,
    updatedAt: report?.updatedAt ?? null,
  };
}

export type IncidentProfile = NonNullable<ReturnType<typeof useIncidentProfile>>;
