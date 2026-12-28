'use client';

import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import type { FeatureFlagGate } from '@/lib/feature-flags';

/**
 * The one gate for the Cloud Tenant Management module: every page under
 * `/cloud-tenant-management`. Tri-state on purpose — `'loading'` renders a
 * skeleton, never a 404 (see `use-feature-flag.ts`). The sidebar's "Integrations"
 * item reads the same flag through `NavigationFlags` in `app-layout.tsx`.
 */
export function useTenantManagementGate(): FeatureFlagGate {
  return useFeatureFlagGate('tenant-management');
}

/**
 * Tenant Management Phase 2: `'on'` only while both `tenant-management` and
 * `tenant-management-v2` are. The backend serves the phase-2 schema under the
 * same key, so `'off'` means main's screens and operations (the `v1/` copies).
 * `'loading'` draws the screens the answer keeps in their loading scope, with
 * nothing asked for (`drawsNewForm`: phase 2's on SaaS, which every environment
 * runs). Both flags come from one answer, so they never resolve apart.
 */
export function useTenantManagementV2Gate(): FeatureFlagGate {
  const phase1 = useFeatureFlagGate('tenant-management');
  const phase2 = useFeatureFlagGate('tenant-management-v2');
  if (phase1 === 'loading' || phase2 === 'loading') return 'loading';
  return phase1 === 'on' && phase2 === 'on' ? 'on' : 'off';
}

/**
 * Client identity, phase 1 (CONTRACT.md 0.12 §7): `'on'` only while Tenant Management Phase 2 is on (the profile types
 * reference `DirectoryAccount`) and `client-identity` is. `'on'`: the Users pages read profiles; `'off'`: they are
 * Tenant Management's, on `directoryUsers`, and no identity operation is sent. All three flags come from one answer.
 *
 * TODO(FE question #4, PM): what a tenant with only one of `tenant-management` and `tenant-management-v2` sees. Today
 * such a tenant has no Users page at all (`useTenantManagementV2Gate`), with this flag or without it.
 */
export function useClientIdentityGate(): FeatureFlagGate {
  const tenantManagement = useTenantManagementV2Gate();
  const clientIdentity = useFeatureFlagGate('client-identity');
  if (tenantManagement === 'loading' || clientIdentity === 'loading') return 'loading';
  return tenantManagement === 'on' && clientIdentity === 'on' ? 'on' : 'off';
}
