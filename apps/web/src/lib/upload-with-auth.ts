import { useCallback, useState } from 'react';
import { clientIdentityHeaders } from './client-identity';
import { runtimeEnv } from './runtime-config';
import { isSessionGone, noteGatewayResponse, SessionGoneError } from './session-health';
import { getAccessTokenSync, isBearerAuthMode } from './token-store';
import { isUpdateRequired, noteUpgradeRequired, UpdateRequiredError } from './version-check';

/**
 * What a refused upload says to the person. The backend answers with its `ErrorResponse` (`{ code, message }`), whose
 * message is written for them ("The icon must be square"); anything else (a proxy's HTML page, an empty body) is named
 * by its status, and the body is never shown.
 */
async function refusalMessage(action: 'uploaded' | 'deleted', response: Response): Promise<string> {
  const body = await response.text().catch(() => '');
  try {
    const message: unknown = (JSON.parse(body) as { message?: unknown } | null)?.message;
    if (typeof message === 'string' && message.trim()) return message;
  } catch {
    // Not JSON: the status line below.
  }
  return `The server answered with error ${response.status}, so the file was not ${action}`;
}

/**
 * Upload a file with authentication (cookies + optional auth headers)
 */
export async function uploadWithAuth(endpoint: string, file: File, fieldName: string = 'file'): Promise<string> {
  if (isUpdateRequired()) throw new UpdateRequiredError();
  if (isSessionGone()) throw new SessionGoneError();

  const formData = new FormData();
  formData.append(fieldName, file);

  const headers: Record<string, string> = clientIdentityHeaders();

  if (isBearerAuthMode()) {
    const accessToken = getAccessTokenSync();
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
  }

  const url = endpoint.startsWith('http')
    ? endpoint
    : endpoint.startsWith('/api')
      ? `${runtimeEnv.tenantHostUrl()}${endpoint}`
      : `${runtimeEnv.tenantHostUrl()}/api${endpoint}`;

  const response = await fetch(url, {
    method: 'POST',
    body: formData,
    credentials: 'include',
    headers,
  });

  if (await noteUpgradeRequired(response)) throw new UpdateRequiredError();
  if (noteGatewayResponse(response)) throw new SessionGoneError();

  if (!response.ok) {
    throw new Error(await refusalMessage('uploaded', response));
  }

  const data = await response.json();

  const uploadedUrl =
    data.url ||
    data.imageUrl ||
    data.file_url ||
    (data.data && data.data.url) ||
    (data.data && data.data.imageUrl) ||
    (data.image && data.image.imageUrl);

  if (!uploadedUrl) {
    throw new Error('No URL returned in upload response');
  }

  return uploadedUrl;
}

/**
 * Delete a file with authentication (cookies + optional auth headers)
 */
export async function deleteWithAuth(endpoint: string): Promise<void> {
  if (isUpdateRequired()) throw new UpdateRequiredError();
  if (isSessionGone()) throw new SessionGoneError();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...clientIdentityHeaders(),
  };

  if (isBearerAuthMode()) {
    const accessToken = getAccessTokenSync();
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
  }

  const url = endpoint.startsWith('http')
    ? endpoint
    : endpoint.startsWith('/api')
      ? `${runtimeEnv.tenantHostUrl()}${endpoint}`
      : `${runtimeEnv.tenantHostUrl()}/api${endpoint}`;

  const response = await fetch(url, {
    method: 'DELETE',
    credentials: 'include',
    headers,
  });

  if (await noteUpgradeRequired(response)) throw new UpdateRequiredError();
  if (noteGatewayResponse(response)) throw new SessionGoneError();

  if (!response.ok) {
    throw new Error(await refusalMessage('deleted', response));
  }
}

/**
 * Hook to handle file uploads with authentication
 * Returns upload function and loading state
 */
export function useAuthenticatedUpload() {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(async (endpoint: string, file: File, fieldName?: string): Promise<string | null> => {
    setIsUploading(true);
    setError(null);

    try {
      const url = await uploadWithAuth(endpoint, file, fieldName);
      return url;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed';
      setError(message);
      return null;
    } finally {
      setIsUploading(false);
    }
  }, []);

  return { upload, isUploading, error };
}
