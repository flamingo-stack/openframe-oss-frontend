import { OpenframeLogoIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Image } from '@flamingo-stack/openframe-frontend-core/embed-shims';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';

interface BrandIconProps {
  /** `undefined` = OpenFrame's logo. */
  url: string | undefined;
  /** The icon's size, and the padding of its tile where it has one. */
  className?: string;
  /** One color for the whole OpenFrame logo, as macOS draws a menu bar icon. */
  mono?: boolean;
  /** Fae rounds the icon it draws itself (the lib's `img` rule); the taskbar, the Dock and the menu bar never do. */
  rounded?: boolean;
}

/** An MSP's icon the size a device draws it at, whole (never cropped), or OpenFrame's logo in its place. */
export function BrandIcon({ url, className, mono = false, rounded = false }: BrandIconProps) {
  if (!url) {
    return (
      <OpenframeLogoIcon
        aria-hidden
        className={cn('shrink-0', className)}
        color="var(--color-text-primary)"
        // The logo's own yellow, not the accent: in a Fae preview the accent is the customer's brand color.
        secondaryColor={mono ? 'var(--color-text-primary)' : 'var(--ods-open-yellow-base)'}
      />
    );
  }
  return (
    <span className={cn('relative block shrink-0', className)}>
      {/* The preview's own `blob:` URL or the gateway's picture: no optimizer can fetch either. */}
      <Image src={url} alt="" fill unoptimized className={cn('object-contain', !rounded && 'rounded-none')} />
    </span>
  );
}
