'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { customerIncidentSettingsTabQuery as CustomerQueryType } from '@/__generated__/customerIncidentSettingsTabQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { toIncidentSettings } from './incident-settings-fields';
import { IncidentSettingsForm } from './incident-settings-form';

/** What the customer runs with: each section its own, or the tenant defaults it inherits. */
const customerIncidentSettingsTabQuery = graphql`
  query customerIncidentSettingsTabQuery($organizationId: ID!) {
    organizationIncidentSettings(organizationId: $organizationId) {
      ...incidentSettingsFields_settings
    }
  }
`;

interface CustomerIncidentSettingsTabProps {
  /** Raw `Organization.organizationId`, from the URL. */
  organizationId: string;
  /** Absent while the customer is read. */
  customerName?: string;
}

/** Customer → Incident Settings: per section, the tenant defaults or the customer's own values. */
export function CustomerIncidentSettingsTab(props: CustomerIncidentSettingsTabProps) {
  return (
    <ContentErrorBoundary
      label="CustomerIncidentSettingsTab"
      message="Couldn't load this customer's Incident Settings."
    >
      <CustomerSettingsLoading {...props} />
    </ContentErrorBoundary>
  );
}

function CustomerSettingsLoading(props: CustomerIncidentSettingsTabProps) {
  return (
    <LoadingSuspense label="Loading Incident Settings">
      <CustomerSettingsReader {...props} />
    </LoadingSuspense>
  );
}

function CustomerSettingsReader(props: CustomerIncidentSettingsTabProps) {
  if (useLoadingScope() || !props.organizationId) {
    return <IncidentSettingsForm organizationId={props.organizationId} customerName={props.customerName} />;
  }
  return <CustomerSettingsLive {...props} />;
}

function CustomerSettingsLive({ organizationId, customerName }: CustomerIncidentSettingsTabProps) {
  // The boundary's Retry re-issues the request: a failed read is cached under its fetch key.
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<CustomerQueryType>(
    customerIncidentSettingsTabQuery,
    { organizationId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  return (
    <IncidentSettingsForm
      settings={toIncidentSettings(data.organizationIncidentSettings)}
      organizationId={organizationId}
      customerName={customerName}
    />
  );
}
