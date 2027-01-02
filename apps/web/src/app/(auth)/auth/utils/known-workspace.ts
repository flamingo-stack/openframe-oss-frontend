/**
 * The workspace last found by email on this address: what `useAuth` keeps as `auth:tenantInfo`. A page of our sign-in
 * wrote it, so it is read as data and the caller still checks the host.
 */
export const TENANT_INFO_STORAGE_KEY = 'auth:tenantInfo';

export function readKnownWorkspace(): string | null {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(TENANT_INFO_STORAGE_KEY) ?? 'null');
    if (typeof stored !== 'object' || stored === null || !('tenantDomain' in stored)) return null;
    return typeof stored.tenantDomain === 'string' ? stored.tenantDomain.toLowerCase() : null;
  } catch {
    return null;
  }
}
