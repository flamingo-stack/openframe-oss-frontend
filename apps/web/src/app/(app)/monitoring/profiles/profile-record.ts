import { graphql, readInlineData } from 'react-relay';
import type { profileRecord_profile$key } from '@/__generated__/profileRecord_profile.graphql';
import type { profileRecord_rule$key } from '@/__generated__/profileRecord_rule.graphql';

/** What a profile's incident rule says, as the form and the API's defaults hold it. */
export const profileRuleFragment = graphql`
  fragment profileRecord_rule on MdmProfileIncidentRule @inline {
    createIncident
    severity
    createTicket
    ticketStatusId
    ticketAssigneeId
  }
`;

export function toProfileRule(ref: profileRecord_rule$key) {
  const { createIncident, severity, createTicket, ticketStatusId, ticketAssigneeId } = readInlineData(
    profileRuleFragment,
    ref,
  );
  return { createIncident, severity, createTicket, ticketStatusId, ticketAssigneeId };
}

/** One profile as its page, its edit form and the update's answer read it. */
export const profileRecordFragment = graphql`
  fragment profileRecord_profile on MdmProfile @inline {
    id
    name
    organizationIds
    payload
    locUris
    createdAt
    createdBy
    verified
    verifying
    pending
    failed
    incidentRule {
      ...profileRecord_rule
    }
  }
`;

export function toProfile(ref: profileRecord_profile$key) {
  const profile = readInlineData(profileRecordFragment, ref);
  const { id, name, organizationIds, payload, locUris, createdAt, createdBy } = profile;
  const { verified, verifying, pending, failed } = profile;
  return {
    id,
    name,
    organizationIds,
    payload,
    locUris,
    createdAt,
    createdBy,
    verified,
    verifying,
    pending,
    failed,
    incidentRule: toProfileRule(profile.incidentRule),
  };
}

export type Profile = ReturnType<typeof toProfile>;
