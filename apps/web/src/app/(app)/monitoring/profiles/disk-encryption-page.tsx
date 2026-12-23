'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { MonitorIcon, ShieldIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen, PageLayout, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { diskEncryptionPagePlatformsQuery as DiskEncryptionPagePlatformsQueryType } from '@/__generated__/diskEncryptionPagePlatformsQuery.graphql';
import type { diskEncryptionPageQuery as DiskEncryptionPageQueryType } from '@/__generated__/diskEncryptionPageQuery.graphql';
import { EmptyState, useRetryKey } from '@/app/components/shared';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { MdmPlatform } from '@/generated/schema-enums';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { pluralize } from '@/lib/pluralize';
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

// Its own read, never part of the page's: `connected` asks Fleet, and an error there would fail the whole page.
const diskEncryptionPagePlatformsQuery = graphql`
  query diskEncryptionPagePlatformsQuery($list: Boolean!) {
    mdmPlatforms @include(if: $list) {
      platform
      connected
      enrolledDevices
    }
  }
`;

const BACK = { label: 'Configuration Profiles', href: routes.monitoring.profiles };

/** Whether this environment runs Windows MDM, and how many of the workspace's PCs it manages. */
interface WindowsMdmStatus {
  /** Null while it is read, and after a failed read: the cell draws the empty mark. */
  text: string | null;
  loading: boolean;
}

function useWindowsMdmStatus(): WindowsMdmStatus {
  // Asked on every visit: PCs enroll, and Fleet's Windows MDM can be turned off, while the page is closed.
  const { data, isLoading } = useNonSuspendingQuery<DiskEncryptionPagePlatformsQueryType>(
    diskEncryptionPagePlatformsQuery,
    { list: true },
    true,
    'network-only',
  );
  const windows = data.mdmPlatforms?.find(({ platform }) => platform === MdmPlatform.WINDOWS);
  if (!windows) return { text: null, loading: isLoading };
  return {
    text: windows.connected ? `Connected · ${pluralize(windows.enrolledDevices, 'PC')} enrolled` : 'Not connected',
    loading: false,
  };
}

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
  if (useLoadingScope()) return <DiskEncryptionContent summary={null} windowsMdm={null} />;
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
  const windowsMdm = useWindowsMdmStatus();
  return <DiskEncryptionContent summary={toDiskEncryptionCounts(windowsDiskEncryption)} windowsMdm={windowsMdm} />;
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
function DiskEncryptionContent({
  summary,
  windowsMdm,
}: {
  summary: DiskEncryptionCounts | null;
  windowsMdm: WindowsMdmStatus | null;
}) {
  const back = useSafeBack(BACK.href);
  const [editing, setEditing] = useState(false);
  const requires = usePermissionRequirement('DEVICES_MANAGE');
  return (
    <PageLayout
      title={DISK_ENCRYPTION_NAME}
      backButton={{ label: BACK.label, onClick: back }}
      loadingActions={!summary}
      actions={[{ label: 'Edit Customers', variant: 'outline', requires, onClick: () => setEditing(true) }]}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <DetailPanel>
        <DetailRow columns={2}>
          <InfoCell value={DISK_ENCRYPTION_COPY.added} label="Added" />
          <InfoCell value={DISK_ENCRYPTION_COPY.whatItDoes} label="What it does" />
        </DetailRow>
        <DetailRow columns={2}>
          <InfoCell value={DISK_ENCRYPTION_COPY.whenADeviceFails} label="When a device fails" />
          <InfoCell value={windowsMdm?.text} label="Windows MDM" loading={!windowsMdm || windowsMdm.loading} />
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
