import { XmarkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { BrandIcon } from '../../../components/previews/brand-icon';
import type { BrandPreview } from '../../types/branding';
import { WindowsDesktop } from './windows-desktop';

interface WindowsNotificationPreviewProps {
  brand: BrandPreview;
  assistantName: string;
}

/** A Windows notification: it is sent under the product name, with the app icon. */
export function WindowsNotificationPreview({ brand, assistantName }: WindowsNotificationPreviewProps) {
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
