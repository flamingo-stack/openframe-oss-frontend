'use client';

import {
  Menu01Icon,
  OpenframeLogoIcon,
  OpenframeTextIcon,
  XmarkIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { HeaderMingoButton } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { MINGO_PART_CLASS } from '@/lib/no-mingo-seed';
import type { CompactDrawer } from './use-compact-drawers';
import { COMPACT_BAND_FLEX } from './use-manhattan-squeeze';

/** One glyph button of the bar, as the sidebars' footer buttons. */
const BAR_BUTTON_CLASS = cn(
  'flex h-full shrink-0 items-center gap-[var(--spacing-system-xsf)] px-[var(--spacing-system-mf)] text-ods-text-primary transition-colors',
  'hover:bg-ods-bg-hover active:bg-ods-bg-active disabled:cursor-not-allowed disabled:opacity-50',
  'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ods-focus',
);

interface ManhattanCompactBarProps {
  /** The sidebar that is out over the centre, as it says itself (`useCompactDrawers`). */
  openDrawer: CompactDrawer | null;
  /** Opens the chats sidebar over the centre, or closes it. */
  onToggleChats: () => void;
  /** Opens the navigation over the centre, or closes it. */
  onToggleNavigation: () => void;
  /** Behind the paywall: the chats are not reachable (the navigation is, as the rails are). */
  chatsDisabled?: boolean;
  /** The person's role has no Mingo: no chats button; the left rail stays beside the page instead of a drawer. */
  noMingo?: boolean;
  /**
   * The window is not read yet (`ManhattanSqueeze.measured`): shown by the stylesheet, in the
   * compact band only, so the first paint there has the bar before the JS knows the form.
   */
  bandOnly?: boolean;
}

/**
 * The Manhattan v2 top bar where the two rails and the centre's 800px do not fit
 * (`ManhattanSqueeze.compact`): Mingo's button at the left opens the chats, the menu
 * button at the right opens the navigation, each as a drawer over the centre — the phone
 * top bar's order (`mobileMenuSide="end"`). The bar stays uncovered over an open drawer, so a
 * second click closes it. From md only: below it the phone top bar serves.
 */
export function ManhattanCompactBar({
  openDrawer,
  onToggleChats,
  onToggleNavigation,
  chatsDisabled = false,
  noMingo = false,
  bandOnly = false,
}: ManhattanCompactBarProps) {
  const navigationOpen = openDrawer === 'navigation';
  return (
    <div
      className={cn(
        'hidden h-14 shrink-0 items-stretch border-b border-ods-border-panel bg-ods-panel',
        bandOnly ? COMPACT_BAND_FLEX : 'md:flex',
      )}
    >
      {/* The chats at the left, as the phone top bar has them: Mingo's button. */}
      {!noMingo && (
        <HeaderMingoButton
          onClick={onToggleChats}
          iconOnly
          // It opens a panel, so it says "expanded" and not the button's own "pressed".
          aria-pressed={undefined}
          aria-expanded={openDrawer === 'chats'}
          disabled={chatsDisabled}
          className={cn('border-r border-ods-border-panel', MINGO_PART_CLASS)}
        />
      )}
      <div className="flex min-w-0 flex-1 items-center gap-[var(--spacing-system-xsf)] px-[var(--spacing-system-mf)]">
        <OpenframeLogoIcon
          secondaryColor="var(--color-accent-primary)"
          className="h-6 w-6 shrink-0"
          color="var(--color-text-primary)"
        />
        <OpenframeTextIcon color="var(--color-text-primary)" className="h-4 w-[87px]" />
      </div>
      <button
        type="button"
        className={cn(BAR_BUTTON_CLASS, 'border-l border-ods-border-panel')}
        onClick={onToggleNavigation}
        aria-label={navigationOpen ? 'Close navigation' : 'Open navigation'}
        aria-expanded={navigationOpen}
        title="Navigation"
      >
        {navigationOpen ? <XmarkIcon size={24} /> : <Menu01Icon size={24} />}
      </button>
    </div>
  );
}
