'use client';

import { useSearchParams } from 'next/navigation';
import { ContentErrorBoundary, RecordLoadError } from '@/app/components/shared';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { SCHEDULE_RECORD } from '@/app/components/shared/page-records';
import { routes } from '@/lib/routes';
import { SCHEDULE_DEVICES_PAGE_CLASS, SCHEDULE_DEVICES_TITLE } from '../../schedule/components/schedule-devices-frame';
import { ScheduleDevicesView } from '../../schedule/components/schedule-devices-view';

export default function ScheduleDevicesPage() {
  const id = useSearchParams().get('id') ?? '';

  // The view owns its Suspense boundary: while the schedule loads it draws itself without it.
  return (
    <ContentErrorBoundary
      // Another record's address (Back, Forward) clears a failed read on its own, with no Try Again (CU-17tkuw6fp20).
      resetKey={id}
      // A schedule that could not be read (an id that names no schedule throws, it is not a null): the error under the
      // page's title, so the header keeps its section and crumb (CU-17tkuw6f5mc). Back's way out is the schedules list.
      fallback={(retry, { isOffline, error }) => (
        <PageLoadFailure
          title={SCHEDULE_DEVICES_TITLE}
          listHref={routes.scripts.schedules.list}
          className={SCHEDULE_DEVICES_PAGE_CLASS}
        >
          <RecordLoadError
            error={error}
            isOffline={isOffline}
            record={SCHEDULE_RECORD}
            message="Couldn't load this schedule."
            onRetry={retry}
          />
        </PageLoadFailure>
      )}
    >
      <ScheduleDevicesView scheduleId={id} />
    </ContentErrorBoundary>
  );
}
