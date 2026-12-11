'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { type ColumnParent, useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { Component, type ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { scheduleRunCrumbsQuery as ScheduleRunCrumbsQueryType } from '@/__generated__/scheduleRunCrumbsQuery.graphql';
import { routes } from '@/lib/routes';

/**
 * The schedule a run belongs to, by name: a run holds only its schedule's id. The schedule's page reads the same
 * record, so a run opened from it names its schedule from the store.
 */
const scheduleRunCrumbsQuery = graphql`
  query scheduleRunCrumbsQuery($id: ID!) {
    scriptSchedule(id: $id) {
      name
    }
  }
`;

/** A bar where the schedule's level goes, while the run or the schedule is read. */
function loadingLevel(scheduleId: string | undefined): ColumnParent {
  return {
    label: '',
    href: scheduleId ? routes.scripts.schedules.details(scheduleId) : routes.scripts.schedules.list,
    loading: true,
  };
}

/** A schedule that fails to load costs the header its level, never the page. */
class LevelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * A run's schedule as its level in the header's breadcrumbs (CU-17tkuw6e71m): "Scheduled Scripts / <schedule> /
 * Script Schedule Execution Details". `scheduleId`: undefined while the run is read (a bar), `''` for an id that is no
 * run (no level). The schedule loads apart from the run's title, which never waits for it; a bar stands in meanwhile,
 * and a schedule that fails to load (deleted: the field is non-null, so the read fails) leaves the level out.
 */
export function ScheduleRunCrumbs({ scheduleId }: { scheduleId: string | undefined }) {
  if (scheduleId === undefined) return <HeaderLevels parents={[loadingLevel(undefined)]} />;
  if (!scheduleId) return null;
  return (
    <LevelBoundary>
      <ScheduleLevel scheduleId={scheduleId} />
    </LevelBoundary>
  );
}

function ScheduleLevel({ scheduleId }: { scheduleId: string }) {
  return (
    <LoadingSuspense live status={false}>
      <ScheduleLevelReader scheduleId={scheduleId} />
    </LoadingSuspense>
  );
}

function ScheduleLevelReader({ scheduleId }: { scheduleId: string }) {
  // In a loading scope (its boundary's fallback) it draws the bar and reads nothing.
  if (useLoadingScope()) return <HeaderLevels parents={[loadingLevel(scheduleId)]} />;
  return <ScheduleLevelLive scheduleId={scheduleId} />;
}

function ScheduleLevelLive({ scheduleId }: { scheduleId: string }) {
  const { scriptSchedule } = useLazyLoadQuery<ScheduleRunCrumbsQueryType>(
    scheduleRunCrumbsQuery,
    { id: scheduleId },
    { fetchPolicy: 'store-or-network' },
  );
  // Typed non-null, but an answer without the record must cost the level, never the page.
  const name = (scriptSchedule as typeof scriptSchedule | null)?.name;
  const parents: ColumnParent[] = name ? [{ label: name, href: routes.scripts.schedules.details(scheduleId) }] : [];
  return <HeaderLevels parents={parents} />;
}

function HeaderLevels({ parents }: { parents: readonly ColumnParent[] }) {
  useColumnParents(parents);
  return null;
}
