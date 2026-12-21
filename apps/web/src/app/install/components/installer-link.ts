import type { InstallerPlatform } from '@/app/(app)/devices/utils/device-command-utils';
import { apiClient } from '@/lib/api-client';
import { runtimeEnv } from '@/lib/runtime-config';

/** saas-api's link tokens: 32 letters and digits. Anything else is no link, and the page asks the backend nothing. */
export const INSTALLER_TOKEN_PATTERN = /^[A-Za-z0-9]{32}$/;

export class InstallerLinkError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'InstallerLinkError';
  }
}

/**
 * Who sent the link (the MSP's name). saas-api answers a revoked link and an unknown one alike, with a 404, and
 * limits how often one address may ask (429).
 */
export async function fetchInstallerLinkInfo(token: string): Promise<{ mspName: string }> {
  const response = await apiClient.get<{ mspName?: unknown }>(`/api/installer/file/${token}/info`, {
    // A public endpoint read by a visitor with no session: there is no session and no subscription to wait for.
    skipAuth: true,
    skipSessionGate: true,
  });
  if (!response.ok || typeof response.data?.mspName !== 'string') {
    throw new InstallerLinkError(response.status, response.error ?? 'The link could not be read.');
  }
  return { mspName: response.data.mspName };
}

/** The installer the link stands for, for one platform: a plain link, the file saved under the name the server gives. */
export function installerFileUrl(token: string, platform: InstallerPlatform): string {
  const base = runtimeEnv.tenantHostUrl().replace(/\/+$/, '');
  return `${base}/api/installer/file/${token}?${new URLSearchParams({ platform })}`;
}
