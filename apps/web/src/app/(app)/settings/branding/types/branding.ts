/**
 * The MSP's brand on the Fae desktop app: one tenant-wide record on the ai-agent (`branding` on `/chat/graphql`), every
 * field empty = OpenFrame's own. The brand color is not in it: it is the tenant's default Accent Color (`ClientView`).
 */

export interface BrandImage {
  imageUrl: string;
  hash: string | null;
}

export const BRAND_ICON_KEYS = ['appIcon', 'trayIconWindows', 'menuBarIconMacos'] as const;

/** The three icons, each uploaded and cleared through its own REST route. */
export type BrandIconKey = (typeof BRAND_ICON_KEYS)[number];

export interface Branding {
  productName: string | null;
  icons: Record<BrandIconKey, BrandImage | null>;
  /** Changes on every save; Fae compares it to know its copy is old. */
  revision: string;
}

interface BrandIconSpec {
  label: string;
  /** Uploaded with `POST` (multipart `file`), cleared with `DELETE`. */
  endpoint: string;
  /** The smallest side in pixels (the API refuses less). */
  minSize: number;
  /** The rules beside the field. */
  rules: string;
}

const BYTES_PER_MB = 1024 * 1024;

/** The largest file the API takes (saas-lib `BrandingIconValidator`). */
export const MAX_ICON_MB = 5;
export const MAX_ICON_BYTES = MAX_ICON_MB * BYTES_PER_MB;

/** A file size as the console states it, `5.3 MB`. */
export const formatMegabytes = (bytes: number) => `${(bytes / BYTES_PER_MB).toFixed(1)} MB`;

/** An icon's rules: the ones every icon shares, from its smallest side and the size limit, then its own `note`. */
function brandIcon({ note, ...spec }: Omit<BrandIconSpec, 'rules'> & { note: string }): BrandIconSpec {
  const { minSize } = spec;
  return { ...spec, rules: `PNG, square, ${minSize} × ${minSize} px or larger, up to ${MAX_ICON_MB} MB. ${note}` };
}

export const BRAND_ICONS: Record<BrandIconKey, BrandIconSpec> = {
  appIcon: brandIcon({
    label: 'App Icon',
    endpoint: '/api/branding/app-icon',
    minSize: 1024,
    note: 'Fill the whole square: macOS adds its own margin.',
  }),
  trayIconWindows: brandIcon({
    label: 'Tray Icon · Windows',
    endpoint: '/api/branding/tray-icon-windows',
    minSize: 32,
    note: 'Shown in full color at a small size.',
  }),
  menuBarIconMacos: brandIcon({
    label: 'Menu Bar Icon · macOS',
    endpoint: '/api/branding/menu-bar-icon-macos',
    minSize: 36,
    note: 'Use a transparent background with the details cut out: macOS draws only the shape, in its own color.',
  }),
};

/**
 * The largest side Fae decodes (openframe-chat `brand.rs`, `MAX_SIDE`): a bigger PNG is dropped on the device, which
 * keeps the OpenFrame icon. The API refuses it as well (saas-lib `BrandingIconValidator`); the console says so before
 * the upload.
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
