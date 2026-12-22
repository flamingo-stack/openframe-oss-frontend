'use client';

import {
  BoxArchiveIcon,
  BrainIcon,
  ShieldCheckIcon,
  XmarkIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { useMingoContextEntityTypes } from '@/app/(app)/mingo/context/context-sources';
import type { ContextRefWithLabel } from '@/app/(app)/mingo/context/context-types';
import { isMingoHomeHref, messagePageContext, resolvePageContext } from '@/app/(app)/mingo/context/page-context';
import { useMingoContextStore } from '@/app/(app)/mingo/stores/mingo-context-store';
import { useWindowsMdmProfilesGate } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import { isSaasOnboardingRoute } from '@/app/components/app-shell-chrome';
import { useAuditLogGate } from '@/app/hooks/use-audit-log-gate';
import { useIsMobileViewport } from '@/app/hooks/use-is-mobile-viewport';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { navModuleIcon, navModuleOf } from '@/lib/navigation-config';
import { routes } from '@/lib/routes';
import type { ComposerRoute } from './mingo-dock-route';
import { useMingoSheetStore } from './mingo-sheet-store';

/** What a click on the page's chip sends, in a new chat over the page. */
export const PAGE_OVERVIEW_PROMPT = 'Give me an overview of this page';

const ASK_HINT = 'Ask Mingo about this page';

/** Mingo's own pages outside the navigation have no module to take an icon from. */
const NAMED_PAGE_ICONS: Record<string, ReactNode> = {
  [routes.mingo.archive]: <BoxArchiveIcon />,
  [routes.approvals]: <ShieldCheckIcon />,
  [routes.mingo.memory()]: <BrainIcon />,
};

function pageIcon(pathname: string): ReactNode {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path in NAMED_PAGE_ICONS) return NAMED_PAGE_ICONS[path];
  const navModule = navModuleOf(path);
  if (!navModule) return null;
  const Icon = navModuleIcon(navModule);
  return <Icon />;
}

/** A chip's name, cut short in the strip; its tooltip holds the whole of it. */
function ChipLabel({ children }: { children: string }) {
  return <span className="max-w-[220px] truncate">{children}</span>;
}

/**
 * The page the composer's messages are about, at the start of its context strip, drawn as
 * the "Continue …" chip beside it is: the page Mingo is told about with every message
 * (`currentPage`), named as it is told — "Devices", "Settings", and on an entity's page
 * the entity the page shows ("Customer: Default", the `openView` every message carries
 * as `currentView`). A click asks Mingo for an overview of the page. The entity's × takes
 * it out of Mingo's context, as the memory strip's dropdown does; the page itself is
 * always sent, so its chip has none. `onAsk` sends `PAGE_OVERVIEW_PROMPT` in a new chat.
 *
 * Mingo's home and the chat page are no page of their own: their chip is the page their
 * messages are about, the one the chat was opened from — on a phone, the page a new chat
 * was started over — and none when that is the home, a new chat with no page (a desktop's
 * home always is). It is named with that page's record, and offers its ×, exactly as
 * `messagePageContext` sends them: the opener's record, for the chat it was opened with.
 */
export function usePageChip(route: ComposerRoute, onAsk: (prompt: string) => void): ReactNode {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const openView = useMingoContextStore(s => s.openView);
  const recentViews = useMingoContextStore(s => s.recentViews);
  const removeView = useMingoContextStore(s => s.removeView);
  const entityTypes = useMingoContextEntityTypes();
  const profilesGate = useWindowsMdmProfilesGate();
  const auditGate = useAuditLogGate();
  const lastPage = useMingoSheetStore(s => s.lastPage);
  const newChatPage = useMingoSheetStore(s => s.newChatPage);
  const openerDialogId = useMingoSheetStore(s => s.openerDialogId);
  const phone = useIsMobileViewport() === true;

  if (pathname === null) return null;
  const ask = () => onAsk(PAGE_OVERVIEW_PROMPT);

  // A kind behind a module flag that is off is not one Mingo is offered: the page's own chip.
  const entityChip = (view: ContextRefWithLabel | null) => {
    const kind = view ? entityTypes.find(type => type.type === view.type) : undefined;
    if (!view || !kind) return null;
    const label = `${kind.label}: ${view.label}`;
    return (
      <div role="group" aria-label={`Context ${label}`} className="flex shrink-0">
        <Button
          variant="outline"
          size="compact"
          attach="start"
          leftIcon={kind.icon}
          onClick={ask}
          title={`${ASK_HINT}: ${label}`}
          aria-label={`${ASK_HINT}: ${label}`}
        >
          <ChipLabel>{label}</ChipLabel>
        </Button>
        <Button
          variant="outline"
          size="compact"
          attach="end"
          onClick={() => removeView({ type: view.type, id: view.id })}
          aria-label={`Remove ${label}`}
          title={`Remove ${label}`}
          className="shrink-0 px-[var(--spacing-system-xsf)]"
        >
          <XmarkIcon />
        </Button>
      </div>
    );
  };

  if (route === 'home' || route === 'chat') {
    // A SaaS `/onboarding` is Mingo's home on its way there: no page to ask about (CU-17tkuw69uzp).
    if (isSaasOnboardingRoute(pathname)) return null;
    const { href, view } = messagePageContext({
      location: { pathname, search: search ? `?${search}` : '' },
      lastPage,
      phone: phone ? { newChatPage } : undefined,
      openView,
      recentViews,
      dialogId: route === 'chat' ? new URLSearchParams(search).get('id') : null,
      openerDialogId,
      windowsMdmProfiles: profilesGate === 'on',
      auditLog: auditGate === 'on',
    });
    if (isMingoHomeHref(href)) return null;
    return (
      entityChip(view) ?? (
        <PageChip href={href} view={view} onAsk={ask} profilesGate={profilesGate} auditGate={auditGate} />
      )
    );
  }

  return (
    entityChip(openView) ?? (
      <PageChip
        href={search ? `${pathname}?${search}` : pathname}
        view={openView}
        onAsk={ask}
        profilesGate={profilesGate}
        auditGate={auditGate}
      />
    )
  );
}

/** A page's chip, named and marked as Mingo is told about it (`href` with its query, `view` its record). */
function PageChip({
  href,
  view,
  onAsk,
  profilesGate,
  auditGate,
}: {
  href: string;
  view: ContextRefWithLabel | null;
  onAsk: () => void;
  profilesGate: FeatureFlagGate;
  auditGate: FeatureFlagGate;
}) {
  const { currentPage } = resolvePageContext(href, view, {
    windowsMdmProfiles: profilesGate !== 'off',
    auditLog: auditGate !== 'off',
  });
  // Keep the chip in its loading state while a flag determines the page's name (a profile page, the audit log's).
  const loading =
    (profilesGate === 'loading' || auditGate === 'loading') &&
    currentPage.title !== resolvePageContext(href, view).currentPage.title;
  return (
    <Button
      variant="outline"
      size="compact"
      leftIcon={pageIcon(href.split('?')[0])}
      onClick={onAsk}
      title={`${ASK_HINT}: ${currentPage.title}`}
      aria-label={`${ASK_HINT}: ${currentPage.title}`}
      loading={loading}
      className="shrink-0"
    >
      <ChipLabel>{currentPage.title}</ChipLabel>
    </Button>
  );
}
