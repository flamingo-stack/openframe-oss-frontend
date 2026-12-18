/**
 * The MSP's brand on the Fae desktop app: one tenant-wide record on the ai-agent (`branding` on `/chat/graphql`), every
 * field empty = OpenFrame's own. The brand color is not in it: it is the tenant's default Accent Color (`ClientView`).
 */

export interface BrandImage {
  imageUrl: string;
  hash: string | null;
}

/** The three icons, each uploaded and cleared through its own REST route. */
export type BrandIconKey = 'appIcon' | 'trayIconWindows' | 'menuBarIconMacos';

export interface Branding {
  productName: string | null;
  icons: Record<BrandIconKey, BrandImage | null>;
  /** Changes on every save; Fae compares it to know its copy is old. */
  revision: string;
}

export const BRAND_ICON_KEYS = ['appIcon', 'trayIconWindows', 'menuBarIconMacos'] as const;

interface BrandIconSpec {
  label: string;
  /** Uploaded with `POST` (multipart `file`), cleared with `DELETE`. */
  endpoint: string;
  /** The smallest side in pixels (the API refuses less). */
  minSize: number;
  /** The rules beside the field. */
  rules: string;
}

export const BRAND_ICONS: Record<BrandIconKey, BrandIconSpec> = {
  appIcon: {
    label: 'App Icon',
    endpoint: '/api/branding/app-icon',
    minSize: 1024,
    rules: 'PNG, square, 1024 × 1024 px or larger, up to 5 MB. Fill the whole square: macOS adds its own margin.',
  },
  trayIconWindows: {
    label: 'Tray Icon · Windows',
    endpoint: '/api/branding/tray-icon-windows',
    minSize: 32,
    rules: 'PNG, square, 32 × 32 px or larger, up to 5 MB. Shown in full color at a small size.',
  },
  menuBarIconMacos: {
    label: 'Menu Bar Icon · macOS',
    endpoint: '/api/branding/menu-bar-icon-macos',
    minSize: 36,
    rules:
      'PNG, square, 36 × 36 px or larger, up to 5 MB, on a transparent background with the details cut out. macOS draws only the shape, in its own color.',
  },
};

export const MAX_ICON_BYTES = 5 * 1024 * 1024;

/**
 * The largest side Fae decodes (openframe-chat `brand.rs`, `MAX_SIDE`): a bigger PNG is dropped on the device, which
 * keeps the OpenFrame icon. The API does not refuse it, so the console does.
 */
export const MAX_ICON_SIZE = 4096;

/** What a device shows for a field nobody has set. */
export const OPENFRAME_PRODUCT_NAME = 'OpenFrame';
export const OPENFRAME_BRAND_COLOR = '#F357BB';

/**
 * The name Fae goes by until the tenant names it (the ai-agent's `AssistantNamePromptResolver`). A color saved before
 * any AI settings exist creates their record, which needs a name: this one keeps the assistant as it is.
 */
export const FAE_ASSISTANT_NAME = 'Fae';

/** What the previews draw: the brand with the unsaved edits on top, `undefined` = OpenFrame's. */
export interface BrandPreview {
  productName: string;
  color: string;
  icons: Record<BrandIconKey, string | undefined>;
}
