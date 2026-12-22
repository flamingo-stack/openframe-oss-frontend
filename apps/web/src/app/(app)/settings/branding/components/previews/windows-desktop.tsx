import {
  Chevron02UpIcon,
  SearchIcon,
  WifiIcon,
  WindowsLogoIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ReactNode } from 'react';
import { BrandIcon } from '../../../components/previews/brand-icon';
import type { BrandPreview } from '../../types/branding';
import { OsTooltip } from './os-tooltip';

interface WindowsDesktopProps {
  brand: BrandPreview;
  trayTooltip?: boolean;
  children?: ReactNode;
}

/** A Windows desktop with Fae running: the app icon on the taskbar, drawn edge to edge, and the tray icon beside the clock. */
export function WindowsDesktop({ brand, trayTooltip, children }: WindowsDesktopProps) {
  return (
    <div className="flex h-full w-full flex-col bg-gradient-to-br from-ods-bg-surface to-ods-bg text-ods-text-primary">
      <div className="flex min-h-0 flex-1 items-end justify-end p-[var(--spacing-system-s)]">{children}</div>
      <div className="flex h-12 shrink-0 items-center gap-[var(--spacing-system-s)] border-t border-ods-border bg-ods-card px-[var(--spacing-system-s)] text-h6">
        <div className="flex flex-1 items-center justify-end gap-[var(--spacing-system-m)]">
          <WindowsLogoIcon className="size-6" />
          <SearchIcon className="size-5 text-ods-text-secondary" />
          <span className="flex flex-col items-center gap-[var(--spacing-system-xxs)]">
            <BrandIcon url={brand.icons.appIcon} className="size-6" />
            <span className="h-0.5 w-4 rounded-full bg-ods-text-secondary" />
          </span>
        </div>
        <div className="flex flex-1 items-center justify-end gap-[var(--spacing-system-sf)]">
          <Chevron02UpIcon className="size-4 text-ods-text-secondary" />
          <span className="relative">
            {trayTooltip && <OsTooltip side="top">{brand.productName}</OsTooltip>}
            <BrandIcon url={brand.icons.trayIconWindows} className="size-4" />
          </span>
          <WifiIcon className="size-4" />
          <span className="whitespace-nowrap">10:42</span>
        </div>
      </div>
    </div>
  );
}
