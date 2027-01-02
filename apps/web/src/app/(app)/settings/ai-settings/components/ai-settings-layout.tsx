'use client';

import { Button, type PageActionButton, PageTrail } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';

/** The page's title, as its heading reads from md up; the header's current crumb. */
const AI_SETTINGS_TITLE = 'Guardrails & AI Settings';

interface AiSettingsLayoutProps {
  children: ReactNode;
  actions?: PageActionButton[];
  selector?: ReactNode;
  /**
   * When true, actions render in a fixed bottom bar on mobile (full-width
   * buttons) instead of icon-only in the header. Use for the edit-mode Save
   * action; leave false when there's a single Edit action.
   */
  mobileBottomActions?: boolean;
  /** The page's heading. Absent: the Settings card's page, "Guardrails & AI Settings" ("AI Settings" below md). */
  title?: string;
  /** The line under the heading. */
  subtitle?: string;
  /**
   * The page sits under Settings (the Settings card's): it has breadcrumbs. A Mingo page is its section's own page,
   * opened from the navigation: it has none, as no section's page has.
   */
  subPage?: boolean;
}

export function AiSettingsLayout({
  children,
  actions,
  selector,
  mobileBottomActions = false,
  title,
  subtitle,
  subPage = true,
}: AiSettingsLayoutProps) {
  const hasActions = !!actions && actions.length > 0;
  const useMobileBottomBar = mobileBottomActions && hasActions;

  // Cancel (outline) first, accent (Save) last — matches the Figma mobile
  // bottom-bar order regardless of how the caller ordered the actions.
  const bottomBarActions = useMobileBottomBar
    ? [...(actions ?? [])].sort((a, b) => {
        if (a.variant === 'accent' && b.variant !== 'accent') return 1;
        if (a.variant !== 'accent' && b.variant === 'accent') return -1;
        return 0;
      })
    : [];

  return (
    <div
      className={cn(
        'flex w-full flex-col px-[var(--spacing-system-l)]',
        useMobileBottomBar ? 'pb-24 md:pb-[var(--spacing-system-l)]' : 'pb-[var(--spacing-system-l)]',
      )}
    >
      <header className="mb-[var(--spacing-system-l)] flex items-end justify-between gap-[var(--spacing-system-m)] pt-[var(--spacing-system-l)]">
        <div className="flex min-w-0 flex-1 flex-col gap-[var(--spacing-system-xs)]">
          {subPage && <PageTrail parents={[]} current={title ?? AI_SETTINGS_TITLE} />}
          <h1 className="truncate text-ods-text-primary text-h2">
            {title ?? (
              <>
                <span className="hidden md:inline">Guardrails &amp; </span>AI Settings
              </>
            )}
          </h1>
          {subtitle && <p className="text-ods-text-secondary text-h6">{subtitle}</p>}
        </div>
        {/* Below md the slot keeps an icon button's height (the lib Button's `icon` size, h-11) whether
            or not one is in it: view mode's Edit is one, edit mode's Save goes to the bottom bar, and
            the title row must not change height between the two. */}
        <div
          data-testid="ai-settings-header-actions"
          className="flex shrink-0 items-center gap-[var(--spacing-system-xs)] max-md:min-h-11"
        >
          {selector}
          {actions?.map((action, idx) => (
            <ResponsiveAction
              key={`${action.label ?? action.ariaLabel ?? 'action'}-${idx}`}
              action={action}
              hideMobileIcon={useMobileBottomBar}
            />
          ))}
        </div>
      </header>

      {children}

      {useMobileBottomBar && (
        // Equal columns, not a flex row: there a button in its reason's box and one without it come out different widths.
        <div className="fixed bottom-0 left-0 right-0 z-50 grid auto-cols-fr grid-flow-col items-start gap-[var(--spacing-system-mf)] border-t border-ods-border bg-ods-card p-[var(--spacing-system-mf)] md:hidden">
          {bottomBarActions.map((action, idx) => (
            <RequirementTooltip
              key={`mobile-${action.label ?? action.ariaLabel ?? 'action'}-${idx}`}
              requires={action.requires}
              className="w-full"
            >
              <Button
                variant={action.variant}
                onClick={action.onClick}
                disabled={action.disabled || isUnmet(action.requires)}
                loading={action.loading}
                fullWidth
              >
                {action.label}
              </Button>
            </RequirementTooltip>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * One header action, a labelled button from md up and an icon below. Drawn with plain `Button`s, which take no
 * `requires`: an unmet requirement (RBAC) disables both and puts the reason in a tooltip, as the lib's page actions do.
 */
function ResponsiveAction({ action, hideMobileIcon }: { action: PageActionButton; hideMobileIcon: boolean }) {
  const disabled = action.disabled || isUnmet(action.requires);
  return (
    <>
      <RequirementTooltip requires={action.requires} className="hidden md:inline-flex">
        <Button
          variant={action.variant}
          onClick={action.onClick}
          disabled={disabled}
          loading={action.loading}
          leftIcon={action.icon}
          className="hidden md:inline-flex"
        >
          {action.label}
        </Button>
      </RequirementTooltip>
      {!hideMobileIcon && (
        <RequirementTooltip requires={action.requires} className="md:hidden">
          <Button
            variant={action.variant}
            onClick={action.onClick}
            disabled={disabled}
            loading={action.loading}
            leftIcon={action.icon}
            size="icon"
            aria-label={action.ariaLabel ?? action.label}
            className="md:hidden [&_svg]:!text-ods-text-primary"
          />
        </RequirementTooltip>
      )}
    </>
  );
}
