import { BRAND_NAME } from '@flamingo-stack/openframe-frontend-core/utils/platform-identity';

/**
 * What search engines, AI engines and link previews read about this app: the site's own title and the two sign-in
 * tabs' (CU-17tkuw6e3gk). Branded and navigational on purpose: flamingo.run is the page that competes for marketing
 * keywords, and OpenFrame is source-available, so neither text says "open source".
 */
export const SIGN_IN_TITLE = `OpenFrame by ${BRAND_NAME}: sign in`;

export const SIGN_IN_DESCRIPTION = `Sign in to OpenFrame, ${BRAND_NAME}'s AI-native platform for MSPs and IT teams. New here? Start at flamingo.run.`;
