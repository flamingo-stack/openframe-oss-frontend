import {
  AppleLogoIcon,
  FolderIcon,
  TrashIcon,
  WifiIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { BrandIcon } from '../../../components/previews/brand-icon';
import { PREVIEW_THEME_CLASSES } from '../../../components/previews/preview-theme';
import type { BrandPreview } from '../../types/branding';
import { FAE_THEMES, type FaeTheme } from '../../utils/brand-contrast';
import { MenuBarShape } from './menu-bar-shape';
import { OsTooltip } from './os-tooltip';

/** A Mac with a dark and one with a light menu bar, the same icon on both. The Dock is drawn once. */
export function MacosPreview({ brand }: { brand: BrandPreview }) {
  return (
    <div className="flex h-full w-full flex-col">
      {FAE_THEMES.map(theme => (
        <MacDesktop key={theme} brand={brand} theme={theme}>
          {theme === 'light' && <Dock appIcon={brand.icons.appIcon} />}
        </MacDesktop>
      ))}
    </div>
  );
}

function MacDesktop({ brand, theme, children }: { brand: BrandPreview; theme: FaeTheme; children: ReactNode }) {
  return (
    <div
      className={cn(
        PREVIEW_THEME_CLASSES[theme],
        'flex min-h-0 flex-1 flex-col justify-between bg-gradient-to-br from-ods-bg-surface to-ods-bg text-ods-text-primary',
      )}
    >
      <div className="flex h-7 shrink-0 items-center gap-[var(--spacing-system-m)] bg-ods-card px-[var(--spacing-system-sf)] text-h6">
        <AppleLogoIcon className="size-4" color="currentColor" />
        <span className="flex-1">Finder</span>
        <span className="relative">
          <MenuBarShape url={brand.icons.menuBarIconMacos} theme={theme} />
          <OsTooltip side="bottom">{brand.productName}</OsTooltip>
        </span>
        <WifiIcon className="size-4" />
        <span className="whitespace-nowrap">Tue 10:42</span>
      </div>
      {children}
    </div>
  );
}

const DOCK_TILE_CLASS = 'flex size-12 items-center justify-center';

/** The Dock with Fae open. */
function Dock({ appIcon }: { appIcon: string | undefined }) {
  return (
    <div className="mx-auto mb-[var(--spacing-system-xs)] flex shrink-0 items-center gap-[var(--spacing-system-xxs)] rounded-md border border-ods-border bg-ods-card px-[var(--spacing-system-xs)] py-[var(--spacing-system-xxs)]">
      <span className={DOCK_TILE_CLASS}>
        <FolderIcon className="size-8 text-ods-text-secondary" />
      </span>
      <span className={DOCK_TILE_CLASS}>
        {/* Fae puts the icon on Apple's grid before it hands it to the Dock: 824 of 1024 px, the rest is margin. */}
        <BrandIcon url={appIcon} className="size-[80.5%]" />
      </span>
      <span className={DOCK_TILE_CLASS}>
        <TrashIcon className="size-8 text-ods-text-secondary" />
      </span>
    </div>
  );
}
