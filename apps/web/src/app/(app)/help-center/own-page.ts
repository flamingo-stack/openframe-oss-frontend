'use client';

/**
 * Which pages of our sites this app has itself: its own Help Center, read off the route registry (`routes.helpCenter`),
 * and the hub's list of legal documents. The lib asks this one question of every link it draws, a record's and a written
 * one alike (`navigation.ownPage`), whichever of our sites the address names; any other page opens on its site.
 *
 * A page added to the registry opens here with nothing to add. A page this build answers with a 404 is left out, so its
 * links open the website: the phone apps have neither the Payment Terms nor the downloads page, and a workspace without
 * the `opensec` flag has no security stories.
 */

import {
  DOWNLOAD_PAGE_PATH,
  mountedRoutes,
  type OwnRoutes,
  ownRouteOf,
} from '@flamingo-stack/openframe-frontend-core/utils';
import { useMemo } from 'react';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { isMobileShell } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { type ShownLegalDocument, useShownLegalDocuments } from './legal-documents';

const { root, legal, securityStories, securityStory, securityCve, ...pages } = routes.helpCenter;

export function ownPages(hasOpensec: boolean, legalDocuments: readonly ShownLegalDocument[]): OwnRoutes {
  return {
    ...mountedRoutes(root, { ...pages, ...(hasOpensec ? { securityStories, securityStory, securityCve } : {}) }),
    ...Object.fromEntries(legalDocuments.map(({ route, docType }) => [route, legal(docType)])),
    // Each site writes its own FAQs, and the ones here are OpenFrame's: another site's list opens there.
    '/faqs': (_matched, site) => (site === 'openframe' ? pages.faqs : null),
    ...(isMobileShell() ? {} : { [DOWNLOAD_PAGE_PATH]: routes.settings.downloadApps }),
  };
}

/**
 * This app's own route of the page an address names, or null. Before the flags and the hub's list answer, a story or a
 * legal document opens on its own site, which has the same one.
 *
 * `enabled`: false reads nothing yet (there is no session to read the hub's list with).
 */
export function useOwnPage({ enabled }: { enabled: boolean }): (href: string) => string | null {
  const hasOpensec = useFeatureFlag('opensec');
  const { documents } = useShownLegalDocuments({ enabled });
  return useMemo(() => {
    const own = ownPages(hasOpensec, documents);
    return href => ownRouteOf(href, own);
  }, [hasOpensec, documents]);
}
