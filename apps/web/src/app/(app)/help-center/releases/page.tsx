'use client';

import { ProductReleasesListPage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { EP } from '../endpoints';
import { HELP_CENTER_LEVELS } from '../levels';

/**
 * Releases LIST — one-line mount of the lib's ready-made `<ProductReleasesListPage>`.
 * A card opens the release the server names, on the in-app detail route
 * (`own-page.ts`).
 */
export default function ReleasesRoute() {
  return (
    <ProductReleasesListPage
      shell={false}
      releasesEndpoint={EP.productReleases}
      breadcrumbs={HELP_CENTER_LEVELS.releases}
    />
  );
}
