'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { PageLayout, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { tenantIncidentSettingsQuery as TenantQueryType } from '@/__generated__/tenantIncidentSettingsQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { IncidentSettingsSource } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import { type IncidentSettingsValues, toIncidentSettings } from './incident-settings-fields';
import { IncidentSettingsForm } from './incident-settings-form';
import { IncidentSettingsOverview, type IncidentSettingsOverviewRow } from './incident-settings-overview';

/** The tenant defaults and which customers do not take them in every section. */
const tenantIncidentSettingsQuery = graphql`
  query tenantIncidentSettingsQuery {
    incidentSettings {
      ...incidentSettingsFields_settings
    }
    organizationIncidentSettingsOverview {
      organizationId
      responseTimes
      tickets
    }
  }
`;

/** `/incidents/settings`: the defaults every customer gets unless a section of its own replaces them. */
export function TenantIncidentSettings() {
  const handleBack = useSafeBack(routes.incidents.list);
  return (
    <PageLayout
      title="Incident Settings"
      subtitle="Defaults for every customer. On a customer's Incident Settings tab, each section uses these defaults or its own values."
      backButton={{ label: 'Back', onClick: handleBack }}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <ContentErrorBoundary message="Couldn't load the Incident Settings.">
        <TenantSettingsLoading />
      </ContentErrorBoundary>
    </PageLayout>
  );
}

function TenantSettingsLoading() {
  return (
    <LoadingSuspense label="Loading Incident Settings">
      <TenantSettingsReader />
    </LoadingSuspense>
  );
}

function TenantSettingsReader() {
  if (useLoadingScope()) return <TenantSettingsContent />;
  return <TenantSettingsLive />;
}

function TenantSettingsLive() {
  // The boundary's Retry re-issues the request: a failed read is cached under its fetch key.
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<TenantQueryType>(
    tenantIncidentSettingsQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const overview = data.organizationIncidentSettingsOverview.map(entry => ({
    organizationId: entry.organizationId,
    ownResponseTimes: entry.responseTimes === IncidentSettingsSource.OWN,
    ownTickets: entry.tickets === IncidentSettingsSource.OWN,
  }));
  return <TenantSettingsContent settings={toIncidentSettings(data.incidentSettings)} overview={overview} />;
}

interface TenantSettingsContentProps {
  /** Both absent while the page is read. */
  settings?: IncidentSettingsValues;
  overview?: IncidentSettingsOverviewRow[];
}

function TenantSettingsContent({ settings, overview }: TenantSettingsContentProps) {
  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <IncidentSettingsForm settings={settings} organizationId={null} />
      <TableLayoutScope>
        <IncidentSettingsOverview rows={overview} />
      </TableLayoutScope>
    </div>
  );
}
