'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSearchParams } from 'next/navigation';
import { ContentErrorBoundary } from '@/app/components/shared';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import {
  SCHEDULE_RUN_PAGE_CLASS,
  SCHEDULE_RUN_TITLE,
  ScheduleRunDetailsView,
} from '../../schedule/components/schedule-run-details-view';

export default function ScheduleRunDetailsPage() {
  const id = useSearchParams().get('id') ?? '';
  return (
    <ContentErrorBoundary
      // Another record's address (Back, Forward) clears a failed read on its own, with no Try Again (CU-17tkuw6fp20).
      resetKey={id}
      // A run that could not be read: the error under the page's title, so the header keeps its section and crumb
      // (CU-17tkuw6f5mc). Its schedule is not known, so Back's way out is the schedules list.
      fallback={(retry, { isOffline }) => (
        <PageLoadFailure
          title={SCHEDULE_RUN_TITLE}
          listHref={routes.scripts.schedules.list}
          className={SCHEDULE_RUN_PAGE_CLASS}
        >
          <LoadError {...loadErrorProps(isOffline, "Couldn't load this schedule run.", retry)} />
        </PageLoadFailure>
      )}
    >
      <ScheduleRunDetailsView runId={id} />
    </ContentErrorBoundary>
  );
}
