import { MinusIcon, XmarkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { BrandIcon } from '../../../components/previews/brand-icon';

export interface FaeWindowBrand {
  productName: string;
  /** `undefined` = OpenFrame's logo, whatever the name is: Fae falls back one by one. */
  iconUrl: string | undefined;
}

/** The app icon and product name on top of the Fae sidebar: openframe-chat `BrandMark`. */
export function FaeBrandMark({ brand }: { brand: FaeWindowBrand }) {
  return (
    <span className="flex min-w-0 max-w-full items-center gap-[var(--spacing-system-xxs)] text-ods-text-primary">
      <BrandIcon url={brand.iconUrl} className="size-6" rounded />
      <span className="truncate text-wordmark">{brand.productName}</span>
    </span>
  );
}

/** The window's title bar, the Windows way: the icon and the name on the left, the controls on the right. */
export function FaeTitleBar({ brand }: { brand: FaeWindowBrand }) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-[var(--spacing-system-xs)] border-b border-ods-border bg-ods-card px-[var(--spacing-system-sf)] text-ods-text-primary">
      <BrandIcon url={brand.iconUrl} className="size-4" />
      <span className="min-w-0 flex-1 truncate text-h6">{brand.productName}</span>
      <span aria-hidden className="flex items-center gap-[var(--spacing-system-m)] text-ods-text-secondary">
        <MinusIcon className="size-4" />
        <span className="size-3 border border-current" />
        <XmarkIcon className="size-4" />
      </span>
    </div>
  );
}
