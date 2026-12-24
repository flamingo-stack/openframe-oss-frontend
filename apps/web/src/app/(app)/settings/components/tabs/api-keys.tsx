'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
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
  LoadingWhen,
  type PageActionButton,
  PageLayout,
  type Row,
  TruncateText,
  useDataTable,
  useLoadingScope,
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
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate, formatTime } from '@/lib/format-date';
import { formatCount } from '@/lib/format-number';
import { getErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { ApiAccessTabs } from '../../components/api-access-tabs';
import { API_DOCUMENTATION_ACTION } from '../../components/api-documentation-action';
import { ApiKeyCreatedModal } from '../../components/api-key-created-modal';
import { ApiKeyDetailsModal } from '../../components/api-key-details-modal';
import { ApiKeyStatusTag } from '../../components/api-key-status-tag';
import { CreateApiKeyModal } from '../../components/create-api-key-modal';
import { DisableApiKeyModal } from '../../components/disable-api-key-modal';
import { EditApiKeyModal } from '../../components/edit-api-key-modal';
import { RegenerateApiKeyModal } from '../../components/regenerate-api-key-modal';
import { type ApiKeyRecord, type CreatedApiKey, useApiKeys } from '../../hooks/use-api-keys';
import { useKeyAccess } from '../../hooks/use-key-access';
import type { KeyAccessView } from '../../utils/api-key-access';
import { canRegenerate, isDisabledBySystem } from '../../utils/api-key-status';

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

/**
 * A row: the key and, while roles are drawn, its role and customers in words. They are in the row, not looked up by the
 * cell: the table draws a row again only for new data, and a name may be read after the key.
 */
type KeyRow = ApiKeyRecord & { access?: KeyAccessView };

/** A key's role, or its customers, with whose it is or what it stands for after it. */
function accessText(access: KeyAccessView, column: 'role' | 'customers'): { text: string; secondary?: string } {
  if (column === 'role') return { text: access.role, secondary: access.followsOwner ? 'Follows yours' : undefined };
  const { customers, customerNames } = access;
  return { text: customers, secondary: customerNames.length > 1 ? customerNames.join(', ') : undefined };
}

interface KeyAccessCellProps {
  /** None on a loading row. */
  access: KeyAccessView | undefined;
  column: 'role' | 'customers';
}

/** A card's cell of the key's role or customers; a bar while a name it needs is still read. */
function KeyAccessCell({ access, column }: KeyAccessCellProps) {
  const { text, secondary } = access ? accessText(access, column) : { text: EMPTY_VALUE };
  return (
    <LoadingWhen loading={access?.isNaming === true}>
      <div className="flex min-w-0 flex-col">
        <KeyText text={text} />
        {secondary && <KeyText variant="h6" tone="secondary" text={secondary} />}
      </div>
    </LoadingWhen>
  );
}

/** The same in the grid. */
function KeyAccessGridCell({ access, column }: KeyAccessCellProps) {
  return (
    <LoadingWhen loading={access?.isNaming === true}>
      <KeyGridText {...(access ? accessText(access, column) : { text: EMPTY_VALUE })} />
    </LoadingWhen>
  );
}

/** The key's role and customers, after its status, while roles are drawn. */
const ACCESS_COLUMNS: ColumnDef<KeyRow>[] = [
  {
    id: 'role',
    header: 'Role',
    cell: ({ row }: { row: Row<KeyRow> }) => <KeyAccessCell access={row.original.access} column="role" />,
    size: 200,
    meta: {
      width: 'w-[140px] shrink-0',
      hideAt: 'md',
      label: 'Role',
      gridCell: ({ row }: { row: Row<KeyRow> }) => <KeyAccessGridCell access={row.original.access} column="role" />,
    },
  },
  {
    id: 'customers',
    header: 'Customers',
    cell: ({ row }: { row: Row<KeyRow> }) => <KeyAccessCell access={row.original.access} column="customers" />,
    size: 220,
    meta: {
      width: 'w-[160px] shrink-0',
      hideAt: 'lg',
      label: 'Customers',
      gridCell: ({ row }: { row: Row<KeyRow> }) => (
        <KeyAccessGridCell access={row.original.access} column="customers" />
      ),
    },
  },
];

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
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null);
  const [isCreatedOpen, setIsCreatedOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<ApiKeyRecord | null>(null);
  const [isRegenOpen, setIsRegenOpen] = useState(false);
  const [isDisableOpen, setIsDisableOpen] = useState(false);
  // The switch the backend's own rule reads: with roles on it refuses a key without an expiry, or with one over a year
  // ahead. The page mounts once `/me` has answered (`AreaGate`), so there is no loading state to draw.
  const rolesOn = backendRunsRoles(useAuthSession().me);
  // A key's role and customers, once roles are drawn; null until then, and nothing on the page says a word of them.
  // The person's own keys need no more than seeing this page (API keys View), so no action here asks for Manage.
  const rolesDrawn = useRolesGate() === 'on';
  const accessOf = useKeyAccess(items, rolesDrawn);
  // The dialogs follow the list: a key that expired while one was open changes there too. The key it was opened with
  // stands in once the list has it no more (a regenerated key, through the closing animation).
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

  const renderRowActions = useCallback(
    (apiKey: ApiKeyRecord) => {
      // A key the system disabled is never enabled again, and there is nothing left to disable.
      const canSwitch = !isDisabledBySystem(apiKey);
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
            ...(canRegenerate(apiKey)
              ? [
                  {
                    id: 'regenerate',
                    label: 'Regenerate',
                    icon: <Refresh02VrIcon className={MENU_ICON} />,
                    onClick: () => {
                      setSelectedKey(apiKey);
                      setIsRegenOpen(true);
                    },
                  },
                ]
              : []),
            ...(canSwitch && apiKey.enabled
              ? [
                  {
                    id: 'disable',
                    label: 'Disable',
                    // No color class — `danger` paints label and icon via currentColor.
                    icon: <BannedIcon className="h-6 w-6" />,
                    danger: true,
                    onClick: () => {
                      setSelectedKey(apiKey);
                      setIsDisableOpen(true);
                    },
                  },
                ]
              : []),
            ...(canSwitch && !apiKey.enabled
              ? [
                  {
                    id: 'enable',
                    label: 'Enable',
                    icon: <CheckCircleIcon className={MENU_ICON} />,
                    onClick: () => enableApiKey(apiKey),
                  },
                ]
              : []),
          ],
        },
      ];

      return <ActionsMenuDropdown groups={groups} />;
    },
    [openDetails, enableApiKey],
  );

  // Card rows: mobile keeps only name/description, status and the actions menu; the rest fold in at tablet (expires),
  // desktop (usage, created) and wide desktop (key id); with roles drawn, desktop goes to the role and customers and
  // the other three move a step wider. Beside the card layout's `meta.width` each data column states
  // what the grid layout reads: a `size`, a one-line `gridCell` where the card cell has two lines, a `label`.
  const columns = useMemo<ColumnDef<KeyRow>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Name',
        cell: ({ row }: { row: Row<KeyRow> }) => (
          <div className="flex min-w-0 flex-col">
            <TruncateText>{row.original.name}</TruncateText>
            <KeyText variant="h6" tone="secondary" text={row.original.description || EMPTY_VALUE} />
          </div>
        ),
        size: 320,
        meta: {
          width: 'flex-1 min-w-0',
          label: 'Name',
          gridCell: ({ row }: { row: Row<KeyRow> }) => (
            <KeyGridText text={row.original.name} secondary={row.original.description || undefined} />
          ),
        },
      },
      {
        accessorKey: 'enabled',
        header: 'Status',
        cell: ({ row }: { row: Row<KeyRow> }) => <ApiKeyStatusTag apiKey={row.original} />,
        // Fits the longest tag, ACCESS REDUCED (137px), and in the grid the cell's padding.
        size: 170,
        meta: {
          width: 'w-auto shrink-0 content-md:w-[140px]',
          label: 'Status',
          gridCell: ({ row }: { row: Row<KeyRow> }) => (
            <DataTable.Cell tag={<ApiKeyStatusTag apiKey={row.original} />} />
          ),
        },
      },
      ...(rolesDrawn ? ACCESS_COLUMNS : []),
      {
        accessorKey: 'id',
        header: 'Key ID',
        cell: ({ row }: { row: Row<KeyRow> }) => <KeyText mono text={row.original.id} />,
        // One line of monospace already: the grid draws the same cell.
        size: 300,
        meta: { width: 'w-[240px] shrink-0', hideAt: rolesDrawn ? '2xl' : 'xl', label: 'Key ID' },
      },
      {
        accessorKey: 'totalRequests',
        header: 'Usage',
        cell: ({ row }: { row: Row<KeyRow> }) => <KeyText text={formatCount(row.original.totalRequests)} />,
        size: 120,
        meta: { width: 'w-[100px] shrink-0', hideAt: rolesDrawn ? 'xl' : 'lg', label: 'Usage' },
      },
      {
        accessorKey: 'createdAt',
        header: 'Created',
        cell: ({ row }: { row: Row<KeyRow> }) => (
          <div className="flex min-w-0 flex-col">
            <KeyText text={formatDate(row.original.createdAt)} />
            <KeyText variant="h6" tone="secondary" text={formatTime(row.original.createdAt)} />
          </div>
        ),
        size: 200,
        meta: {
          width: 'w-[140px] shrink-0',
          hideAt: rolesDrawn ? 'xl' : 'lg',
          label: 'Created',
          gridCell: ({ row }: { row: Row<KeyRow> }) => <KeyGridDate value={row.original.createdAt} />,
        },
      },
      {
        accessorKey: 'expiresAt',
        header: 'Expires',
        cell: ({ row }: { row: Row<KeyRow> }) => (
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
          gridCell: ({ row }: { row: Row<KeyRow> }) => <KeyGridDate value={row.original.expiresAt} />,
        },
      },
      // The row menu: the grid's action column. `actionColumn()` gives the card layout the `meta` this column always had
      // (`w-12 shrink-0 flex-none`, right-aligned, shown at every width), so the card rows do not change.
      actionColumn<KeyRow>({
        id: 'actions',
        cell: ({ row }) => (
          <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
            {renderRowActions(row.original)}
          </div>
        ),
      }),
    ],
    [renderRowActions, rolesDrawn],
  );

  // The first read (no key on screen yet): the table holds placeholder rows, drawn with their real cells
  // (`loadingCells`), each cell its own loading form. A refetch keeps the keys on screen. Until the table flag is
  // answered the table is loading too: one layout is never drawn and then replaced by the other.
  const gateLoading = tableGate === 'loading';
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
      </PageLayout>
    </>
  );
}
