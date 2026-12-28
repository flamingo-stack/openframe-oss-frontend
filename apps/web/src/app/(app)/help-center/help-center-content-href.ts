'use client';

/**
 * Where the hub's content opens in OpenFrame: the pages this app has for it, named ONCE (`openframePages`), for the two
 * questions a link asks.
 *
 *  - `composeContentUrl`, a RECORD: one this app has a page for (a release or an onboarding guide, a product doc in the
 *    Knowledge Base, the roadmap and delivery lists filtered to an item, the tickets list with a ticket open, an FAQ at
 *    its question, the trust center) opens there, relative, so it soft-navigates; every other record opens the address
 *    the server answers, on the content hub, in a new tab.
 *  - `ownPage`, an ADDRESS: a page that is the same on our sites and here (a legal document, the trust center, the
 *    roadmap, the docs) opens here too, whoever wrote it: a cited website page, a link in an answer or in a document. The
 *    lib's link decision asks it for every link (`navigation.ownPage`).
 *
 * Both `mode: 'host'` runtimes take them from `useOpenframeContentLinks`: `HelpCenterRuntimeProvider` (the `/help-center`
 * subtree) and `OpenframeChatRuntimeProvider` (the app-wide chat), so a page card, a chat card, a chip, a search result
 * and a written link of one page land on one page.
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
  type EmbedderContentRoutes,
  makeEmbedderComposeContentUrl,
  sharedPageHref,
} from '@flamingo-stack/openframe-frontend-core/utils';
import { useMemo } from 'react';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { isBillingHidden } from '@/lib/billing-visibility';
import { isMobileShell } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { KNOWLEDGE_BASE_ROUTE } from './endpoints';
import { shownLegalDocumentTypes } from './legal-documents';

/**
 * The pages this app has. A page this build answers with a 404 is not one of them: the phone apps have neither the
 * Payment Terms nor the downloads page, and a workspace without the `opensec` flag has no security stories. Their links
 * open the website, which has all of them.
 */
function openframePages(hasOpensec: boolean): EmbedderContentRoutes {
  const pages = routes.helpCenter;
  const legalDocuments = shownLegalDocumentTypes(isBillingHidden());
  return {
    onboardingGuides: pages.onboardingGuides,
    onboardingGuide: pages.onboardingGuide,
    releases: pages.releases,
    release: pages.release,
    knowledgeBase: KNOWLEDGE_BASE_ROUTE,
    roadmap: pages.roadmap,
    delivery: pages.bugFixesAndEnhancements,
    faqs: pages.faqs,
    tickets: pages.tickets,
    trustCenter: pages.trustCenter,
    legalDocument: docType => (legalDocuments.includes(docType) ? pages.legal(docType) : null),
    ...(isMobileShell() ? {} : { downloads: routes.settings.downloadApps }),
    ...(hasOpensec
      ? {
          securityStories: pages.securityStories,
          securityStory: pages.securityStory,
          securityCve: pages.securityCve,
        }
      : {}),
  };
}

export interface OpenframeContentLinks {
  composeContentUrl: ComposeContentUrl;
  /** This app's own address of the page an address names, or null: it has none (see the file header). */
  ownPage: (href: string) => string | null;
}

export function openframeContentLinks({ hasOpensec }: { hasOpensec: boolean }): OpenframeContentLinks {
  const pages = openframePages(hasOpensec);
  return {
    // The content hub, for a record whose row names no address of its own.
    composeContentUrl: makeEmbedderComposeContentUrl({
      contentOrigin: getPlatformCanonicalUrl('flamingo'),
      routes: pages,
    }),
    ownPage: href => sharedPageHref(href, pages),
  };
}

/**
 * The links of this workspace. A link in a chat's answer needs an address before the flags answer too: a story then
 * opens on its own site, which has the same story. The in-app address would be a 404 on a workspace without the pages.
 */
export function useOpenframeContentLinks(): OpenframeContentLinks {
  const hasOpensec = useFeatureFlag('opensec');
  return useMemo(() => openframeContentLinks({ hasOpensec }), [hasOpensec]);
}
