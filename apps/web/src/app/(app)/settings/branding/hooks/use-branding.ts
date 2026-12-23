'use client';

import { type QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import { apiClient, requestFailedMessage } from '@/lib/api-client';
import { queryState } from '@/lib/query-state';
import type { GraphqlResponse } from '../../ai-settings/hooks/chat-graphql';
import { GET_BRANDING_QUERY, UPDATE_BRANDING_MUTATION } from '../queries/branding-queries';
import type { BrandIconKey, BrandImage, Branding } from '../types/branding';

interface BrandingGql extends Record<BrandIconKey, BrandImage | null> {
  id: string;
  productName: string | null;
  revision: string;
}

function toBranding(raw: BrandingGql): Branding {
  return {
    productName: raw.productName ?? null,
    icons: {
      appIcon: raw.appIcon ?? null,
      trayIconWindows: raw.trayIconWindows ?? null,
      menuBarIconMacos: raw.menuBarIconMacos ?? null,
    },
    revision: raw.revision,
  };
}

async function readBranding(): Promise<Branding | null> {
  const response = await apiClient.post<GraphqlResponse<{ branding: BrandingGql | null }>>('/chat/graphql', {
    query: GET_BRANDING_QUERY,
  });
  if (!response.ok || !response.data) throw new Error(response.error || 'Failed to load branding');
  if (response.data.errors?.length) throw new Error(response.data.errors.map(e => e.message).join(', '));
  const raw = response.data.data?.branding;
  return raw ? toBranding(raw) : null;
}

export const brandingQueryKeys = { all: ['branding'] as const };

/** The tenant's brand. `null` is an answer: nothing was ever set, every device shows OpenFrame. */
export const brandingQueryOptions = queryOptions({ queryKey: brandingQueryKeys.all, queryFn: readBranding });

export function useBranding({ enabled = true }: { enabled?: boolean } = {}) {
  const result = useQuery({ ...brandingQueryOptions, enabled });
  return { branding: result.data ?? null, ...queryState(result, enabled ? 'open' : 'closed'), refetch: result.refetch };
}

/** For a refusal that came with no reason: what to do, and no cause, which is not known. Short: a toast cuts line four. */
const NAME_NOT_SAVED = 'The name could not be saved. Try again or use a different name.';

/** Saves the product name (`''` clears it) and returns the saved record. Throws the API's own reason, if it gave one. */
export async function updateProductName(productName: string): Promise<Branding | null> {
  const response = await apiClient.post<
    GraphqlResponse<{ updateBranding: { branding: BrandingGql | null; userErrors: { message: string }[] } }>
  >('/chat/graphql', { query: UPDATE_BRANDING_MUTATION, variables: { input: { productName } } });
  if (!response.ok || !response.data) {
    const hasReason = response.error && response.error !== requestFailedMessage(response.status);
    throw new Error(hasReason ? response.error : NAME_NOT_SAVED);
  }
  if (response.data.errors?.length) throw new Error(response.data.errors.map(e => e.message).join(', '));
  const payload = response.data.data?.updateBranding;
  if (payload?.userErrors.length) throw new Error(payload.userErrors.map(e => e.message).join(', '));
  return payload?.branding ? toBranding(payload.branding) : null;
}

const REFRESH_ATTEMPTS = 5;
const REFRESH_DELAY_MS = 1000;

/**
 * Reads the brand again until it carries what was just saved (`isCurrent`). The upload's answer has no hash, and a read
 * may come from a Mongo secondary that is still behind: such an answer is dropped, never cached over what was saved.
 * Gives up quietly and leaves the cached brand stale: the page keeps showing what was saved (`useBrandIcons`), and the
 * next visit reads it again.
 */
export async function refreshBranding(
  queryClient: QueryClient,
  isCurrent: (branding: Branding | null) => boolean,
): Promise<void> {
  const { queryKey } = brandingQueryOptions;
  const updatedAt = () => queryClient.getQueryState(queryKey)?.dataUpdatedAt;
  const startedFrom = updatedAt();
  for (let attempt = 0; attempt < REFRESH_ATTEMPTS; attempt++) {
    if (attempt > 0) await new Promise(resolve => setTimeout(resolve, REFRESH_DELAY_MS));
    const branding = await readBranding().catch(() => undefined);
    // Something newer got there first (another save's own answer): this read may predate it.
    if (updatedAt() !== startedFrom) return;
    if (branding !== undefined && isCurrent(branding)) {
      queryClient.setQueryData(queryKey, branding);
      return;
    }
  }
  await queryClient.invalidateQueries({ queryKey, refetchType: 'none' });
}
