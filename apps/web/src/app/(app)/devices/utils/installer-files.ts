import type { ApiResponse } from '@/lib/api-client';
import { presentationFor } from '@/lib/exhaustive-map';

/** saas-api's answer when the tenant's name looks like a brand: this account gets no installer file and no link. */
export const INSTALLER_NOT_AVAILABLE = 'INSTALLER_NOT_AVAILABLE';

export const INSTALLER_NOT_AVAILABLE_MESSAGE = 'Installer files are not available for this account. Contact support.';

/** What the console says for each `code` of saas-api's `ErrorResponse` on the `/api/installer/*` endpoints. */
const ERROR_COPY = {
  [INSTALLER_NOT_AVAILABLE]: INSTALLER_NOT_AVAILABLE_MESSAGE,
  INSTALLER_FILE_UNAVAILABLE: 'The installer could not be made right now. Try again in a few minutes.',
  INSTALLER_LINK_EMAIL_LIMITED: 'Too many emails were sent. Try again later, or copy the link instead.',
  INSTALLER_LINK_EMAIL_UNAVAILABLE: 'Email is not available right now. Copy the link instead.',
  ORGANIZATION_NOT_FOUND: 'This customer no longer exists. Reload the page and choose another.',
} satisfies Record<string, string>;

const FORBIDDEN_COPY = 'Only an admin can manage installer files.';

export class InstallerRequestError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
    this.name = 'InstallerRequestError';
  }
}

/** The error a failed `/api/installer/*` answer stands for, its text chosen by the `code` the backend sent. */
export function installerRequestError(response: ApiResponse<unknown>, fallback: string): InstallerRequestError {
  const body = response.data as { code?: unknown } | undefined;
  const code = typeof body?.code === 'string' ? body.code : null;
  const copy = presentationFor(ERROR_COPY, code) ?? (response.status === 403 ? FORBIDDEN_COPY : null);
  return new InstallerRequestError(copy ?? response.error ?? fallback, code);
}

export function isInstallerNotAvailable(error: unknown): boolean {
  return error instanceof InstallerRequestError && error.code === INSTALLER_NOT_AVAILABLE;
}

/**
 * The file name in a `Content-Disposition` header (RFC 6266: `filename*` before `filename`), or null without one.
 * The installer is saved under the name the server gave it: the name carries the file's install code.
 */
export function attachmentFileName(disposition: string | null | undefined): string | null {
  if (!disposition) return null;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim());
    } catch {
      // A malformed escape: the plain `filename` below is the fallback RFC 6266 provides.
    }
  }
  const name = /filename\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(disposition);
  return name?.[1] ?? name?.[2] ?? null;
}
