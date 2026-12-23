'use client';

import { useLegalDocuments } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ActivityCircleIcon,
  BookBookmarkIcon,
  CompassIcon,
  FileContentIcon,
  LifeBuoyIcon,
  NewspaperIcon,
  QuestionCircleIcon,
  Rocket02Icon,
  RouteArrowIcon,
  ShieldLockIcon,
  WrenchScrewdiverIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { TRUST_CENTER_TITLE } from '@flamingo-stack/openframe-frontend-core/types';
import { isLegalDocumentType } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ComponentType } from 'react';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { useIsMobileShell } from '@/app/hooks/use-is-mobile-shell';
import { isOssTenantMode } from '@/lib/app-mode';
import { STATUS_PAGE_URL } from '@/lib/legal-urls';
import { routes } from '@/lib/routes';
import { SettingMenuItem } from '../../settings/components/setting-menu-item';
import { EP } from '../endpoints';
import { shownLegalDocumentTypes } from '../legal-documents';

type Item = {
  href: string;
  title: string;
  description: string;
  Icon: ComponentType<{ className?: string }>;
};

const ITEMS: Item[] = [
  {
    href: routes.helpCenter.onboardingGuides,
    title: 'Onboarding Guides',
    description: 'Step-by-step product walkthroughs.',
    Icon: CompassIcon,
  },
  {
    href: routes.helpCenter.roadmap,
    title: 'Development Roadmap',
    description: "What we're building next.",
    Icon: RouteArrowIcon,
  },
  {
    href: routes.helpCenter.releases,
    title: 'Product Releases',
    description: 'Version history and release notes.',
    Icon: Rocket02Icon,
  },
  {
    href: routes.helpCenter.bugFixesAndEnhancements,
    title: 'Bug-fixes & Enhancements',
    description: 'Recently shipped fixes and improvements.',
    Icon: WrenchScrewdiverIcon,
  },
  {
    href: routes.helpCenter.tickets,
    title: 'Support Tickets',
    description: 'Open and manage your support tickets.',
    Icon: LifeBuoyIcon,
  },
  {
    href: routes.helpCenter.faqs,
    title: 'FAQs',
    description: 'Quick answers about OpenFrame and how we work.',
    Icon: QuestionCircleIcon,
  },
  {
    href: routes.helpCenter.trustCenter,
    title: TRUST_CENTER_TITLE,
    description: 'Security, compliance and AI governance, continuously monitored.',
    Icon: ShieldLockIcon,
  },
  {
    href: routes.helpCenter.knowledgeBase,
    title: 'Knowledge Base',
    description: 'Comprehensive guides and references for the OpenFrame platform.',
    Icon: BookBookmarkIcon,
  },
];

/** OpenSec's stories, in the grid only where the `opensec` flag is on. */
const SECURITY_STORIES_ITEM: Item = {
  href: routes.helpCenter.securityStories,
  title: 'Security Stories',
  description: 'Software security problems that affect businesses, and what to do about them.',
  Icon: NewspaperIcon,
};

/**
 * The Help Center index grid. Its own items are static, app-owned copy, drawn
 * real in every form. The legal documents are the one read: one card per
 * document on the hub's list (`EP.legalDocuments`), each opening that
 * document's own page. They come last, so the static cards never move when they
 * arrive, and a document the hub publishes later appears with no change here.
 * It switches itself: while the list is read, or in a loading scope (the route
 * drawing itself), the grid draws one card per document type this build shows
 * (`shownLegalDocumentTypes`), each its own skeleton, so the grid does not grow
 * when the documents land.
 */
export function HelpCenterMenu() {
  const { documents, isLoading } = useLegalDocuments({ apiEndpoint: EP.legalDocuments });
  const loading = useLoadingScope() || isLoading;
  const items = useFeatureFlag('opensec') ? [...ITEMS, SECURITY_STORIES_ITEM] : ITEMS;
  // `isBillingHidden()`, through the hook: the grid is prerendered with no shell.
  const shownTypes = shownLegalDocumentTypes(useIsMobileShell());
  // A card for every document on the hub's list that this build has a page for.
  const legal = documents.flatMap(doc =>
    isLegalDocumentType(doc.docType) && shownTypes.includes(doc.docType) ? [{ ...doc, docType: doc.docType }] : [],
  );
  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-m)] content-md:grid-cols-2">
      {items.map(({ href, title, description, Icon }) => (
        <SettingMenuItem
          key={href}
          href={href}
          title={title}
          description={description}
          icon={<Icon className="size-6" />}
        />
      ))}
      <LoadingWhen loading={loading}>
        {(loading ? shownTypes.map(docType => ({ docType, title: '', summary: '' })) : legal).map(doc => (
          <SettingMenuItem
            key={doc.docType}
            href={routes.helpCenter.legal(doc.docType)}
            title={doc.title}
            description={doc.summary}
            icon={<FileContentIcon className="size-6" />}
            listItem
          />
        ))}
      </LoadingWhen>
      {/* The one static card after the legal list, on purpose: the design puts it beside Security Policy, the
          list's last card. It is static copy, drawn real while the list loads, and covers hosted OpenFrame only. */}
      {!isOssTenantMode() && (
        <SettingMenuItem
          href={STATUS_PAGE_URL}
          title="System Status"
          description="Service availability and incident history."
          icon={<ActivityCircleIcon className="size-6" />}
          external
        />
      )}
    </div>
  );
}
