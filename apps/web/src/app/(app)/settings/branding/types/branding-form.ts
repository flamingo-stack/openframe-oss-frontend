import { HEX_PATTERN } from '@flamingo-stack/openframe-frontend-core/utils';
import { z } from 'zod';
import { OPENFRAME_BRAND_COLOR } from './branding';

export const BRANDING_FORM_ID = 'branding-form';

export const PRODUCT_NAME_MIN = 3;
export const PRODUCT_NAME_MAX = 40;

/** The API's own rule (saas-lib `BrandingService`): 3 to 40 characters once trimmed, or nothing. */
export const brandingFormSchema = z.object({
  productName: z
    .string()
    .trim()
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
