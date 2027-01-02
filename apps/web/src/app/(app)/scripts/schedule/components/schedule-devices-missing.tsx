'use client';

import { NotFoundError } from '@flamingo-stack/openframe-frontend-core';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { SCHEDULE_DEVICES_PAGE_CLASS, SCHEDULE_DEVICES_TITLE } from './schedule-devices-frame';

/**
 * The page for a schedule that is not there: the error under the page's title, so the header keeps its section and
 * crumb (CU-17tkuw6egnj).
 */
export function ScheduleDevicesMissing() {
  return (
    <PageLoadFailure title={SCHEDULE_DEVICES_TITLE} className={SCHEDULE_DEVICES_PAGE_CLASS}>
      <NotFoundError message="Schedule not found" />
    </PageLoadFailure>
  );
}
