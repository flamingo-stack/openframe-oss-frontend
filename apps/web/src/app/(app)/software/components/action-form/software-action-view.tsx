'use client';

import {
  type DeviceFilterInput,
  DEVICE_STATUS,
  ErrorBoundary,
  type PackageSearchSlotProps,
  PackageSearchFieldPlaceholder,
  SoftwareActionForm,
  type SoftwareActionKind,
  type SoftwareDeviceScope,
  type SoftwareScheduleTiming,
  earliestScheduleDay,
  getTimeSlotOptions,
  isScheduleStartInPast,
  PAST_START_MESSAGE,
  SCHEDULE_TIME_REFERENCE_OPTIONS,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLeavePage } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useMemo } from 'react';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { ScheduleTimeReference } from '@/generated/schema-enums';
import { drawsNewForm } from '@/lib/feature-flags';
import { routes } from '@/lib/routes';
import { softwareTitleParent } from '../software-column-parents';
import { BundleDevicePicker } from './bundle-device-picker';
import { PackageSearchField } from './package-search-field';
import type { SoftwareActionTitle } from './software-action-title';
import { useDraftBundle } from './use-draft-bundle';
import { useSoftwareActionSubmit } from './use-software-action-submit';

function agentMissing(device: Device): string | undefined {
  return device.machineId ? undefined : 'Agent is not\nconnected';
}

/** Date / Time / Timezone read exactly as a script schedule's start is. */
const SCHEDULE_TIMING: SoftwareScheduleTiming<ScheduleTimeReference> = {
  timeReferenceOptions: SCHEDULE_TIME_REFERENCE_OPTIONS,
  getTimeOptions: getTimeSlotOptions,
  getEarliestDay: earliestScheduleDay,
  getStartError: (date, time, timeReference) =>
    isScheduleStartInPast(date, time, timeReference) ? PAST_START_MESSAGE : undefined,
};

const INITIAL_VALUES = { timeReference: ScheduleTimeReference.SERVER };

/** "Software Name": the catalog search (which owns its loading boundary), behind an error boundary so a failed search does not take the form down. */
function renderPackageSearch({ packageManager, value, onChange }: PackageSearchSlotProps) {
  return (
    // Keyed by catalog: a new package manager starts a new search.
    <ErrorBoundary key={packageManager} fallback={<PackageSearchFieldPlaceholder error="Couldn't search packages." />}>
      <PackageSearchField packageManager={packageManager} value={value} onChange={onChange} />
    </ErrorBoundary>
  );
}

interface ScopedBundleDevicePickerProps {
  osTypesKey: string;
  bundleId: string | null;
  createError: Error | null;
  onRetryCreate: () => void;
}

/**
 * The picker within the form's frame: live devices on the OS the chosen
 * packages install on. Keyed by the OS list's text so a re-render with the
 * same rows keeps the same object: the picker's queries and facets are keyed by it.
 */
function ScopedBundleDevicePicker({ osTypesKey, bundleId, createError, onRetryCreate }: ScopedBundleDevicePickerProps) {
  const scope = useMemo<DeviceFilterInput>(
    () => ({ statuses: [DEVICE_STATUS.MANAGED], osTypes: osTypesKey.split(',') }),
    [osTypesKey],
  );
  return (
    <BundleDevicePicker
      bundleId={bundleId}
      createError={createError}
      onRetryCreate={onRetryCreate}
      scope={scope}
      isDeviceDisabled={agentMissing}
    />
  );
}

/**
 * Install Software (design 591:8524), Update Software (1572:2004) and Update <software> (1577:3):
 * the container of the core library's `SoftwareActionForm`.
 *
 * The packages and the timing are the form's own state; the devices are not.
 * They live on a draft bundle this page opens (`useDraftBundle`) and every
 * assignment edits in place, so the selection is never held in the browser, and
 * submit sends the bundle's id, not a list (`useSoftwareActionSubmit`).
 */
export function SoftwareActionView({
  action,
  software,
  loading = false,
}: {
  /** Install or update: the actions a bundle runs (Adopt has a page of its own, and bundles refuse it). */
  action: SoftwareActionKind;
  /** Update this one title (from its page), the package picked by the server, instead of packages in rows. */
  software?: SoftwareActionTitle;
  /** The module's flag (or the title) has not answered yet: the form draws, the picker does not fetch and nothing submits. */
  loading?: boolean;
}) {
  const cancel = useLeavePage(software ? routes.software.details(software.id) : routes.software.actions);
  // Unanswered, the block keeps its place on SaaS (the flag is on in every environment) and nothing submits: a submit
  // then could leave without the settings it shows.
  const updateSettingsGate = useFeatureFlagGate('software-update-settings');
  // Which defaults Update Settings open on. The form is drawn before the flags answer, and settings the user has not
  // changed follow a late answer: nothing filled in by then is lost.
  const updateNotificationsGate = useFeatureFlagGate('software-update-notifications');
  const { bundleId, deviceCount, createError, retryCreate, markSubmitted } = useDraftBundle({ enabled: !loading });
  const { submit, isSubmitting } = useSoftwareActionSubmit(action, { onSubmitted: markSubmitted });

  // While the flag has not answered there is no draft (`useDraftBundle` is off), so the picker draws its own
  // loading state and fetches nothing.
  const renderDevicePicker = ({ osTypesKey }: SoftwareDeviceScope) => (
    <ScopedBundleDevicePicker
      // A new OS set is a different candidate list, not a refetch of this
      // one: remounting drops straight to the skeleton instead of leaving
      // the previous OS's devices on screen, and addable, while the
      // deferred query catches up. The picker's search and funnels go with
      // it, which is right: they narrowed a list that no longer exists.
      key={osTypesKey}
      osTypesKey={osTypesKey}
      bundleId={bundleId}
      createError={createError}
      onRetryCreate={retryCreate}
    />
  );

  return (
    <SoftwareActionForm<ScheduleTimeReference>
      action={action}
      onCancel={cancel}
      breadcrumbs={software ? [softwareTitleParent(routes.software.details(software.id), software.name)] : []}
      onSubmit={values => submit({ ...values, software, bundleId, deviceCount })}
      submitDisabled={loading || updateSettingsGate === 'loading' || deviceCount === 0}
      submitting={isSubmitting}
      timing={SCHEDULE_TIMING}
      initialValues={INITIAL_VALUES}
      renderPackageSearch={renderPackageSearch}
      renderDevicePicker={renderDevicePicker}
      // The submit sends them as updateSettings + autoUpdate (use-software-action-submit); hidden, the form leaves
      // them undefined and the submit sends neither.
      showUpdateSettings={drawsNewForm(updateSettingsGate)}
      updateUserNotifications={updateNotificationsGate === 'on'}
      // Auto-update is set per title on its own page (design 1569:1890) and the update form has none (1572:2004): an
      // update from rows carries no softwareId, so an auto-update it turned on never showed on the title anyway.
      showAutoUpdate={false}
      software={software}
    />
  );
}
