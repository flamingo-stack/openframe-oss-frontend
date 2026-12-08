'use client';

import { isSaasTenantMode } from '@/lib/app-mode';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { useFeatureFlagGate } from './use-feature-flag';
import { useTableGridGate } from './use-table-layout';

/**
 * A developer's switch for a local run against an environment whose `audit-log` flag is off:
 * `NEXT_PUBLIC_AUDIT_LOG=true` with `next dev` (the grid needs `NEXT_PUBLIC_DATA_TABLE_GRID=true` the same way).
 * Development builds only, like the grid's switch: a shipped build drops the branch.
 */
const LOCAL_ON = process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_AUDIT_LOG === 'true';

/**
 * Whether the audit log (the Logs page's Audit log tab and the audit event page) is available. Needs a saas tenant
 * (the audit API runs only where the backend's audit switches are on), the `audit-log` flag, and the data table grid
 * (the list is drawn in the grid only). `'loading'` until both flags are answered.
 */
export function useAuditLogGate(): FeatureFlagGate {
  const flag = useFeatureFlagGate('audit-log');
  const grid = useTableGridGate();
  if (!isSaasTenantMode()) return 'off';
  const audit = LOCAL_ON ? 'on' : flag;
  if (audit === 'off' || grid === 'off') return 'off';
  if (audit === 'loading' || grid === 'loading') return 'loading';
  return 'on';
}
