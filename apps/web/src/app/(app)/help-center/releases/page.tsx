'use client';

import { ProductReleasesListPage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { EP, HELP_CENTER_BASE } from '../endpoints';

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
      basePath={`${HELP_CENTER_BASE}/releases`}
      backButton={{ label: 'Back to Help Center', href: HELP_CENTER_BASE }}
    />
  );
}
