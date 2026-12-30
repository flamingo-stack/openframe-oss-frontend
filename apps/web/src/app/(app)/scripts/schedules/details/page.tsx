'use client';

import { useSearchParams } from 'next/navigation';
import { ContentErrorBoundary, RecordLoadError } from '@/app/components/shared';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { SCHEDULE_RECORD } from '@/app/components/shared/page-records';
import { routes } from '@/lib/routes';
import { SCHEDULE_TITLE, ScheduleDetailsView } from '../../schedule/components/schedule-details-view';

/** The view's own page padding, its failed state's too. */
const PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

export default function ScheduleDetailsPage() {
  const id = useSearchParams().get('id') ?? '';
  return (
    <ContentErrorBoundary
      // Another record's address (Back, Forward) clears a failed read on its own, with no Try Again (CU-17tkuw6fp20).
      resetKey={id}
      // A schedule that could not be read: the error under the page's title, so the header keeps its section and crumb
      // (CU-17tkuw6egnj). Whether it is archived is not known, so Back's way out is the schedules list.
      fallback={(retry, { isOffline, error }) => (
        <PageLoadFailure title={SCHEDULE_TITLE} listHref={routes.scripts.schedules.list} className={PAGE_CLASS}>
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
      <ScheduleDetailsView scheduleId={id} />
    </ContentErrorBoundary>
  );
}
