/**
 * Pins what the console makes of the `/api/installer/*` answers (CU-17tkuw6ddrx): the installer keeps the file name
 * the server gave it, and each refusal says what the backend's `code` means, the brand-name block included.
 */

import { describe, expect, it } from 'vitest';
import {
  attachmentFileName,
  INSTALLER_NOT_AVAILABLE_MESSAGE,
  InstallerRequestError,
  installerRequestError,
  isInstallerNotAvailable,
} from './installer-files';

describe('attachmentFileName', () => {
  it('reads the quoted name Spring writes', () => {
    expect(attachmentFileName('attachment; filename="OpenFrame-Setup_acme_Xq7KpL2m.exe"')).toBe(
      'OpenFrame-Setup_acme_Xq7KpL2m.exe',
    );
  });

  it('prefers the encoded name, which carries what the quoted one cannot', () => {
    expect(
      attachmentFileName(
        `attachment; filename="OpenFrame-Setup_a_1.pkg"; filename*=UTF-8''OpenFrame-Setup_%C3%A9_1.pkg`,
      ),
    ).toBe('OpenFrame-Setup_é_1.pkg');
  });

  it('falls back to the plain name when the encoded one is malformed', () => {
    expect(attachmentFileName(`attachment; filename*=UTF-8''bad%E0%A4; filename="OpenFrame-Setup_a_1.pkg"`)).toBe(
      'OpenFrame-Setup_a_1.pkg',
    );
  });

  it('reads an encoded name that carries a language tag', () => {
    expect(attachmentFileName(`attachment; filename*=UTF-8'en'OpenFrame-Setup_%C3%A9_1.pkg`)).toBe(
      'OpenFrame-Setup_é_1.pkg',
    );
  });

  it('reads an unquoted name', () => {
    expect(attachmentFileName('attachment; filename=OpenFrame-Setup_a_1.exe')).toBe('OpenFrame-Setup_a_1.exe');
  });

  it('has no name without the header or without a filename in it', () => {
    expect(attachmentFileName(null)).toBeNull();
    expect(attachmentFileName(undefined)).toBeNull();
    expect(attachmentFileName('attachment')).toBeNull();
  });
});

describe('installerRequestError', () => {
  it('says the account gets no installer files when the tenant name looks like a brand', () => {
    const error = installerRequestError(
      { ok: false, status: 409, data: { code: 'INSTALLER_NOT_AVAILABLE', message: 'x' }, error: 'x' },
      'fallback',
    );
    expect(error.message).toBe(INSTALLER_NOT_AVAILABLE_MESSAGE);
    expect(error.message).toBe('Installer files are not available for this account. Contact support.');
    expect(isInstallerNotAvailable(error)).toBe(true);
  });

  it('words each other refusal by its code', () => {
    const say = (code: string, status: number) =>
      installerRequestError({ ok: false, status, data: { code }, error: 'server text' }, 'fallback').message;
    expect(say('INSTALLER_LINK_EMAIL_LIMITED', 429)).toBe(
      'Too many emails were sent. Try again later, or copy the link instead.',
    );
    expect(say('INSTALLER_LINK_EMAIL_UNAVAILABLE', 503)).toBe(
      'Email is not available right now. Copy the link instead.',
    );
    expect(say('INSTALLER_FILE_UNAVAILABLE', 502)).toBe(
      'The installer could not be made right now. Try again in a few minutes.',
    );
    expect(say('ORGANIZATION_NOT_FOUND', 404)).toBe(
      'This customer no longer exists. Reload the page and choose another.',
    );
  });

  it('says only an admin may manage the files on a 403, and the server text or the fallback otherwise', () => {
    expect(installerRequestError({ ok: false, status: 403, error: 'Forbidden' }, 'fallback').message).toBe(
      'Only an admin can manage installer files.',
    );
    expect(installerRequestError({ ok: false, status: 500, error: 'Boom' }, 'fallback').message).toBe('Boom');
    expect(installerRequestError({ ok: false, status: 0 }, 'fallback').message).toBe('fallback');
  });

  it('never takes an inherited key for a code', () => {
    const error = installerRequestError({ ok: false, status: 400, data: { code: 'toString' }, error: 'Bad' }, 'x');
    expect(error.message).toBe('Bad');
    expect(error.code).toBe('toString');
    expect(isInstallerNotAvailable(error)).toBe(false);
    expect(isInstallerNotAvailable(new InstallerRequestError('x', null))).toBe(false);
    expect(isInstallerNotAvailable(new Error('INSTALLER_NOT_AVAILABLE'))).toBe(false);
  });
});
