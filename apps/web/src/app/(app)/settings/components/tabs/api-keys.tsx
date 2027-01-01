/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import { PlusCircleIcon, KeyIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  AutoRefreshControl,
  DataTable,
  type DataTableSettings,
  type PageActionButton,
  PageLayout,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { backendRunsRoles, useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { EmptyState, oneLineEmptyState } from '@/app/components/shared/empty-state';
import { loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { useRolesGate } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { getErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { ApiAccessTabs } from '../../components/api-access-tabs';
import { API_DOCUMENTATION_ACTION } from '../../components/api-documentation-action';
import { apiKeyColumns, type KeyRow } from '../../components/api-key-columns';
import { ApiKeyCreatedModal } from '../../components/api-key-created-modal';
import { ApiKeyDetailsModal } from '../../components/api-key-details-modal';
import { ApiKeyRowMenu } from '../../components/api-key-row-menu';
import { CreateApiKeyModal } from '../../components/create-api-key-modal';
import { DeleteApiKeyModal } from '../../components/delete-api-key-modal';
import { DisableApiKeyModal } from '../../components/disable-api-key-modal';
import { EditApiKeyModal } from '../../components/edit-api-key-modal';
import { RegenerateApiKeyModal } from '../../components/regenerate-api-key-modal';
import { type ApiKeyRecord, type CreatedApiKey, useApiKeys } from '../../hooks/use-api-keys';
import { useKeyAccess } from '../../hooks/use-key-access';

/**
 * Rows the loading table holds (placeholder rows, drawn with their real cells): the list is read whole, so this is the
 * body's own default count (the lib's `DATA_TABLE_SKELETON_ROWS`), stated here so the rows and the body agree.
 */
const API_KEYS_SKELETON_ROWS = 10;

/**
 * The grid table's settings: the gear's menu of columns, with the viewer's layout (hidden columns, their order,
 * resized widths) kept in the browser under this table's own key.
 */
const API_KEYS_TABLE_SETTINGS: DataTableSettings = { storageKey: 'settings-api-keys' };

export function ApiKeysTab() {
  const handleBack = useSafeBack(routes.settings.root());
  // The grid table, behind the app's one table flag; card rows while it is off.
  const tableGate = useTableGridGate();
  const { toast } = useToast();
  const {
    items,
    isLoading,
    error,
    fetchApiKeys,
    createApiKey,
    updateApiKey,
    regenerateApiKey,
    setApiKeyEnabled,
    deleteApiKey,
  } = useApiKeys();
  // The keys are read whole: a tick reads them again, keeping them on screen (the page's only table: `refresh`).
  const { control: refresh } = useAutoRefresh({ refetch: fetchApiKeys });
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null);
  const [isCreatedOpen, setIsCreatedOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<ApiKeyRecord | null>(null);
  const [isRegenOpen, setIsRegenOpen] = useState(false);
  const [isDisableOpen, setIsDisableOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  // The switch the backend's own rule reads: with roles on it refuses a key without an expiry, or with one over a year
  // ahead. The page mounts once `/me` has answered (`AreaGate`), so there is no loading state to draw.
  const rolesOn = backendRunsRoles(useAuthSession().me);
  // A key's role and customers, once roles are drawn; null until then, and nothing on the page says a word of them.
  // The person's own keys need no more than seeing this page (API keys View), so no action here asks for Manage.
  const rolesGate = useRolesGate();
  const rolesDrawn = rolesGate === 'on';
  const accessOf = useKeyAccess(items, rolesDrawn);
  // The dialogs follow the list: a key that expired while one was open changes there too. The key it was opened with
  // stands in once the list has it no more (a regenerated or deleted key, through the closing animation).
  const activeKey = items.find(({ id }) => id === selectedKey?.id) ?? selectedKey;
  const activeAccess = activeKey && accessOf ? accessOf(activeKey) : null;

  /**
   * Reads the list again without waiting. The hook rethrows, and that failure is the list's alone (`error`, in the
   * table's empty state): it never undoes or hides what the person just did.
   */
  const refreshList = useCallback(() => {
    fetchApiKeys().catch(() => {});
  }, [fetchApiKeys]);

  useEffect(refreshList, [refreshList]);

  const openDetails = useCallback((apiKey: ApiKeyRecord) => {
    setSelectedKey(apiKey);
    setDetailsOpen(true);
  }, []);

  // Enabling is applied immediately; disabling goes through a confirmation modal.
  const enableApiKey = useCallback(
    async (apiKey: ApiKeyRecord) => {
      try {
        await setApiKeyEnabled(apiKey.id, true);
        toast({ title: 'API Key Enabled', description: `${apiKey.name} is active again.`, variant: 'success' });
      } catch (err) {
        toast({ title: 'Error', description: getErrorMessage(err), variant: 'destructive' });
      }
      refreshList();
    },
    [setApiKeyEnabled, refreshList, toast],
  );

  const renderRowMenu = useCallback(
    (apiKey: ApiKeyRecord) => (
      <ApiKeyRowMenu
        apiKey={apiKey}
        onDetails={openDetails}
        onEdit={key => {
          setSelectedKey(key);
          setIsEditOpen(true);
        }}
        onRegenerate={key => {
          setSelectedKey(key);
          setIsRegenOpen(true);
        }}
        onDisable={key => {
          setSelectedKey(key);
          setIsDisableOpen(true);
        }}
        onEnable={enableApiKey}
        // Not before roles are drawn: a deleted key cannot be restored, so it comes with the rest of the RBAC UI.
        onDelete={
          rolesDrawn
            ? key => {
                setSelectedKey(key);
                setIsDeleteOpen(true);
              }
            : undefined
        }
      />
    ),
    [openDetails, enableApiKey, rolesDrawn],
  );

  // Memoized for its identity, which the table instance is built on.
  const columns = useMemo(() => apiKeyColumns(rolesDrawn, renderRowMenu), [rolesDrawn, renderRowMenu]);

  // The first read (no key on screen yet): the table holds placeholder rows, drawn with their real cells
  // (`loadingCells`), each cell its own loading form. A refetch keeps the keys on screen. Until the table and roles flags
  // are answered the table is loading too: one layout or set of columns is never drawn and then replaced by the other.
  const gateLoading = tableGate === 'loading' || rolesGate === 'loading';
  const loadingRows = gateLoading || (isLoading && items.length === 0);
  const layout = tableLayoutFor(tableGate);
  const data = useMemo<KeyRow[]>(() => {
    if (loadingRows) return loadingPlaceholderRows<KeyRow>(API_KEYS_SKELETON_ROWS);
    return accessOf ? items.map(item => ({ ...item, access: accessOf(item) })) : items;
  }, [loadingRows, items, accessOf]);
  const table = useDataTable<KeyRow>({
    data,
    columns,
    getRowId: (row: KeyRow) => row.id,
    enableSorting: false,
  });

  // No key at all is the app's empty state in place of the table, as every list without records says it: nothing to
  // count or open, so no row count and no column titles. A failed read keeps the table and says why in its body.
  const showEmptyState = !isLoading && !error && items.length === 0;

  const actions: PageActionButton[] = [
    API_DOCUMENTATION_ACTION,
    {
      label: 'Create API Key',
      icon: <PlusCircleIcon size={20} />,
      variant: 'outline',
      onClick: () => setIsCreateOpen(true),
      // Until the roles flag is answered the form cannot say whether the key may get a role of its own.
      disabled: rolesGate === 'loading',
    },
  ];

  return (
    <>
      <ApiAccessTabs activeTab="api-keys" />
      <PageLayout
        title="API Keys"
        actions={actions}
        className="bg-ods-bg px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
        backButton={{ label: 'Back', onClick: handleBack }}
      >
        {showEmptyState ? (
          <EmptyState
            icon={<KeyIcon />}
            title="No API keys yet"
            description="Keys that let your scripts and integrations call the OpenFrame API will be listed here."
          />
        ) : (
          // Card rows do not read the settings.
          <DataTable table={table} layout={layout} settings={API_KEYS_TABLE_SETTINGS}>
            {/* The row above the table, in both layouts: the count and the auto-refresh picker. */}
            <DataTable.Meta actions={<AutoRefreshControl {...refresh} />}>
              <DataTable.RowCount itemName="API key" loading={loadingRows} />
            </DataTable.Meta>
            <DataTable.Header loading={loadingRows} />
            <DataTable.Body
              loading={isLoading || gateLoading}
              loadingCells={loadingRows}
              skeletonRows={API_KEYS_SKELETON_ROWS}
              emptyState={oneLineEmptyState(error || 'No API keys found.')}
              onRowClick={openDetails}
            />
          </DataTable>
        )}
        <CreateApiKeyModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          rolesOn={rolesOn}
          picksAccess={rolesDrawn}
          create={createApiKey}
          onCreated={created => {
            setIsCreateOpen(false);
            setCreatedKey(created);
            setIsCreatedOpen(true);
            refreshList();
          }}
        />
        <ApiKeyCreatedModal
          isOpen={isCreatedOpen}
          created={createdKey}
          accessOf={accessOf}
          onClose={() => {
            setIsCreatedOpen(false);
            setCreatedKey(null);
          }}
        />
        <EditApiKeyModal
          isOpen={isEditOpen}
          onClose={() => setIsEditOpen(false)}
          rolesOn={rolesOn}
          apiKey={activeKey}
          access={activeAccess}
          // Saved or refused, the list is read again: a refusal can mean that the key expired meanwhile.
          update={(id, change) => updateApiKey(id, change).finally(refreshList)}
        />
        <ApiKeyDetailsModal
          isOpen={detailsOpen}
          onClose={() => {
            setDetailsOpen(false);
            setSelectedKey(null);
          }}
          apiKey={activeKey}
          access={activeAccess}
        />
        <RegenerateApiKeyModal
          isOpen={isRegenOpen}
          onClose={() => {
            setIsRegenOpen(false);
          }}
          apiKey={activeKey}
          rolesOn={rolesOn}
          access={activeAccess}
          onConfirm={async expiresAt => {
            if (!activeKey) return;
            try {
              const result = await regenerateApiKey(activeKey.id, expiresAt);
              // The secret first: the old key is gone already, and this is the only time the new one can be read.
              setIsRegenOpen(false);
              setCreatedKey(result);
              setIsCreatedOpen(true);
            } catch (err) {
              toast({ title: 'Error', description: getErrorMessage(err), variant: 'destructive' });
            }
            refreshList();
          }}
        />
        <DisableApiKeyModal
          isOpen={isDisableOpen}
          onClose={() => {
            setIsDisableOpen(false);
          }}
          apiKeyName={activeKey?.name}
          onConfirm={async () => {
            if (!activeKey) return;
            try {
              await setApiKeyEnabled(activeKey.id, false);
              setIsDisableOpen(false);
              toast({
                title: 'API Key Disabled',
                description: `${activeKey.name} will stop working until you re-enable it.`,
                variant: 'success',
              });
            } catch (err) {
              toast({ title: 'Error', description: getErrorMessage(err), variant: 'destructive' });
            }
            refreshList();
          }}
        />
        <DeleteApiKeyModal
          isOpen={isDeleteOpen}
          onClose={() => setIsDeleteOpen(false)}
          apiKey={activeKey}
          remove={deleteApiKey}
          readKeys={fetchApiKeys}
        />
      </PageLayout>
    </>
  );
}
