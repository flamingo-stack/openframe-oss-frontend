'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Send01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { webhooksTableQuery as WebhooksQueryType } from '@/__generated__/webhooksTableQuery.graphql';
import { isUnmet } from '@/app/components/access/requirement-tooltip';
import { useRetryKey } from '@/app/components/shared';
import { EmptyState } from '@/app/components/shared/empty-state';
import { LiveTable } from '@/app/components/shared/live-table';
import { renderRowMenuPending } from '@/app/components/shared/row-menu-pending';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useEnableWebhook } from '../../hooks/use-enable-webhook';
import { toWebhookRow, type WebhookRow } from '../../utils/webhook-row';
import { webhookColumns } from './webhook-columns';
import { type OpenWebhookDialog, WebhookRowMenu } from './webhook-row-menu';

/** The webhooks, read whole, and what their dialogs need of the workspace's delivery settings. */
const webhooksTableQuery = graphql`
  query webhooksTableQuery {
    webhookEndpoints {
      ...webhookRow_endpoint
    }
    webhookSettings {
      enabled
      effective {
        timeoutSeconds
        autoDisableAfterSeconds
      }
    }
  }
`;

const NO_VARIABLES = {};
const SKELETON_ROWS = 5;
const STORAGE_KEY = 'settings-webhooks';

interface WebhooksTableProps {
  /** The row's actions are drawn. */
  canManage: boolean;
  /** What they need besides (`useWebhooksAccess`): unmet, the menu says why and the row opens nothing. */
  requires: ActionRequirement;
  onOpen: OpenWebhookDialog;
}

/** The list's loading boundary, the whole output of its own component. */
export function WebhooksTable(props: WebhooksTableProps) {
  return (
    <LoadingSuspense label="Loading webhooks">
      <WebhooksReader {...props} />
    </LoadingSuspense>
  );
}

function WebhooksReader(props: WebhooksTableProps) {
  if (useLoadingScope()) return <LoadingWebhooks canManage={props.canManage} />;
  return <LiveWebhooks {...props} />;
}

function LoadingWebhooks({ canManage }: Pick<WebhooksTableProps, 'canManage'>) {
  const grid = useTableGrid(STORAGE_KEY);
  return (
    <LiveTable
      columns={webhookColumns(canManage ? renderRowMenuPending : null)}
      skeletonRows={SKELETON_ROWS}
      itemName="webhook"
      {...grid}
    />
  );
}

function LiveWebhooks({ canManage, requires, onOpen }: WebhooksTableProps) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<WebhooksQueryType>(webhooksTableQuery, NO_VARIABLES, {
    fetchPolicy: 'store-and-network',
    fetchKey: retryKey,
  });
  const refetch = useRefetchPage<WebhooksQueryType>(webhooksTableQuery, NO_VARIABLES);
  const { control: refresh } = useAutoRefresh({ refetch });
  const enable = useEnableWebhook();
  const grid = useTableGrid(STORAGE_KEY);

  const { enabled, effective } = data.webhookSettings;
  const delivery = {
    enabled,
    timeoutSeconds: effective.timeoutSeconds ?? undefined,
    autoDisableAfterSeconds: effective.autoDisableAfterSeconds ?? undefined,
  };
  // The table keys its row model on the array.
  const rows = useMemo(() => data.webhookEndpoints.map(toWebhookRow), [data.webhookEndpoints]);
  const columns = webhookColumns(
    canManage
      ? webhook => (
          <WebhookRowMenu webhook={webhook} delivery={delivery} requires={requires} onOpen={onOpen} onEnable={enable} />
        )
      : null,
  );
  const table = useDataTable<WebhookRow>({ data: rows, columns, getRowId: row => row.id, enableSorting: false });

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Send01Icon />}
        title="No webhooks yet"
        description="Addresses that get OpenFrame events, such as a new ticket or an incident, will be listed here."
      />
    );
  }
  return (
    <LiveTable
      table={table}
      skeletonRows={SKELETON_ROWS}
      itemName="webhook"
      refresh={refresh}
      onRowClick={canManage && !isUnmet(requires) ? webhook => onOpen({ kind: 'edit', webhook, delivery }) : undefined}
      {...grid}
    />
  );
}
