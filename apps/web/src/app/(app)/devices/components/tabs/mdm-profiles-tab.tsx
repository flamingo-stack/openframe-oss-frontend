'use client';

import { normalizeOSType } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { AlertTriangleIcon, MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  mdmProfilesTabQuery as MdmProfilesTabQueryType,
  mdmProfilesTabQuery$data,
} from '@/__generated__/mdmProfilesTabQuery.graphql';
import { useLastKnown } from '@/app/(app)/devices/mdm/hooks/use-last-known';
import { useMdmTabBanner } from '@/app/(app)/devices/mdm/hooks/use-mdm-tab-banner';
import {
  MAC_OS_MDM_NOTICE,
  mdmCardStatus,
  mdmCommandsBlockedReason,
  mdmNotice,
} from '@/app/(app)/devices/mdm/utils/mdm-presentation';
import { enrollmentFailedNotice } from '@/app/(app)/devices/mdm/utils/mdm-tab-banner';
import { DetailPanel } from '@/app/(app)/monitoring/profiles/detail-panel';
import { DetailRow } from '@/app/(app)/monitoring/profiles/detail-row';
import { MachineProfileResults } from '@/app/(app)/monitoring/profiles/machine-profile-results';
import type { ProfileResultRow } from '@/app/(app)/monitoring/profiles/profile-result-row';
import { ContentErrorBoundary, EmptyState, useRetryKey } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useAutoRefresh, type UseAutoRefreshReturn } from '@/app/hooks/use-auto-refresh';
import { useHydrated } from '@/app/hooks/use-hydrated';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { type MdmEnrollmentState, MdmStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate, formatDateTime } from '@/lib/format-date';
import type { Instant } from '@/lib/graphql-scalars';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import type { Device } from '../../types/device.types';

const mdmProfilesTabQuery = graphql`
  query mdmProfilesTabQuery($machineId: String!) {
    device(machineId: $machineId) {
      mdm {
        state
        status
        notSupportedReason
        otherMdmName
        enrolledAt
        lastCheckInAt
        profiles {
          profileId
          name
          status
          detail
          updatedAt
          incidentId
        }
      }
    }
  }
`;

type DeviceMdm = NonNullable<NonNullable<mdmProfilesTabQuery$data['device']>['mdm']>;

/** The auto-refresh key of the tab's profiles (`mdmProfilesRefresh`): a profile's status moves as the device checks in. */
const REFRESH_PREFIX = 'mdmProfiles';

const enrollmentLabels: Readonly<Partial<Record<string, string>>> = {
  MANAGED: 'Enrolled',
  UNENROLLED: 'Not enrolled',
  PENDING: 'Pending',
  LEAVING: 'Removing enrollment',
  REMOVED: 'Enrollment removed',
  NOT_SUPPORTED: 'Not supported',
  OTHER_MDM: 'Managed by another MDM',
  WIPED: 'Wiped',
  ENROLLMENT_FAILED: 'Enrollment failed',
} satisfies Record<MdmEnrollmentState, string>;

/**
 * `mdmCardStatus` draws no value for the statuses whose design has no card (pending, leaving, removed), and there is
 * no status before enrollment; this tab still draws the card for them, so they keep their enrollment state's name.
 */
function enrollmentValue({ status, state }: { status?: string | null; state: string }): string {
  return (status ? mdmCardStatus(status) : null) ?? enrollmentLabels[state] ?? 'Unknown';
}

/** The version number that ends `osVersion`, or is all of it: "10.0.26100.2314", its build and revision captured. */
const VERSION_NUMBER = /(?:^|\s+)\d+\.\d+\.(\d+(\.\d+)?)$/;

/**
 * "Windows 11 Pro 24H2 · build 26100.2314", the build with its revision wherever that is. Fleet has it at the end of
 * the name ("Windows 11 Pro 24H2 10.0.26100.2314") and "26100" apart; the agent, on a PC Fleet knows nothing about,
 * has "10.0.22631" for a name and "22631.3007" apart.
 */
function windowsVersion(device: Device): string | null {
  const version = device.osVersion?.trim();
  if (!version) return null;
  const [, numbered, revision] = VERSION_NUMBER.exec(version) ?? [];
  const build = revision ? numbered : device.osBuild || numbered;
  const name = version.replace(VERSION_NUMBER, '') || 'Windows';
  return build ? `${name} · build ${build}` : name;
}

/** The device page's MDM tab: its Windows MDM enrollment and the profiles on it. `device` is null while it is read. */
export function MdmProfilesTab({ device }: { device: Device | null }) {
  if (normalizeOSType(device?.osType) === 'MACOS')
    return <MdmNotice title={MAC_OS_MDM_NOTICE.title} body={MAC_OS_MDM_NOTICE.body} />;
  if (!device) return <MdmProfilesView device={null} mdm={null} refresh={null} loading />;
  return (
    <ContentErrorBoundary message="Couldn't load Windows MDM." resetKey={device.machineId}>
      <MdmProfilesLoading device={device} />
    </ContentErrorBoundary>
  );
}

function MdmProfilesLoading({ device }: { device: Device }) {
  return (
    <LoadingSuspense label="Loading Windows MDM">
      <MdmProfilesReader device={device} />
    </LoadingSuspense>
  );
}

function MdmProfilesReader({ device }: { device: Device }) {
  if (useLoadingScope()) return <MdmProfilesView device={device} mdm={null} refresh={null} loading />;
  return <MdmProfilesLive device={device} />;
}

function MdmProfilesLive({ device }: { device: Device }) {
  const retryKey = useRetryKey();
  // A retry from the profile's page, or a profile saved or deleted: the device's profiles are read again.
  const changed = useListRefreshEpoch('mdmProfiles');
  const variables = { machineId: device.machineId };
  const data = useLazyLoadQuery<MdmProfilesTabQueryType>(mdmProfilesTabQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const answer = data.device?.mdm ?? null;
  // Without `profiles` it is a record only the page's own read has filled, not this query's answer.
  const mdm = useLastKnown(device.machineId, answer?.profiles ? answer : null);
  // NOT_SUPPORTED, OTHER_MDM and ENROLLMENT_FAILED are spelled alike in both enums, so the state stands in for a
  // status the backend left unset.
  const status = mdm ? (mdm.status ?? mdm.state) : null;
  const unsupported =
    mdm && mdmNotice({ status, notSupportedReason: mdm.notSupportedReason, otherMdmName: mdm.otherMdmName });
  const mdmState = useMdmTabBanner(device, !unsupported);
  const refetchProfiles = useRefetchPage<MdmProfilesTabQueryType>(mdmProfilesTabQuery, variables);
  const refetchBanner = mdmState.refetch;
  const refetch = refetchBanner
    ? () => Promise.all([refetchProfiles(), refetchBanner()]).then(() => undefined)
    : refetchProfiles;
  const { control } = useAutoRefresh({ prefix: REFRESH_PREFIX, refetch });
  if (unsupported) return <MdmNotice title={unsupported.title} body={unsupported.body} />;
  // The banner sits above everything else: the tab waits for its first answer, or it would push the drawn tab down.
  if (mdmState.loading) return <MdmProfilesView device={device} mdm={null} refresh={null} loading />;
  // With Windows MDM on, a failed enrollment is an empty state with the reason Windows gave (Figma 6158:256978).
  if (status === MdmStatus.ENROLLMENT_FAILED && mdmState.enabled) {
    const failed = enrollmentFailedNotice(getDeviceName(device) || 'This device', mdmState.enrollmentError);
    return <MdmNotice title={failed.title} body={failed.body} alert />;
  }
  return (
    <>
      <MdmProfilesView
        device={device}
        mdm={mdm}
        refresh={control}
        loading={false}
        banner={mdmState.banner}
        lastCheckInAt={mdmState.lastCheckInAt ?? mdm?.lastCheckInAt}
        outOfReach={mdmState.enabled && mdmCommandsBlockedReason(status) !== null}
      />
      {mdmState.dialogs}
    </>
  );
}

function MdmNotice({ title, body, alert = false }: { title: string; body: string; alert?: boolean }) {
  const Icon = alert ? AlertTriangleIcon : MonitorIcon;
  return <EmptyState icon={<Icon className="size-6 text-ods-text-secondary" />} title={title} description={body} />;
}

/**
 * The tab's sections: the enrollment and the profiles, or both drawn in the loading scope (`loading`), under the
 * banner of a lock or wipe when there is one. A locked or wiped PC (`outOfReach`) takes no profiles and does not check
 * in again on its own: the profiles are left out and the last check-in is a date, not "2m ago" (Figma 6158:251110,
 * 6158:251194).
 */
function MdmProfilesView({
  device,
  mdm,
  refresh,
  loading,
  banner = null,
  lastCheckInAt = null,
  outOfReach = false,
}: {
  device: Device | null;
  mdm: DeviceMdm | null;
  refresh: UseAutoRefreshReturn['control'] | null;
  loading: boolean;
  banner?: ReactNode;
  lastCheckInAt?: Instant | null;
  outOfReach?: boolean;
}) {
  const hydrated = useHydrated();
  const formatCheckIn = outOfReach ? formatDateTime : formatRelativeTime;
  const machineId = device?.machineId ?? '';
  const rows = mdm?.profiles.map((profile, index): ProfileResultRow => ({
    // A built-in profile has no id, and two can share a name.
    key: profile.profileId ?? `${profile.name}:${index}`,
    profileId: profile.profileId ?? null,
    machineId,
    name: profile.name,
    customer: null,
    status: profile.status,
    detail: profile.detail ?? null,
    updatedAt: profile.updatedAt ?? null,
    incidentId: profile.incidentId ?? null,
  }));

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      {banner}
      <section className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <h3 className="uppercase text-ods-text-secondary text-h5">Enrollment</h3>
        {mdm || loading ? (
          <DetailPanel>
            <DetailRow>
              <InfoCell value={mdm && enrollmentValue(mdm)} label="MDM" loading={loading} />
              <InfoCell
                value={hydrated && mdm ? formatDate(mdm.enrolledAt) : EMPTY_VALUE}
                label="Enrolled on"
                loading={loading}
              />
              <InfoCell
                value={hydrated && lastCheckInAt ? formatCheckIn(lastCheckInAt) : EMPTY_VALUE}
                label="Last MDM check-in"
                loading={loading}
              />
            </DetailRow>
            <DetailRow columns={1}>
              <InfoCell value={device && windowsVersion(device)} label="Windows" loading={loading} />
            </DetailRow>
          </DetailPanel>
        ) : (
          <p className="text-ods-text-secondary">Windows MDM enrollment status is unavailable.</p>
        )}
      </section>
      {!outOfReach && (
        <section className="flex flex-col gap-[var(--spacing-system-s)]">
          <div className="flex flex-wrap items-center justify-between gap-[var(--spacing-system-s)]">
            <h3 className="uppercase text-ods-text-secondary text-h5">Profiles on this device</h3>
            <Button href={routes.monitoring.profiles} variant="outline" size="small">
              Manage Profiles
            </Button>
          </div>
          <MachineProfileResults rows={rows} loading={loading} refresh={refresh} />
        </section>
      )}
    </div>
  );
}
