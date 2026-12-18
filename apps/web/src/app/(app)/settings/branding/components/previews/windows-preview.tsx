import {
  Chevron02UpIcon,
  SearchIcon,
  WifiIcon,
  WindowsLogoIcon,
  XmarkIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ReactNode } from 'react';
import { BrandIcon } from '../../../components/previews/brand-icon';
import type { BrandPreview } from '../../types/branding';
import { OsTooltip } from './os-tooltip';

/** A Windows desktop with Fae running: the app icon on the taskbar, drawn edge to edge, and the tray icon beside the clock. */
function WindowsDesktop({ brand, trayTooltip, children }: WindowsDesktopProps) {
  return (
    <div className="flex h-full w-full flex-col bg-gradient-to-br from-ods-bg-surface to-ods-bg text-ods-text-primary">
      <div className="flex min-h-0 flex-1 items-end justify-end p-[var(--spacing-system-s)]">{children}</div>
      <div className="flex h-12 shrink-0 items-center gap-[var(--spacing-system-s)] border-t border-ods-border bg-ods-card px-[var(--spacing-system-s)] text-h6">
        <div className="flex flex-1 items-center justify-end gap-[var(--spacing-system-m)]">
          <WindowsLogoIcon className="size-6" />
          <SearchIcon className="size-5 text-ods-text-secondary" />
          <span className="flex flex-col items-center gap-1">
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

interface WindowsDesktopProps {
  brand: BrandPreview;
  trayTooltip?: boolean;
  children?: ReactNode;
}

export function WindowsPreview({ brand }: { brand: BrandPreview }) {
  return <WindowsDesktop brand={brand} trayTooltip />;
}

/** A Windows notification: it is sent under the product name, with the app icon. */
export function WindowsNotificationPreview({ brand, assistantName }: { brand: BrandPreview; assistantName: string }) {
  return (
    <WindowsDesktop brand={brand}>
      <div className="flex w-[360px] max-w-full flex-col gap-[var(--spacing-system-sf)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-m)]">
        <div className="flex items-center gap-[var(--spacing-system-xs)] text-ods-text-secondary text-h6">
          <BrandIcon url={brand.icons.appIcon} className="size-4" />
          <span className="min-w-0 flex-1 truncate">{brand.productName}</span>
          <XmarkIcon className="size-4 shrink-0" />
        </div>
        <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
          <p className="truncate text-ods-text-primary text-h4">{assistantName} replied</p>
          <p className="text-ods-text-secondary text-h6">
            I signed Outlook out and back in. It should stop asking for your password now.
          </p>
        </div>
      </div>
    </WindowsDesktop>
  );
}
