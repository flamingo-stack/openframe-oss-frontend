'use client';

import { SecurityStoriesListPage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { EP } from '../endpoints';
import { HELP_CENTER_LEVELS } from '../levels';

/** OpenSec's security stories: the lib's list page. A card opens the in-app story (`own-page.ts`). */
export default function SecurityStoriesRoute() {
  return (
    <SecurityStoriesListPage
      shell={false}
      storiesEndpoint={EP.securityStories}
      breadcrumbs={HELP_CENTER_LEVELS.securityStories}
    />
  );
}
