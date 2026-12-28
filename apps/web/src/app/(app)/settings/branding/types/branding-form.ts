import { HEX_PATTERN } from '@flamingo-stack/openframe-frontend-core/utils';
import { z } from 'zod';
import { OPENFRAME_BRAND_COLOR } from './branding';

export const BRANDING_FORM_ID = 'branding-form';

export const PRODUCT_NAME_MIN = 3;
export const PRODUCT_NAME_MAX = 40;

/** Unicode's separators, control and format characters, and the letters drawn as nothing (Braille blank, Hangul fillers). */
const NOTHING_VISIBLE = /^[\p{Z}\p{Cc}\p{Cf}\u2800\u3164\u115F\u1160\uFFA0]*$/u;

/**
 * The name as it is saved: trimmed, and nothing at all when none of its characters can be seen (`trim` alone keeps a
 * zero-width space). Invisible characters inside a visible name stay: they join emoji. Other clients of the API do not
 * pass here, so the API needs the same rule (saas-lib `BrandingService`): change both together.
 */
export function cleanProductName(name: string): string {
  return NOTHING_VISIBLE.test(name) ? '' : name.trim();
}

/** The API's own length rule (saas-lib `BrandingService`): 3 to 40 characters, or nothing. */
export const brandingFormSchema = z.object({
  productName: z
    .string()
    .overwrite(cleanProductName)
    .refine(
      name => name === '' || (name.length >= PRODUCT_NAME_MIN && name.length <= PRODUCT_NAME_MAX),
      `Use ${PRODUCT_NAME_MIN} to ${PRODUCT_NAME_MAX} characters, or leave it empty for OpenFrame`,
    ),
  color: z.string().regex(HEX_PATTERN, 'Pick a color'),
});

export type BrandingFormValues = z.infer<typeof brandingFormSchema>;

export function brandingFormValues(productName: string | null, color: string | undefined): BrandingFormValues {
  return { productName: productName ?? '', color: color ?? OPENFRAME_BRAND_COLOR };
}

/** One color whatever its case: the picker writes lower case, the API returns what was stored. */
export function isSameColor(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}
