/** Open links as this deployment reads them: on the hub beside the sign-in address it is configured with. */
import {
  type AppLink,
  type AppLinkSite,
  appLinkSite,
  parseAppLink,
} from '@flamingo-stack/openframe-frontend-core/app-links';
import { runtimeEnv } from '../runtime-config';

export const ownSite = (): AppLinkSite => appLinkSite(runtimeEnv.sharedHostUrl() || undefined);

/** The open link an address is, or null for any other address. */
export const readOpenLink = (address: string | null | undefined): AppLink | null => parseAppLink(address, ownSite());
