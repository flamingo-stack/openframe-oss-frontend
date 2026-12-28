'use client';

/**
 * Where a page of our sites opens in OpenFrame: this app's routes by the path each page has there, declared ONCE
 * (`openframeRoutes`). The server answers a record with the address of a web page; which of those pages this app has, and
 * at which route of its own, only this app knows (a phone app has no Payment Terms, a workspace may have no security
 * stories), so it is decided here, whichever of our sites the address names.
 *
 *  - `composeContentUrl`, a RECORD (a card, a chip, a search result): on this app's page for it, a relative route that
 *    soft-navigates; one this app has no page for (a case study, a blog post) opens at the server's address, in a new tab.
 *  - `ownPage`, a written ADDRESS (a link in an answer or in a document): the same table. The lib's link decision asks it
 *    for every link (`navigation.ownPage`).
 *
 * A page added to the Help Center is one line in the table, and `own-page.test.ts` fails until it is there.
 *
 * Both `mode: 'host'` runtimes take them from `useOpenframeContentLinks`: `HelpCenterRuntimeProvider` (the `/help-center`
 * subtree) and `OpenframeChatRuntimeProvider` (the app-wide chat).
 *
 * The detail routes are query-param routes (`?slug=`): guide and release slugs are CMS content, so `output: 'export'`
 * cannot prerender a `[slug]` segment, and the native shell answers every unprerendered path with the root
 * `index.html`.
 *
 * `hubspot_ticket_anon` is deliberately not hosted: it is a cross-customer known issue, not the viewer's ticket, so the
 * session-scoped tickets list would answer "No tickets found".
 */

import { getPlatformCanonicalUrl } from '@flamingo-stack/openframe-frontend-core/platform-domains';
import {
  type ComposeContentUrl,
  LEGAL_DOCUMENT_PATHS,
  makeEmbedderComposeContentUrl,
  normalizeCveId,
  type OwnRoutes,
  ownRouteOf,
} from '@flamingo-stack/openframe-frontend-core/utils';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { isBillingHidden } from '@/lib/billing-visibility';
import { isMobileShell } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { KNOWLEDGE_BASE_ROUTE } from './endpoints';
import { shownLegalDocumentTypes } from './legal-documents';

/**
 * The path a page has on our sites → this app's route for it. A page this build answers with a 404 is left out: the phone
 * apps have neither the Payment Terms nor the downloads page, and a workspace without the `opensec` flag has no security
 * stories. Their links open the website, which has all of them.
 */
function openframeRoutes(hasOpensec: boolean): OwnRoutes {
  const pages = routes.helpCenter;
  return {
    '/onboarding-guides': pages.onboardingGuides,
    '/onboarding-guides/:slug': pages.onboardingGuide,
    '/releases': pages.releases,
    '/releases/:slug': pages.release,
    '/knowledge-base': KNOWLEDGE_BASE_ROUTE,
    '/knowledge-base/*': path => `${KNOWLEDGE_BASE_ROUTE}/${path}`,
    '/roadmap': pages.roadmap,
    '/bug-fixes-and-enhancements': pages.bugFixesAndEnhancements,
    // The company site shows the three lists as tabs of one page.
    '/roadmap-and-releases': pages.roadmap,
    '/roadmap-and-releases?tab=roadmap': pages.roadmap,
    '/roadmap-and-releases?tab=delivery': pages.bugFixesAndEnhancements,
    '/roadmap-and-releases?tab=product-releases': pages.releases,
    // Each site has its own FAQs, and this app shows OpenFrame's: another site's list opens there.
    '/faqs': (_matched, site) => (site === null || site === 'openframe' ? pages.faqs : null),
    '/tickets': pages.tickets,
    '/trust-center': pages.trustCenter,
    ...Object.fromEntries(
      shownLegalDocumentTypes(isBillingHidden()).map(docType => [LEGAL_DOCUMENT_PATHS[docType], pages.legal(docType)]),
    ),
    ...(isMobileShell() ? {} : { '/download': routes.settings.downloadApps }),
    ...(hasOpensec
      ? {
          '/stories': pages.securityStories,
          '/stories/:slug': pages.securityStory,
          '/cves/:id': (id: string) => {
            const cveId = normalizeCveId(id);
            return cveId && pages.securityCve(cveId);
          },
        }
      : {}),
  };
}

export interface OpenframeContentLinks {
  composeContentUrl: ComposeContentUrl;
  /** This app's own route of the page an address names, or null: it has none (see the file header). */
  ownPage: (href: string) => string | null;
}

export function openframeContentLinks({ hasOpensec }: { hasOpensec: boolean }): OpenframeContentLinks {
  const ownRoutes = openframeRoutes(hasOpensec);
  return {
    // The content hub, for a record whose row names no address of its own.
    composeContentUrl: makeEmbedderComposeContentUrl({
      contentOrigin: getPlatformCanonicalUrl('flamingo'),
      routes: ownRoutes,
    }),
    ownPage: href => ownRouteOf(href, ownRoutes),
  };
}

/**
 * The links of this workspace. A link in a chat's answer needs an address before the flags answer too: a story then
 * opens on its own site, which has the same story. The in-app address would be a 404 on a workspace without the pages.
 */
export function useOpenframeContentLinks(): OpenframeContentLinks {
  return openframeContentLinks({ hasOpensec: useFeatureFlag('opensec') });
}
