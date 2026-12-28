import { BrandIcon } from '../../../components/previews/brand-icon';
import type { FaeWindowBrand } from './fae-window-brand';

/** The app icon and product name on top of the Fae sidebar: openframe-chat `BrandMark`. */
export function FaeBrandMark({ brand }: { brand: FaeWindowBrand }) {
  return (
    <span className="flex min-w-0 max-w-full items-center gap-[var(--spacing-system-xxs)] text-ods-text-primary">
      <BrandIcon url={brand.iconUrl} className="size-6" rounded />
      <span className="truncate text-wordmark">{brand.productName}</span>
    </span>
  );
}
