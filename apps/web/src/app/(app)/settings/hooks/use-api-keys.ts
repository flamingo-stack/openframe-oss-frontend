'use client';

import { useCallback, useState } from 'react';
import { isGrantRefusal, noteAccessRefused } from '@/lib/access';
import { apiClient } from '@/lib/api-client';

/** Why the backend disabled a key by itself; a key its owner disabled carries none. */
export type ApiKeyDisabledReason = 'OWNER_ACCESS_REDUCED' | 'OWNER_REMOVED' | 'EXPIRED';

/** The customers a key names, by raw organization id; `all` is every one, those added later included. */
export interface ApiKeyCustomers {
  all: boolean;
  organizationIds?: string[] | null;
}

export type ApiKeyRecord = {
  id: string;
  name: string;
  description?: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  lastUsed?: string | null;
  expiresAt?: string | null;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  /** Set for a key the system disabled. An expired key reads `EXPIRED` here while `enabled` may still be true. */
  disabledReason?: ApiKeyDisabledReason | null;
  /** The key's own role (RBAC); null for a key that follows its owner's role and customers. */
  roleId?: string | null;
  /** The key's own customers, with `roleId`. */
  customers?: ApiKeyCustomers | null;
};

/**
 * What a new key is created from. `roleId` and `customers` are left out for a key that follows its owner; a role
 * without `customers` has every customer.
 */
export interface NewApiKey {
  name: string;
  description?: string;
  expiresAt?: string | null;
  roleId?: string;
  customers?: ApiKeyCustomers;
}

/**
 * What a change of a key sends; `expiresAt` is left out when it does not change. An empty `description` takes the old
 * one off: the backend reads a missing one as "no change".
 */
export interface ApiKeyChange {
  name: string;
  description: string;
  expiresAt?: string;
}

/** A key and its secret, which only the answer that creates or regenerates the key holds. */
export interface CreatedApiKey {
  apiKey: ApiKeyRecord;
  fullKey: string;
}

export const KEY_DISABLED_BY_SYSTEM = 'This key was disabled by the system, create a new one';

/**
 * The error of a refused request. Enabling, extending or regenerating a key the system disabled answers 409
 * `ILLEGAL_STATE` with the raw reason in its text, so the app's own sentence replaces it. A refused role or customers
 * says why in the backend's words, and has `/me` read again.
 */
function requestError(res: { status: number; error?: string; data?: unknown }, action: string): Error {
  const code = (res.data as { code?: unknown } | null | undefined)?.code;
  if (isGrantRefusal(code)) noteAccessRefused(null);
  if (res.status === 409 && code === 'ILLEGAL_STATE') return new Error(KEY_DISABLED_BY_SYSTEM);
  return new Error(res.error || `Failed to ${action} (${res.status})`);
}

/** The list with `record` in the place of the key `replacedId`, or at the end when the list has no such key. */
function withKey(items: ApiKeyRecord[], record: ApiKeyRecord, replacedId = record.id): ApiKeyRecord[] {
  if (!items.some(item => item.id === replacedId)) return [...items, record];
  return items.map(item => (item.id === replacedId ? record : item));
}

/**
 * The signed-in person's API keys. Every change puts the key it returned into the list, and a deleted key leaves it, so
 * the list is right even when the read that follows fails.
 */
export function useApiKeys() {
  const [items, setItems] = useState<ApiKeyRecord[]>([]);
  // Loading from the first render: the one caller reads on mount, and an empty first frame reads as "no keys".
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchApiKeys = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<ApiKeyRecord[]>('api/api-keys');
      if (!res.ok || !Array.isArray(res.data)) {
        throw new Error(res.error || `Failed to load API keys (${res.status})`);
      }
      setItems(res.data);
      return res.data;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to load API keys';
      setError(msg);
      throw e;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const createApiKey = useCallback(async ({ name, description, expiresAt, roleId, customers }: NewApiKey) => {
    const payload = {
      name,
      description: description || undefined,
      expiresAt: expiresAt ?? null,
      ...(roleId && { roleId, customers }),
    };
    const res = await apiClient.post<CreatedApiKey>('api/api-keys', payload);
    if (!res.ok || !res.data) throw requestError(res, 'create API key');
    const created = res.data;
    setItems(prev => withKey(prev, created.apiKey));
    return created;
  }, []);

  const updateApiKey = useCallback(async (id: string, data: ApiKeyChange) => {
    const payload = {
      name: data.name,
      description: data.description,
      expiresAt: data.expiresAt,
    };
    const res = await apiClient.put<ApiKeyRecord>(`api/api-keys/${encodeURIComponent(id)}`, payload);
    if (!res.ok || !res.data) throw requestError(res, 'update API key');
    const updated = res.data;
    setItems(prev => withKey(prev, updated));
    return updated;
  }, []);

  /** A new key and secret in place of `id`, which is deleted. Without `expiresAt` the new key keeps the old expiry. */
  const regenerateApiKey = useCallback(async (id: string, expiresAt?: string) => {
    const res = await apiClient.post<CreatedApiKey>(
      `api/api-keys/${encodeURIComponent(id)}/regenerate`,
      expiresAt ? { expiresAt } : undefined,
    );
    if (!res.ok || !res.data) throw requestError(res, 'regenerate API key');
    const regenerated = res.data;
    setItems(prev => withKey(prev, regenerated.apiKey, id));
    return regenerated;
  }, []);

  const setApiKeyEnabled = useCallback(async (id: string, enabled: boolean) => {
    const res = await apiClient.put<ApiKeyRecord>(`api/api-keys/${encodeURIComponent(id)}`, { enabled });
    if (!res.ok || !res.data) throw requestError(res, `${enabled ? 'enable' : 'disable'} API key`);
    const updated = res.data;
    setItems(prev => withKey(prev, updated));
    return updated;
  }, []);

  /** Deletes the key and its statistics for good. */
  const deleteApiKey = useCallback(async (id: string) => {
    const res = await apiClient.delete(`api/api-keys/${encodeURIComponent(id)}`);
    if (!res.ok) throw requestError(res, 'delete API key');
    setItems(prev => prev.filter(item => item.id !== id));
  }, []);

  return {
    items,
    isLoading,
    error,
    fetchApiKeys,
    createApiKey,
    updateApiKey,
    regenerateApiKey,
    setApiKeyEnabled,
    deleteApiKey,
  };
}
