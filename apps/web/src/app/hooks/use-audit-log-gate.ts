'use client';

import { isSaasTenantMode } from '@/lib/app-mode';
import { type FeatureFlagGate, featureFlags } from '@/lib/feature-flags';
import { runtimeEnv } from '@/lib/runtime-config';
import { permissionAllowed } from './permission-allowed';
import { useFeatureFlagGate } from './use-feature-flag';
import { useFeatureWithView } from './use-permission-gate';
import { tableGridEnabled, useTableGridGate } from './use-table-layout';

/**
 * A developer's switch for a local run against an environment whose `audit-log` flag is off:
 * `NEXT_PUBLIC_AUDIT_LOG=true` with `next dev` (the grid needs `NEXT_PUBLIC_DATA_TABLE_GRID=true` the same way).
 * Development builds only, like the grid's switch: a shipped build drops the branch and never reads the variable.
 */
const localOn = (): boolean => process.env.NODE_ENV === 'development' && runtimeEnv.auditLogLocalSwitch();

/**
 * Whether the audit log (the Logs page's Audit log tab, the audit event page, a device's Activity tab and a recording's
 * Audit Log section) is available. Needs a saas tenant (the audit API runs only where the backend's audit switches are
 * on), the `audit-log` flag, the data table grid (the list is drawn in the grid only) and, with roles on, View on the
 * audit log (RBAC, CU-17tkuw6b73x). `'loading'` until all are answered.
 */
export function useAuditLogGate(): FeatureFlagGate {
  const flag = useFeatureFlagGate('audit-log');
  const grid = useTableGridGate();
  const audit = useFeatureWithView(localOn() ? 'on' : flag, 'AUDIT_LOG_VIEW');
  if (!isSaasTenantMode()) return 'off';
  if (audit === 'off' || grid === 'off') return 'off';
  if (audit === 'loading' || grid === 'loading') return 'loading';
  return 'on';
}

/** `useAuditLogGate() === 'on'` outside React (a send's context snapshot); not answered yet reads as off. */
export function auditLogEnabled(): boolean {
  return (
    isSaasTenantMode() &&
    (localOn() || featureFlags.auditLog.enabled()) &&
    tableGridEnabled() &&
    permissionAllowed('AUDIT_LOG_VIEW')
  );
}
