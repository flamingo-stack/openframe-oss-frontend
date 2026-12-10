'use client';

import { Refresh02HrIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRef } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared';
import { useAuditLogGate } from '@/app/hooks/use-audit-log-gate';
import { AuditLogList, type AuditLogListRef } from './audit/components/audit-log-list';
import { AUDIT_LOG_SUBTITLE, LogsPageTabBar, useLogsPageTab } from './components/logs-page-tabs';
import { LogsTable, type LogsTableRef } from './components/logs-table';

/**
 * The Logs page: the log lines, and where the audit log is on (`useAuditLogGate`), the Audit log tab beside them. The
 * header is the page's, its Refresh acting on the open tab; each tab's table keeps its own search and filters below
 * the tab bar.
 */
export default function Logs() {
  const gate = useAuditLogGate();
  const { tab, setTab } = useLogsPageTab(gate);
  const logsRef = useRef<LogsTableRef>(null);
  const auditRef = useRef<AuditLogListRef>(null);
  const audit = tab === 'audit';
  // The tab's line under the title once the tab is sure to stay (a link to the tab opened while the gate is read).
  const subtitle = audit && gate === 'on' ? AUDIT_LOG_SUBTITLE : undefined;

  const refresh = () => {
    if (audit) auditRef.current?.refresh();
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
          <LogsPageTabBar gate={gate} tab={tab} onTabChange={setTab} />
          {audit ? (
            <AuditLogList ref={auditRef} scoped={gate === 'loading'} />
          ) : (
            <LogsTable ref={logsRef} showHeader={false} />
          )}
        </PageLayout>
      </ContentErrorBoundary>
    </div>
  );
}
