'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { formatCount } from '@/lib/format-number';
import { saveBlobToDevice } from '@/lib/native-files';
import { pluralNoun } from '@/lib/pluralize';
import type { InstallerPlatform } from '../utils/device-command-utils';
import {
  attachmentFileName,
  InstallerRequestError,
  installerRequestError,
  isInstallerNotAvailable,
} from '../utils/installer-files';
import { deviceQueryKeys } from '../utils/query-keys';

/**
 * saas-api fetches the release and stamps a fresh install code into it before it answers with the whole file, so the
 * answer can take far longer than an ordinary request.
 */
const INSTALLER_DOWNLOAD_TIMEOUT_MS = 5 * 60_000;

interface InstallerFileCallbacks {
  /** The backend refused because the tenant's name looks like a brand: no file or link will be made for it. */
  onUnavailable?: () => void;
}

/** How many installer files and links of the customer still work. Files and links are counted together. */
export function useActiveInstallerFiles(organizationId: string) {
  return useQuery({
    queryKey: deviceQueryKeys.installerActiveFiles(organizationId),
    queryFn: async () => {
      const params = new URLSearchParams({ organizationId });
      const response = await apiClient.get<{ count: number }>(`/api/installer/active-files?${params}`);
      if (!response.ok || typeof response.data?.count !== 'number') {
        throw installerRequestError(response, 'Could not read the installer files.');
      }
      return response.data.count;
    },
    enabled: organizationId !== '',
  });
}

export interface DownloadInstallerInput {
  organizationId: string;
  platform: InstallerPlatform;
}

/**
 * Download Installer: every call makes a new installer, with a new install code, for the customer. Fetched rather
 * than linked: a link cannot show the backend's refusal, and the desktop shell's bearer token never reaches one.
 */
export function useDownloadInstaller({ onUnavailable }: InstallerFileCallbacks = {}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ organizationId, platform }: DownloadInstallerInput) => {
      const params = new URLSearchParams({ organizationId, platform });
      const response = await apiClient.requestBlob(`/api/installer/download?${params}`, {
        method: 'GET',
        headers: { Accept: 'application/octet-stream, application/json' },
        timeoutMs: INSTALLER_DOWNLOAD_TIMEOUT_MS,
      });
      if (!response.ok || !response.data) throw installerRequestError(response, 'Could not download the installer.');
      const fileName = attachmentFileName(response.headers?.get('Content-Disposition'));
      if (!fileName) {
        throw new InstallerRequestError(
          'The installer came without its file name, so it was not saved. Try again.',
          null,
        );
      }
      saveBlobToDevice(response.data, fileName);
      return fileName;
    },
    onSuccess: fileName => toast({ title: 'Installer downloaded', description: fileName, variant: 'success' }),
    onError: error => {
      if (isInstallerNotAvailable(error)) onUnavailable?.();
      toast({ title: 'Download failed', description: error.message, variant: 'destructive' });
    },
    onSettled: (_fileName, _error, { organizationId }) =>
      queryClient.invalidateQueries({ queryKey: deviceQueryKeys.installerActiveFiles(organizationId) }),
  });
}

export interface CreateInstallerLinkInput {
  organizationId: string;
  /** Emails the link to this address as well. */
  email?: string;
}

export interface InstallerLink {
  /** The public download page, `https://<tenant>/install/?token=<token>`. */
  link: string;
  emailed: boolean;
}

/**
 * Send to Client: every call makes a new link (a new install code), and emails it when given an address. A failed
 * email says so here; a link made for copying is the copy's to report, which names the backend's reason too.
 */
export function useCreateInstallerLink({ onUnavailable }: InstallerFileCallbacks = {}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ organizationId, email }: CreateInstallerLinkInput) => {
      const response = await apiClient.post<InstallerLink>(
        '/api/installer/links',
        email ? { organizationId, email } : { organizationId },
      );
      if (!response.ok || !response.data?.link) throw installerRequestError(response, 'Could not make the link.');
      return response.data;
    },
    onSuccess: ({ emailed }, { email }) => {
      if (emailed && email) toast({ title: 'Link sent', description: `Sent to ${email}`, variant: 'success' });
    },
    onError: (error, { email }) => {
      if (isInstallerNotAvailable(error)) onUnavailable?.();
      if (email) toast({ title: 'Email not sent', description: error.message, variant: 'destructive' });
    },
    onSettled: (_link, _error, { organizationId }) =>
      queryClient.invalidateQueries({ queryKey: deviceQueryKeys.installerActiveFiles(organizationId) }),
  });
}

export interface RevokeInstallerFilesInput {
  organizationId: string;
  customerName: string;
}

/** Revoke All Files: every installer file and link of the customer stops working at once. Its devices stay. */
export function useRevokeAllInstallerFiles() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ organizationId }: RevokeInstallerFilesInput) => {
      const response = await apiClient.post<{ revoked: number }>('/api/installer/revoke-all', { organizationId });
      if (!response.ok || typeof response.data?.revoked !== 'number') {
        throw installerRequestError(response, 'Could not revoke the installer files.');
      }
      return response.data.revoked;
    },
    onSuccess: (revoked, { customerName }) =>
      toast({
        title: 'Installer files revoked',
        description: `${formatCount(revoked)} ${pluralNoun(revoked, 'file or link', 'files and links')} for ${customerName} stopped working.`,
        variant: 'success',
      }),
    onError: error => toast({ title: 'Revoke failed', description: error.message, variant: 'destructive' }),
    onSettled: (_revoked, _error, { organizationId }) =>
      queryClient.invalidateQueries({ queryKey: deviceQueryKeys.installerActiveFiles(organizationId) }),
  });
}
