import { DocumentIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { runtimeEnv } from '@/lib/runtime-config';

/** Opens the tenant's API reference, from API Keys and Webhooks. */
export const API_DOCUMENTATION_ACTION: PageActionButton = {
  label: 'API Documentation',
  // `currentColor`: the icon's own default is the primary text colour, which would override the button's icon tone.
  icon: <DocumentIcon className="h-5 w-5" color="currentColor" />,
  variant: 'outline',
  // Swagger UI is served by the tenant gateway, not the app bundle. Relative, it resolves against the desktop
  // shell's own origin (`tauri://localhost`), which the shell opens as an in-app window that falls back to the
  // dashboard; on the gateway origin it is off-app, so the shell hands it to the system browser.
  onClick: () =>
    window.open(
      `${runtimeEnv.tenantHostUrl().replace(/\/+$/, '')}/swagger-ui/index.html#/`,
      '_blank',
      'noopener,noreferrer',
    ),
};
