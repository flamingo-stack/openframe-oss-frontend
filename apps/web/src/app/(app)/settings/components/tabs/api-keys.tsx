'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  DocumentIcon,
  PlusCircleIcon,
  BannedIcon,
  CheckCircleIcon,
  EyeIcon,
  KeyIcon,
  PenEditIcon,
  Refresh02VrIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  ActionsMenuDropdown,
  type ActionsMenuGroup,
  actionColumn,
  AutoRefreshControl,
  type ColumnDef,
  DataTable,
  type DataTableSettings,
  type PageActionButton,
  PageLayout,
  type Row,
  Tag,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyState, oneLineEmptyState } from '@/app/components/shared/empty-state';
import { loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate, formatTime } from '@/lib/format-date';
import { formatCount } from '@/lib/format-number';
import { getErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { runtimeEnv } from '@/lib/runtime-config';
import { ApiKeyCreatedModal } from '../../components/api-key-created-modal';
import { ApiKeyDetailsModal } from '../../components/api-key-details-modal';
import { CreateApiKeyModal } from '../../components/create-api-key-modal';
import { DisableApiKeyModal } from '../../components/disable-api-key-modal';
import { RegenerateApiKeyModal } from '../../components/regenerate-api-key-modal';
import { type ApiKeyRecord, useApiKeys } from '../../hooks/use-api-keys';

const MENU_ICON = 'w-6 h-6 text-ods-text-secondary';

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

/**
 * A cell's text line; a bar of that line on a loading row (a loading scope, no key yet), where a formatter's empty
 * mark ("—") or a placeholder's id would otherwise be drawn as text.
 */
function KeyText({ text, variant, tone, mono }: { text: string; variant?: 'h6'; tone?: 'secondary'; mono?: boolean }) {
  if (useLoadingScope()) return <TextLineSkeleton type={variant ?? 'h4'} className="w-3/4" />;
  return (
    <TruncateText variant={variant} tone={tone} mono={mono}>
      {text}
    </TruncateText>
  );
}

/**
 * A grid cell's one line: the text and, after it, what the card cell says on its second line. One bar on a loading row.
 */
function KeyGridText({ text, secondary }: { text: string; secondary?: string }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return <DataTable.Cell text={text} secondary={secondary} />;
}

/** A date and its time on the grid's one line; a missing date is the empty mark alone. */
function KeyGridDate({ value }: { value: ApiKeyRecord['createdAt'] | ApiKeyRecord['expiresAt'] }) {
  return <KeyGridText text={formatDate(value)} secondary={value ? formatTime(value) : undefined} />;
}

/** The key's status tag; the tag's own skeleton on a loading row (a placeholder is neither active nor inactive). */
function KeyStatusTag({ enabled }: { enabled: boolean }) {
  const loading = useLoadingScope();
  return (
    <Tag
      className="self-start"
      label={enabled ? 'ACTIVE' : 'INACTIVE'}
      variant={enabled ? 'success' : 'grey'}
      loading={loading}
    />
  );
}

export function ApiKeysTab() {
  const handleBack = useSafeBack(routes.settings.root());
  // The grid table, behind the app's one table flag; card rows while it is off.
  const tableGate = useTableGridGate();
  const { toast } = useToast();
  const { items, isLoading, error, fetchApiKeys, createApiKey, updateApiKey, regenerateApiKey, setApiKeyEnabled } =
    useApiKeys();
  // The keys are read whole: a tick reads them again, keeping them on screen (the page's only table: `refresh`).
  const { control: refresh } = useAutoRefresh({ refetch: fetchApiKeys });
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [createdFullKey, setCreatedFullKey] = useState<string | null>(null);
  const [isCreatedOpen, setIsCreatedOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<ApiKeyRecord | null>(null);
  const [isRegenOpen, setIsRegenOpen] = useState(false);
  const [isDisableOpen, setIsDisableOpen] = useState(false);
  // Creating, editing, regenerating, disabling and enabling a key all need API keys Manage (RBAC): drawn disabled with
  // the reason without it; Details stays open to anyone on the page.
  const manage = usePermissionRequirement('API_KEYS_MANAGE');

  useEffect(() => {
    // The hook rethrows; the failure is surfaced through `error` in the table's empty state.
    fetchApiKeys().catch(() => {});
  }, [fetchApiKeys]);

  const openDetails = useCallback((apiKey: ApiKeyRecord) => {
    setSelectedKey(apiKey);
    setDetailsOpen(true);
  }, []);

  // Enabling is applied immediately; disabling goes through a confirmation modal.
  const enableApiKey = useCallback(
    async (apiKey: ApiKeyRecord) => {
      try {
        await setApiKeyEnabled(apiKey.id, true);
        await fetchApiKeys();
        toast({ title: 'API Key Enabled', description: `${apiKey.name} is active again.`, variant: 'success' });
      } catch (err) {
        toast({ title: 'Error', description: getErrorMessage(err), variant: 'destructive' });
      }
    },
    [setApiKeyEnabled, fetchApiKeys, toast],
  );

  const renderRowActions = useCallback(
    (apiKey: ApiKeyRecord) => {
      const groups: ActionsMenuGroup[] = [
        {
          items: [
            {
              id: 'details',
              label: 'Details',
              icon: <EyeIcon className={MENU_ICON} />,
              onClick: () => openDetails(apiKey),
            },
          ],
        },
        {
          requires: manage,
          items: [
            {
              id: 'edit',
              label: 'Edit',
              icon: <PenEditIcon className={MENU_ICON} />,
              onClick: () => {
                setSelectedKey(apiKey);
                setIsEditOpen(true);
              },
            },
            {
              id: 'regenerate',
              label: 'Regenerate',
              icon: <Refresh02VrIcon className={MENU_ICON} />,
              onClick: () => {
                setSelectedKey(apiKey);
                setIsRegenOpen(true);
              },
            },
            apiKey.enabled
              ? {
                  id: 'disable',
                  label: 'Disable',
                  // No color class — `danger` paints label and icon via currentColor.
                  icon: <BannedIcon className="h-6 w-6" />,
                  danger: true,
                  onClick: () => {
                    setSelectedKey(apiKey);
                    setIsDisableOpen(true);
                  },
                }
              : {
                  id: 'enable',
                  label: 'Enable',
                  icon: <CheckCircleIcon className={MENU_ICON} />,
                  onClick: () => enableApiKey(apiKey),
                },
          ],
        },
      ];

      return <ActionsMenuDropdown groups={groups} />;
    },
    [openDetails, enableApiKey, manage],
  );

  // Card rows: mobile keeps only name/description, status and the actions menu; the rest fold in at tablet (expires),
  // desktop (usage, created) and wide desktop (key id). Beside the card layout's `meta.width` each data column states
  // what the grid layout reads: a `size`, a one-line `gridCell` where the card cell has two lines, a `label`.
  const columns = useMemo<ColumnDef<ApiKeyRecord>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Name',
        cell: ({ row }: { row: Row<ApiKeyRecord> }) => (
          <div className="flex min-w-0 flex-col">
            <TruncateText>{row.original.name}</TruncateText>
            <KeyText variant="h6" tone="secondary" text={row.original.description || EMPTY_VALUE} />
          </div>
        ),
        size: 320,
        meta: {
          width: 'flex-1 min-w-0',
          label: 'Name',
          gridCell: ({ row }: { row: Row<ApiKeyRecord> }) => (
            <KeyGridText text={row.original.name} secondary={row.original.description || undefined} />
          ),
        },
      },
      {
        accessorKey: 'enabled',
        header: 'Status',
        cell: ({ row }: { row: Row<ApiKeyRecord> }) => <KeyStatusTag enabled={row.original.enabled} />,
        size: 140,
        meta: {
          width: 'w-auto shrink-0 content-md:w-[120px]',
          label: 'Status',
          gridCell: ({ row }: { row: Row<ApiKeyRecord> }) => (
            <DataTable.Cell tag={<KeyStatusTag enabled={row.original.enabled} />} />
          ),
        },
      },
      {
        accessorKey: 'id',
        header: 'Key ID',
        cell: ({ row }: { row: Row<ApiKeyRecord> }) => <KeyText mono text={row.original.id} />,
        // One line of monospace already: the grid draws the same cell.
        size: 300,
        meta: { width: 'w-[240px] shrink-0', hideAt: 'xl', label: 'Key ID' },
      },
      {
        accessorKey: 'totalRequests',
        header: 'Usage',
        cell: ({ row }: { row: Row<ApiKeyRecord> }) => <KeyText text={formatCount(row.original.totalRequests)} />,
        size: 120,
        meta: { width: 'w-[100px] shrink-0', hideAt: 'lg', label: 'Usage' },
      },
      {
        accessorKey: 'createdAt',
        header: 'Created',
        cell: ({ row }: { row: Row<ApiKeyRecord> }) => (
          <div className="flex min-w-0 flex-col">
            <KeyText text={formatDate(row.original.createdAt)} />
            <KeyText variant="h6" tone="secondary" text={formatTime(row.original.createdAt)} />
          </div>
        ),
        size: 200,
        meta: {
          width: 'w-[140px] shrink-0',
          hideAt: 'lg',
          label: 'Created',
          gridCell: ({ row }: { row: Row<ApiKeyRecord> }) => <KeyGridDate value={row.original.createdAt} />,
        },
      },
      {
        accessorKey: 'expiresAt',
        header: 'Expires',
        cell: ({ row }: { row: Row<ApiKeyRecord> }) => (
          <div className="flex min-w-0 flex-col">
            <KeyText text={formatDate(row.original.expiresAt)} />
            <KeyText variant="h6" tone="secondary" text={formatTime(row.original.expiresAt)} />
          </div>
        ),
        size: 200,
        meta: {
          width: 'w-[140px] shrink-0',
          hideAt: 'md',
          label: 'Expires',
          gridCell: ({ row }: { row: Row<ApiKeyRecord> }) => <KeyGridDate value={row.original.expiresAt} />,
        },
      },
      // The row menu: the grid's action column. `actionColumn()` gives the card layout the `meta` this column always had
      // (`w-12 shrink-0 flex-none`, right-aligned, shown at every width), so the card rows do not change.
      actionColumn<ApiKeyRecord>({
        id: 'actions',
        cell: ({ row }) => (
          <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
            {renderRowActions(row.original)}
          </div>
        ),
      }),
    ],
    [renderRowActions],
  );

  // The first read (no key on screen yet): the table holds placeholder rows, drawn with their real cells
  // (`loadingCells`), each cell its own loading form. A refetch keeps the keys on screen. Until the table flag is
  // answered the table is loading too: one layout is never drawn and then replaced by the other.
  const gateLoading = tableGate === 'loading';
  const loadingRows = gateLoading || (isLoading && items.length === 0);
  const layout = tableLayoutFor(tableGate);
  const data = useMemo(
    () => (loadingRows ? loadingPlaceholderRows<ApiKeyRecord>(API_KEYS_SKELETON_ROWS) : items),
    [loadingRows, items],
  );
  const table = useDataTable<ApiKeyRecord>({
    data,
    columns,
    getRowId: (row: ApiKeyRecord) => row.id,
    enableSorting: false,
  });

  // No key at all is the app's empty state in place of the table, as every list without records says it: nothing to
  // count or open, so no row count and no column titles. A failed read keeps the table and says why in its body.
  const showEmptyState = !isLoading && !error && items.length === 0;

  const actions: PageActionButton[] = [
    {
      label: 'API Documentation',
      // `currentColor`: the icon's own default is the primary text colour, which would override the button's icon tone.
      icon: <DocumentIcon className="h-5 w-5" color="currentColor" />,
      variant: 'outline',
      // Swagger UI is served by the tenant gateway, not the app bundle. Relative, it resolves against the desktop
      // shell's own origin (`tauri://localhost`), which the shell opens as an in-app window that falls back to the
      // dashboard; on the gateway origin it is off-app, so the shell hands it to the system browser.
      onClick: () =>
        window.open(
          `${runtimeEnv.tenantHostUrl().replace(/\/+$/, '')}/swagger-ui/index.html#/`,
          '_blank',
          'noopener,noreferrer',
        ),
    },
    {
      label: 'Create API Key',
      icon: <PlusCircleIcon size={20} />,
      variant: 'outline',
      onClick: () => setIsCreateOpen(true),
      requires: manage,
    },
  ];

  return (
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
        // The grid table is the page's main content: it fills the height under the title, and the page does not
        // scroll. Card rows read neither the height nor the settings.
        <DataTable table={table} layout={layout} maxHeight="fill" settings={API_KEYS_TABLE_SETTINGS}>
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
        create={createApiKey}
        onCreated={async ({ fullKey }) => {
          setIsCreateOpen(false);
          setCreatedFullKey(fullKey);
          setIsCreatedOpen(true);
          await fetchApiKeys();
        }}
      />
      <ApiKeyCreatedModal
        isOpen={isCreatedOpen}
        fullKey={createdFullKey}
        onClose={() => {
          setIsCreatedOpen(false);
          setCreatedFullKey(null);
        }}
      />
      {/* Edit API Key reuse create modal */}
      <CreateApiKeyModal
        isOpen={isEditOpen}
        onClose={() => {
          setIsEditOpen(false);
          setSelectedKey(null);
        }}
        mode="edit"
        initial={
          selectedKey
            ? {
                id: selectedKey.id,
                name: selectedKey.name,
                description: selectedKey.description,
                expiresAt: selectedKey.expiresAt,
              }
            : undefined
        }
        update={updateApiKey}
        onUpdated={async () => {
          setIsEditOpen(false);
          await fetchApiKeys();
        }}
      />
      <ApiKeyDetailsModal
        isOpen={detailsOpen}
        onClose={() => {
          setDetailsOpen(false);
          setSelectedKey(null);
        }}
        apiKey={selectedKey}
      />
      <RegenerateApiKeyModal
        isOpen={isRegenOpen}
        onClose={() => {
          setIsRegenOpen(false);
        }}
        apiKeyName={selectedKey?.name}
        onConfirm={async () => {
          if (!selectedKey) return;
          try {
            const result = await regenerateApiKey(selectedKey.id);
            await fetchApiKeys();
            setIsRegenOpen(false);
            setCreatedFullKey(result.fullKey);
            setIsCreatedOpen(true);
          } catch (err) {
            toast({ title: 'Error', description: getErrorMessage(err), variant: 'destructive' });
          }
        }}
      />
      <DisableApiKeyModal
        isOpen={isDisableOpen}
        onClose={() => {
          setIsDisableOpen(false);
        }}
        apiKeyName={selectedKey?.name}
        onConfirm={async () => {
          if (!selectedKey) return;
          try {
            await setApiKeyEnabled(selectedKey.id, false);
            await fetchApiKeys();
            setIsDisableOpen(false);
            toast({
              title: 'API Key Disabled',
              description: `${selectedKey.name} will stop working until you re-enable it.`,
              variant: 'success',
            });
          } catch (err) {
            toast({ title: 'Error', description: getErrorMessage(err), variant: 'destructive' });
          }
        }}
      />
    </PageLayout>
  );
}
