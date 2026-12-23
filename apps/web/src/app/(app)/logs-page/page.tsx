'use client';

import { Refresh02HrIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRef } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared';
import { useAuditLogGate } from '@/app/hooks/use-audit-log-gate';
import { useFeatureWithView } from '@/app/hooks/use-permission-gate';
import { useClientIdentityGate } from '../cloud-tenant-management/components/shared/use-tenant-management-gate';
import {
  ACCESS_CHANGES_SUBTITLE,
  AccessChangesList,
  type AccessChangesListRef,
} from './access-changes/components/access-changes-list';
import { AuditLogList, type AuditLogListRef } from './audit/components/audit-log-list';
import { AUDIT_LOG_SUBTITLE, LogsPageTabBar, type LogsPageGates, useLogsPageTab } from './components/logs-page-tabs';
import { LogsTable, type LogsTableRef } from './components/logs-table';

/**
 * The Logs page: the log lines, and beside them the Audit log tab where the audit log is on (`useAuditLogGate`) and
 * the Access changes tab where client identity is (`useClientIdentityGate`), each for a person with the View its
 * requests need. The header is the page's, its Refresh
 * acting on the open tab; each tab's table keeps its own search and filters below the tab bar.
 */
export default function Logs() {
  const gates: LogsPageGates = {
    audit: useAuditLogGate(),
    accessChanges: useFeatureWithView(useClientIdentityGate(), 'CLOUD_TENANTS_VIEW'),
  };
  const { tab, setTab } = useLogsPageTab(gates);
  const logsRef = useRef<LogsTableRef>(null);
  const auditRef = useRef<AuditLogListRef>(null);
  const accessChangesRef = useRef<AccessChangesListRef>(null);
  // The tab's line under the title once the tab is sure to stay (a link to the tab opened while its gate is read).
  let subtitle: string | undefined;
  if (tab === 'audit' && gates.audit === 'on') subtitle = AUDIT_LOG_SUBTITLE;
  if (tab === 'access-changes' && gates.accessChanges === 'on') subtitle = ACCESS_CHANGES_SUBTITLE;

  const refresh = () => {
    if (tab === 'audit') auditRef.current?.refresh();
    else if (tab === 'access-changes') accessChangesRef.current?.refresh();
    else logsRef.current?.refresh();
  };

  return (
    <div className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]">
      <ContentErrorBoundary title="Logs" message="Couldn't load logs.">
        <PageLayout
          title="Logs"
          subtitle={subtitle}
          actions={[
            {
              label: 'Refresh',
              variant: 'outline',
              icon: <Refresh02HrIcon size={24} className="text-ods-text-secondary" />,
              onClick: refresh,
            },
          ]}
        >
          <LogsPageTabBar gates={gates} tab={tab} onTabChange={setTab} />
          {tab === 'audit' && <AuditLogList ref={auditRef} scoped={gates.audit === 'loading'} />}
          {tab === 'access-changes' && (
            <AccessChangesList ref={accessChangesRef} scoped={gates.accessChanges === 'loading'} />
          )}
          {tab === 'logs' && <LogsTable ref={logsRef} showHeader={false} />}
        </PageLayout>
      </ContentErrorBoundary>
    </div>
  );
}
