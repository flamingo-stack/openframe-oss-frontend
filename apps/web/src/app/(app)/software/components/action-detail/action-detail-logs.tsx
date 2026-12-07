'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { actionDetailLogs_action$key } from '@/__generated__/actionDetailLogs_action.graphql';
import type { ExecutionsTabState } from '@/app/(app)/scripts/shared/components/executions-table';
import { NO_ITEMS } from '@/app/components/shared';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { SoftwareLogsRows, SoftwareLogsTable } from './software-logs-table';

const actionDetailLogsFragment = graphql`
  fragment actionDetailLogs_action on SoftwareActionRun {
    id
  }
`;

interface ActionDetailLogsProps {
  action: actionDetailLogs_action$key | null | undefined;
  state: ExecutionsTabState;
}

/**
 * The run's per-device logs. Renders nothing for an id that isn't a run: the summary reports the miss once. Before
 * the run answers (a loading scope) it draws the table's own loading state: the real header over its loading rows.
 */
export function ActionDetailLogs({ action, state }: ActionDetailLogsProps) {
  const loading = useLoadingScope();
  const data = useFragment(actionDetailLogsFragment, action);
  // The loaded table's auto-refresh picker, on the URL's interval (no timer: the loaded table runs it).
  const { control: refresh } = useAutoRefresh();
  if (loading) {
    return <SoftwareLogsRows allRows={NO_ITEMS} state={state} refresh={refresh} />;
  }
  if (!data) return null;
  return <SoftwareLogsTable actionId={data.id} state={state} />;
}
