'use client';

import { RoadmapPage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { EP } from '../endpoints';
import { HELP_CENTER_LEVELS } from '../levels';

/**
 * Roadmap — one-line mount of the lib's ready-made `<RoadmapPage>` (PageLayout
 * chrome + hero + search/status + the self-fetching `RoadmapView`). This page
 * supplies only the `/content`-proxied api routes and the levels above it.
 */
export default function RoadmapRoute() {
  return (
    <RoadmapPage
      shell={false}
      roadmapEndpoint={EP.roadmap}
      buildRefreshUrl={EP.roadmapById}
      voteApiEndpoint={EP.roadmapVote}
      breadcrumbs={HELP_CENTER_LEVELS.roadmap}
    />
  );
}
