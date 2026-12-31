'use client';
'use no memo';

import { NotFoundError, PageLayout } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ScheduleFormFields,
  type ScheduleScriptSearchSlotProps,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLeavePage } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { type PageActionButton, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ComponentProps, useLayoutEffect, useMemo, useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { useLazyLoadQuery } from 'react-relay';
import type { scriptScheduleDetailRelayQuery as ScheduleDetailQueryType } from '@/__generated__/scriptScheduleDetailRelayQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { HeaderLevels } from '@/app/components/shared/header-levels';
import { SCHEDULE_RECORD } from '@/app/components/shared/page-records';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useSeedForm } from '@/app/hooks/use-seed-form';
import { scriptScheduleDetailRelayQuery } from '@/graphql/scripts/script-schedule-detail-relay';
import { drawsNewForm } from '@/lib/feature-flags';
import { routes } from '@/lib/routes';
import { AVAILABLE_PLATFORMS, DISABLED_PLATFORMS } from '../../shared/utils/script-utils';
import { useEditScheduleForm } from '../hooks/use-edit-schedule-form';
import { type EditScheduleFormData, scheduleToFormValues } from '../types/edit-schedule.types';
import { ScheduleScriptSearch } from './schedule-script-search';

const renderScriptSearch = (field: ScheduleScriptSearchSlotProps) => <ScheduleScriptSearch {...field} />;

/** What the page knows about the record it is editing. */
type ScheduleRecordState =
  { status: 'loading' } | { status: 'missing' } | { status: 'ready'; values: EditScheduleFormData | null };

const RECORD_LOADING: ScheduleRecordState = { status: 'loading' };
/** The create page owns no record: nothing to seed, and the form is live at once. */
const RECORD_NOT_NEEDED: ScheduleRecordState = { status: 'ready', values: null };

/**
 * The page's data island — and it renders NOTHING.
 *
 * While it suspends, the page's form draws itself in a loading scope (the
 * boundary's fallback); once the answer lands the same fields unlock. It reads
 * the schedule and hands it up; the page writes it into the form (see
 * `useSeedForm` for why the WRITE cannot happen here).
 *
 * This is also what removes the last guess from this page. The form BRANCHES on
 * the trigger — a DATE_TIME schedule shows Date / Time / Repeat where an
 * event-driven one collapses that row — and a skeleton had to pick one of the
 * two blind. Coming from the details page the schedule is already in the Relay
 * store, so the seed lands before the first paint and the right branch is simply
 * what gets drawn.
 */
function ScheduleRecordLoader({
  scheduleId,
  onResolved,
}: {
  scheduleId: string;
  onResolved: (state: ScheduleRecordState) => void;
}) {
  const data = useLazyLoadQuery<ScheduleDetailQueryType>(
    scriptScheduleDetailRelayQuery,
    { id: scheduleId },
    { fetchPolicy: 'store-and-network', fetchKey: useRetryKey() },
  );
  const schedule = data.scriptSchedule;

  const values = useMemo(() => (schedule ? scheduleToFormValues(schedule) : null), [schedule]);

  // Layout effect: the page seeds and unlocks the fields before the paint, so a
  // schedule Relay already had in its store is simply there.
  useLayoutEffect(() => {
    onResolved(values ? { status: 'ready', values } : { status: 'missing' });
  }, [values, onResolved]);

  return null;
}

interface ScheduleRecordFieldsProps {
  scheduleId: string | null;
  record: ScheduleRecordState;
  onResolved: (state: ScheduleRecordState) => void;
  showErrors: boolean;
  timeReferenceGate: ComponentProps<typeof ScheduleFormFields>['timeReferenceGate'];
}

/**
 * The form's fields with the record they edit, with their own boundary. The
 * loader suspends on the record; until it lands the reader draws the form in the
 * loading scope (each field its own skeleton), and once the record is seeded the
 * same fields unlock. A schedule that could not be read is an error in the
 * fields' place: the title and what the form holds stay.
 */
function ScheduleRecordFields(props: ScheduleRecordFieldsProps) {
  return (
    <ContentErrorBoundary label="EditSchedule" message="Couldn't load this schedule." record={SCHEDULE_RECORD}>
      <ScheduleRecordFieldsBody {...props} />
    </ContentErrorBoundary>
  );
}

function ScheduleRecordFieldsBody(props: ScheduleRecordFieldsProps) {
  return (
    <LoadingSuspense label="Loading schedule">
      <ScheduleRecordFieldsReader {...props} />
    </LoadingSuspense>
  );
}

/** The schedule being edited, as its level in the header's breadcrumbs; none when it is not there. */
function ScheduleLevel({ scheduleId, record }: { scheduleId: string; record: ScheduleRecordState }) {
  if (record.status === 'missing') return null;
  const name = record.status === 'ready' ? record.values?.name : undefined;
  return (
    <HeaderLevels
      parents={[
        { label: name ?? '', href: routes.scripts.schedules.details(scheduleId), loading: record.status === 'loading' },
      ]}
    />
  );
}

function ScheduleRecordFieldsReader({
  scheduleId,
  record,
  onResolved,
  showErrors,
  timeReferenceGate,
}: ScheduleRecordFieldsProps) {
  // In a loading scope (its boundary's fallback, or an outer loading state) it draws itself with no data and runs no read.
  const waiting = useLoadingScope();
  const level = scheduleId ? (
    <ScheduleLevel scheduleId={scheduleId} record={waiting ? RECORD_LOADING : record} />
  ) : null;
  if (waiting) {
    return (
      <>
        {level}
        <ScheduleFormFields
          showErrors={false}
          disabled
          renderScriptSearch={renderScriptSearch}
          timeReferenceGate={timeReferenceGate}
          platforms={AVAILABLE_PLATFORMS}
          comingSoonPlatforms={DISABLED_PLATFORMS}
        />
      </>
    );
  }
  return (
    <>
      {level}
      {scheduleId && <ScheduleRecordLoader scheduleId={scheduleId} onResolved={onResolved} />}
      {record.status === 'missing' ? (
        <NotFoundError message="Schedule not found" />
      ) : (
        <ScheduleFormFields
          showErrors={showErrors}
          disabled={record.status !== 'ready'}
          renderScriptSearch={renderScriptSearch}
          timeReferenceGate={timeReferenceGate}
          platforms={AVAILABLE_PLATFORMS}
          comingSoonPlatforms={DISABLED_PLATFORMS}
        />
      )}
    </>
  );
}

/**
 * The page around the fields: the title, the action bar and the
 * form instance itself. None of it reads the schedule, so all of it paints on the
 * first render and none of it is ever replaced by a placeholder.
 */
function ScheduleFormPage({ scheduleId }: { scheduleId: string | null }) {
  const { methods, showErrors, handleSave, isSaving, isEditMode, backFallback } = useEditScheduleForm({ scheduleId });
  const handleBack = useLeavePage(backFallback);
  // The Timezone picker's flag. On SaaS it is on in every environment, so the
  // picker has its place from the first frame (`drawsNewForm`) and Save waits for
  // the answer. Elsewhere the fields get the GATE: they lock the timing row while
  // it is unanswered instead of guessing a layout.
  const deviceTimeGate = useFeatureFlagGate('script-schedule-device-time');

  // Nothing to wait for when creating. When editing, the loader below reports in
  // as soon as the schedule is there; until then the fields are locked, and so is
  // Save — it would otherwise act on an empty form and answer a page that is
  // still loading with complaints about fields nobody has seen.
  const [record, setRecord] = useState<ScheduleRecordState>(isEditMode ? RECORD_LOADING : RECORD_NOT_NEEDED);
  const canSave = record.status === 'ready' && deviceTimeGate !== 'loading';

  // Seeded HERE rather than in the island that fetched it: this is the component
  // that owns the form, so its layout effect runs after every field below has
  // subscribed. See `useSeedForm`.
  useSeedForm(methods, record.status === 'ready' ? record.values : null);

  // Save is the only other action, so on a phone the bar would be one full-width
  // button with the way out off-screen at the top of the page — hence the
  // mobile-only Cancel.
  const actions = useMemo<PageActionButton[]>(
    () => [
      { label: 'Cancel', onClick: handleBack, variant: 'outline' as const, showOnlyMobile: true },
      {
        label: isEditMode ? 'Update Schedule' : 'Save & Continue',
        onClick: handleSave,
        variant: 'accent' as const,
        disabled: !canSave || isSaving,
        loading: isSaving,
      },
    ],
    [isEditMode, handleSave, isSaving, handleBack, canSave],
  );

  return (
    <FormProvider {...methods}>
      <PageLayout
        title={isEditMode ? 'Edit Script Schedule' : 'New Script Schedule'}
        breadcrumbs={[]}
        actions={actions}
        actionsVariant="primary-buttons"
        className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      >
        <ScheduleRecordFields
          scheduleId={scheduleId}
          record={record}
          onResolved={setRecord}
          showErrors={showErrors}
          timeReferenceGate={drawsNewForm(deviceTimeGate) ? 'on' : deviceTimeGate}
        />
      </PageLayout>
    </FormProvider>
  );
}

/**
 * Create + edit page for a script schedule (v2, Relay).
 *
 * Keyed by id: the router reuses this route segment when only `?id=` changes, so
 * without the key a hop from schedule A to B would keep A's form state.
 */
export function EditSchedulePage({ scheduleId }: { scheduleId: string | null }) {
  return <ScheduleFormPage key={scheduleId ?? 'new'} scheduleId={scheduleId} />;
}
