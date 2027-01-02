/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

export const markNotificationsReadForEntityMutation = graphql`
  mutation markNotificationsReadForEntityMutation($entityType: NotificationEntityType!, $entityId: ID!) {
    markNotificationsReadForEntity(entityType: $entityType, entityId: $entityId)
  }
`;
