'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { MonitorIcon, ShieldIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen, PageLayout, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { diskEncryptionPageQuery as DiskEncryptionPageQueryType } from '@/__generated__/diskEncryptionPageQuery.graphql';
import { EmptyState, useRetryKey } from '@/app/components/shared';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { DetailPanel } from './detail-panel';
import { DetailRow } from './detail-row';
import { DISK_ENCRYPTION_COPY, DISK_ENCRYPTION_NAME, type DiskEncryptionCounts } from './disk-encryption-contract';
import { DiskEncryptionCustomersDialog } from './disk-encryption-customers-dialog';
import { DiskEncryptionDeviceTable } from './disk-encryption-device-table';
import { toDiskEncryptionCounts } from './disk-encryption-summary';
import { ProfilePageBoundary } from './profile-page-boundary';

const diskEncryptionPageQuery = graphql`
  query diskEncryptionPageQuery {
    windowsDiskEncryption {
      ...diskEncryptionSummary_counts
    }
  }
`;

const BACK = { label: 'Configuration Profiles', href: routes.monitoring.profiles };

/** The built-in Disk encryption profile's page: what it does, which customers must encrypt, and their PCs. */
export function DiskEncryptionPage() {
  return (
    <ProfilePageBoundary
      title={DISK_ENCRYPTION_NAME}
      back={BACK}
      message="Couldn't load disk encryption."
      resetKey="disk-encryption"
    >
      <DiskEncryptionIsland />
    </ProfilePageBoundary>
  );
}

function DiskEncryptionIsland() {
  return (
    <LoadingSuspense label="Loading disk encryption">
      <DiskEncryptionReader />
    </LoadingSuspense>
  );
}

function DiskEncryptionReader() {
  if (useLoadingScope()) return <DiskEncryptionContent summary={null} />;
  return <DiskEncryptionLive />;
}

function DiskEncryptionLive() {
  // The boundary's Retry re-issues the request; the customers saved here (or by Mingo) read it again.
  const retryKey = useRetryKey();
  const changed = useListRefreshEpoch('mdmProfiles');
  const { windowsDiskEncryption } = useLazyLoadQuery<DiskEncryptionPageQueryType>(
    diskEncryptionPageQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
  );
  return <DiskEncryptionContent summary={toDiskEncryptionCounts(windowsDiskEncryption)} />;
}

/** Its PCs: the table, or why there is none. Null counts are not read yet: the table says what it finds. */
function DiskEncryptionDevices({ summary }: { summary: DiskEncryptionCounts }) {
  if (!summary.organizationIds.length)
    return (
      <EmptyState
        icon={<ShieldIcon className="size-6 text-ods-text-secondary" />}
        title="No customers yet"
        description="Add customers with Edit Customers: BitLocker turns on at their devices in MDM."
      />
    );
  const counts = [summary.encrypted, summary.encrypting, summary.verifying, summary.pending, summary.failed];
  if (counts.every(count => count === 0))
    return (
      <EmptyState
        icon={<MonitorIcon className="size-6 text-ods-text-secondary" />}
        title="No devices yet"
        description="None of these customers has a Windows device in MDM yet."
      />
    );
  return <DiskEncryptionDeviceTable customerIds={summary.organizationIds} />;
}

/** The page; while it is read (`summary` null) its devices are drawn in the loading scope. */
function DiskEncryptionContent({ summary }: { summary: DiskEncryptionCounts | null }) {
  const back = useSafeBack(BACK.href);
  const [editing, setEditing] = useState(false);
  return (
    <PageLayout
      title={DISK_ENCRYPTION_NAME}
      backButton={{ label: BACK.label, onClick: back }}
      loadingActions={!summary}
      actions={[{ label: 'Edit Customers', variant: 'outline', onClick: () => setEditing(true) }]}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <DetailPanel>
        <DetailRow columns={2}>
          <InfoCell value="Built in" label="Added" />
          <InfoCell value={DISK_ENCRYPTION_COPY.whatItDoes} label="What it does" />
        </DetailRow>
        <DetailRow columns={1}>
          <InfoCell value={DISK_ENCRYPTION_COPY.whenADeviceFails} label="When a device fails" />
        </DetailRow>
      </DetailPanel>
      <AttentionAlert variant="info" title={DISK_ENCRYPTION_COPY.keepsKeys} />
      {summary ? (
        <DiskEncryptionDevices summary={summary} />
      ) : (
        <LoadingWhen loading>
          <DiskEncryptionDeviceTable customerIds={[]} />
        </LoadingWhen>
      )}
      {summary && editing && (
        <DiskEncryptionCustomersDialog organizationIds={summary.organizationIds} onClose={() => setEditing(false)} />
      )}
    </PageLayout>
  );
}
