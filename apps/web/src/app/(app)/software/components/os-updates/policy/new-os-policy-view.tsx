'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { newOsPolicyViewQuery as NewOsPolicyViewQueryType } from '@/__generated__/newOsPolicyViewQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { readIncidentSettings } from '../shared/incident-settings';
import { OsPolicyForm } from './os-policy-form';
import { NEW_POLICY_VALUES, newPolicyValues } from './os-policy-schema';

const newOsPolicyViewQuery = graphql`
  query newOsPolicyViewQuery {
    osUpdateSettings {
      incidentDefaults {
        ...incidentSettings_settings
      }
    }
  }
`;

/** `/software/os/policy/new` (design P2): an empty policy that starts from the tenant's Incident Defaults. */
export function NewOsPolicyView({ loading }: { loading: boolean }) {
  return (
    <LoadingSuspense live gated={loading} label="Loading the policy form">
      <NewOsPolicyReader />
    </LoadingSuspense>
  );
}

function NewOsPolicyReader() {
  if (useLoadingScope()) return <OsPolicyForm policyId={null} initialValues={NEW_POLICY_VALUES} loading />;
  return <NewOsPolicyQuery />;
}

function NewOsPolicyQuery() {
  const retryKey = useRetryKey();
  // network-only: the defaults may have changed on Settings a moment ago, and the form reads them once.
  const data = useLazyLoadQuery<NewOsPolicyViewQueryType>(
    newOsPolicyViewQuery,
    {},
    { fetchPolicy: 'network-only', fetchKey: retryKey },
  );
  return (
    <OsPolicyForm
      key={retryKey}
      policyId={null}
      initialValues={newPolicyValues(readIncidentSettings(data.osUpdateSettings.incidentDefaults))}
    />
  );
}
