/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { PasscodeIcon, PenEditIcon, PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  Button,
  Card,
  CheckboxWithDescription,
  type ColumnDef,
  DataTable,
  type DataTableSettings,
  GRID_ACTION_COLUMN_SIZE,
  PageError,
  PageLayout,
  type Row,
  Tag,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { SearchToolbar } from '@/app/components/shared/search-toolbar';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { EVENT_SUBTYPE, trackDashboardActivity } from '@/lib/analytics';
import { routes } from '@/lib/routes';
import { type AvailableProvider, type ProviderConfig, useSsoConfig } from '../../hooks/use-sso-config';
import { type TenantDomainInfo, useTenantDomain } from '../../hooks/use-tenant-domain';
import { DisableOpenframeSsoModal } from '../disable-openframe-sso-modal';
import { SsoConfigModal } from '../edit-sso-config-modal';
import { SsoConfigurationDetailsModal } from '../sso-configuration-details-modal';

/**
 * Rows the loading table draws. The list is not paged (one row per configured provider), so there is no page size:
 * a typical workspace configures one or two providers. A typical count, not a claim about how many exist.
 */
const SSO_SKELETON_ROWS = 2;

/**
 * The grid table's settings: the gear's menu of columns, with the viewer's layout (hidden columns, their order,
 * resized widths) kept in the browser under this table's own key.
 */
const SSO_TABLE_SETTINGS: DataTableSettings = { storageKey: 'settings-sso-providers' };

/** A grid cell's one line of text, with what the card cell says on its second line after it. A bar on a loading row. */
function GridText({ text, secondary }: { text: string; secondary?: string }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return <DataTable.Cell text={text} secondary={secondary} />;
}

/** A secondary text cell; a bar of its line on a loading row (a loading scope, no provider yet). */
function SecondaryText({ text }: { text: string }) {
  if (useLoadingScope()) return <TextLineSkeleton type="h4" className="w-3/4" />;
  return (
    <TruncateText variant="h4" tone="secondary">
      {text}
    </TruncateText>
  );
}

/**
 * The edit button: static chrome, drawn real and inert on a loading row. `grid`: its form in the grid table's action
 * column, the 40px button with no border or fill of its own (the column is its box). `requires` (Settings Manage and
 * every customer, RBAC): unmet, drawn disabled with the reason as its tooltip.
 */
function EditProviderButton({
  displayName,
  onEdit,
  grid = false,
  requires,
}: {
  displayName: string | undefined;
  onEdit: () => void;
  grid?: boolean;
  requires?: ActionRequirement;
}) {
  const inert = useLoadingScope() || isUnmet(requires);
  return (
    // A square edit icon button on every breakpoint (designs 1614-66071/66116);
    // it must not trigger the row's Configuration Details click.
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <RequirementTooltip requires={requires}>
        <Button
          variant={grid ? 'transparent' : 'outline'}
          size="icon"
          aria-label={`Edit ${displayName ?? 'configuration'}`}
          onClick={inert ? undefined : onEdit}
          leftIcon={<PenEditIcon />}
          disabled={inert}
          className={grid ? 'size-10 border-0 md:size-10' : undefined}
        />
      </RequirementTooltip>
    </div>
  );
}

type UiProviderRow = {
  id: string;
  provider: string;
  displayName: string;
  status: { label: string; variant: 'success' | 'grey' };
  hasConfig: boolean;
  allowedDomains: string[];
  autoProvisionUsers: boolean;
  original?: { available: AvailableProvider; config?: ProviderConfig };
};

export function SsoConfigurationTab() {
  const [searchTerm, setSearchTerm] = useState('');
  const [providers, setProviders] = useState<UiProviderRow[]>([]);
  // Loading from the first render: the list is read on mount, and an empty first frame reads as "no configurations".
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    providerKey: string;
    displayName: string;
    clientId?: string | null;
    clientSecret?: string | null;
    msTenantId?: string | null;
    autoProvisionUsers?: boolean;
    allowedDomains?: string[];
  } | null>(null);

  // Providers the backend offers that have no stored configuration yet —
  // the options behind "Add SSO Configuration".
  const [availableForCreate, setAvailableForCreate] = useState<AvailableProvider[]>([]);

  // Configuration Details flow: a row click opens the read-only view; disable
  // and delete go through their confirmation dialogs from there.
  const [detailsRow, setDetailsRow] = useState<UiProviderRow | null>(null);
  const [providerConfirm, setProviderConfirm] = useState<'disable' | 'delete' | null>(null);
  const [isProviderActionPending, setIsProviderActionPending] = useState(false);

  // Shared SSO provider state
  const [tenantDomain, setTenantDomain] = useState<TenantDomainInfo | null>(null);
  const [isDomainLoading, setIsDomainLoading] = useState(true);
  const [isAutoProvisionUpdating, setIsAutoProvisionUpdating] = useState(false);

  // Built-in OpenFrame login, backed by the 'openframe' pseudo-provider. `null`
  // means the backend doesn't support the toggle — the row is hidden then.
  const [openframeSso, setOpenframeSso] = useState<{ enabled: boolean } | null>(null);
  const [isOpenframeLoading, setIsOpenframeLoading] = useState(true);
  const [isOpenframeUpdating, setIsOpenframeUpdating] = useState(false);
  const [isDisableOpenframeOpen, setIsDisableOpenframeOpen] = useState(false);

  const {
    fetchAvailableProviders,
    fetchProviderConfig,
    updateProviderConfig,
    toggleProviderEnabled,
    deleteProviderConfig,
  } = useSsoConfig();
  const { fetchTenantDomain, updateSharedAutoProvision } = useTenantDomain();
  const { toast } = useToast();
  const handleBack = useSafeBack(routes.settings.root());
  // The grid table, behind the app's one table flag; card rows while it is off.
  const tableGate = useTableGridGate();
  // RBAC: the providers and the OpenFrame login are the tenant's settings (Settings Manage). Open access for your
  // domains is a Users and roles setting (`/config/global/domain`): its read needs that area's View, so without it
  // nothing is asked and the row is not drawn, and its switch needs that area's Manage. How people sign in holds for the
  // whole company, so changing any of it needs every customer too; a limited person reads the page as it is.
  const manage = useEveryCustomerRequirement('SETTINGS_MANAGE');
  const domainAccess = usePermissionGate('USERS_AND_ROLES_VIEW');
  const openAccess = useEveryCustomerRequirement('USERS_AND_ROLES_MANAGE');

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      // 1) Fetch available providers
      const available = await fetchAvailableProviders();

      // 2) For each provider fetch its config in parallel
      const configs = await Promise.all(available.map(p => fetchProviderConfig(p.provider)));

      // The table lists stored configurations only; providers without one feed
      // the "Add SSO Configuration" dropdown instead.
      const rows: UiProviderRow[] = [];
      const unconfigured: AvailableProvider[] = [];
      available.forEach((p, idx) => {
        const cfg = configs[idx];
        if (!cfg) {
          unconfigured.push(p);
          return;
        }
        const isEnabled = cfg.enabled === true;
        rows.push({
          id: p.provider,
          provider: p.provider,
          displayName: p.displayName,
          status: {
            label: isEnabled ? 'ACTIVE' : 'INACTIVE',
            variant: isEnabled ? 'success' : 'grey',
          },
          hasConfig: Boolean(cfg.clientId || cfg.clientSecret),
          allowedDomains: cfg.allowedDomains || [],
          autoProvisionUsers: cfg.autoProvisionUsers || false,
          original: { available: p, config: cfg },
        });
      });

      setProviders(rows);
      setAvailableForCreate(unconfigured);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load SSO providers');
    } finally {
      setIsLoading(false);
    }
  }, [fetchAvailableProviders, fetchProviderConfig]);

  // Load tenant domain info for shared SSO provider
  const loadDomainData = useCallback(async () => {
    setIsDomainLoading(true);
    try {
      const domainInfo = await fetchTenantDomain();
      setTenantDomain(domainInfo);
    } catch (err) {
      console.error('Failed to load tenant domain:', err);
      // Don't set error state - shared SSO section will just not show
      setTenantDomain(null);
    } finally {
      setIsDomainLoading(false);
    }
  }, [fetchTenantDomain]);

  // The 'openframe' pseudo-provider backs the tenant-wide built-in login toggle. The
  // backend answers it for every tenant (enabled until a tenant turns it off); a
  // failure hides the row rather than blocking the page.
  const loadOpenframeSso = useCallback(async () => {
    setIsOpenframeLoading(true);
    try {
      const cfg = await fetchProviderConfig('openframe');
      setOpenframeSso({ enabled: cfg?.enabled === true });
    } catch (err) {
      console.error('Failed to load OpenFrame SSO state:', err);
      setOpenframeSso(null);
    } finally {
      setIsOpenframeLoading(false);
    }
  }, [fetchProviderConfig]);

  const openDetails = useCallback((row: UiProviderRow) => setDetailsRow(row), []);

  // Enable (direct) and disable (after confirmation) for a provider from Configuration Details.
  const setProviderEnabled = useCallback(
    async (provider: string, displayName: string, enabled: boolean) => {
      setIsProviderActionPending(true);
      try {
        await toggleProviderEnabled(provider, enabled);
        toast({
          title: enabled ? 'SSO Enabled' : 'SSO Disabled',
          description: `${displayName} has been ${enabled ? 'enabled' : 'disabled'}`,
          variant: 'success',
        });
        setProviderConfirm(null);
        setDetailsRow(null);
        await loadData();
      } catch (err) {
        toast({
          title: 'Action failed',
          description: err instanceof Error ? err.message : `Failed to ${enabled ? 'enable' : 'disable'} SSO`,
          variant: 'destructive',
        });
      } finally {
        setIsProviderActionPending(false);
      }
    },
    [toggleProviderEnabled, toast, loadData],
  );

  // Deleting frees the provider — it returns to the "Add SSO Configuration" options.
  const deleteProvider = useCallback(
    async (provider: string, displayName: string) => {
      setIsProviderActionPending(true);
      try {
        await deleteProviderConfig(provider);
        toast({
          title: 'Configuration Deleted',
          description: `${displayName} configuration has been deleted`,
          variant: 'success',
        });
        setProviderConfirm(null);
        setDetailsRow(null);
        await loadData();
      } catch (err) {
        toast({
          title: 'Delete failed',
          description: err instanceof Error ? err.message : 'Failed to delete SSO configuration',
          variant: 'destructive',
        });
      } finally {
        setIsProviderActionPending(false);
      }
    },
    [deleteProviderConfig, toast, loadData],
  );

  const setOpenframeEnabled = useCallback(
    async (enabled: boolean) => {
      setIsOpenframeUpdating(true);
      try {
        await toggleProviderEnabled('openframe', enabled);
        setOpenframeSso({ enabled });
        setIsDisableOpenframeOpen(false);
        toast({
          title: enabled ? 'OpenFrame SSO Enabled' : 'OpenFrame SSO Disabled',
          description: enabled
            ? 'Users can sign up and sign in with an OpenFrame account again.'
            : 'The OpenFrame sign-in option is now hidden from the login page.',
          variant: 'success',
          duration: 4000,
        });
      } catch (err) {
        toast({
          title: 'Update Failed',
          description: err instanceof Error ? err.message : 'Failed to update OpenFrame SSO',
          variant: 'destructive',
          duration: 5000,
        });
      } finally {
        setIsOpenframeUpdating(false);
      }
    },
    [toggleProviderEnabled, toast],
  );

  // Re-enabling is immediate; disabling goes through the confirmation modal.
  const handleOpenframeCheckedChange = useCallback(
    (checked: boolean) => {
      if (checked) {
        void setOpenframeEnabled(true);
      } else {
        setIsDisableOpenframeOpen(true);
      }
    },
    [setOpenframeEnabled],
  );

  // Handle shared auto provision toggle
  const handleAutoProvisionToggle = useCallback(
    async (enabled: boolean) => {
      if (!tenantDomain || tenantDomain.generic) return;

      setIsAutoProvisionUpdating(true);
      try {
        const result = await updateSharedAutoProvision(enabled);

        if (result.error) {
          toast({
            title: 'Auto Provision Failed',
            description: result.error.message,
            variant: 'destructive',
            duration: 5000,
          });
          return;
        }

        // Update local state
        setTenantDomain(prev => (prev ? { ...prev, autoAllow: enabled } : null));

        toast({
          title: enabled ? 'Open Access Enabled' : 'Open Access Disabled',
          description: enabled
            ? `Anyone with an account on ${tenantDomain.domain} can now sign in without an invitation.`
            : 'Open access for your domains has been disabled.',
          variant: 'success',
          duration: 4000,
        });
      } catch (err) {
        toast({
          title: 'Update Failed',
          description: err instanceof Error ? err.message : 'Failed to update auto provision setting',
          variant: 'destructive',
          duration: 5000,
        });
      } finally {
        setIsAutoProvisionUpdating(false);
      }
    },
    [tenantDomain, updateSharedAutoProvision, toast],
  );

  useEffect(() => {
    /* oxlint-disable-next-line react/set-state-in-effect -- The effect starts a network read, and the state is
     * written by that read's callback. Moving it to react-query is the real fix. */
    loadData();
    loadOpenframeSso();
  }, [loadData, loadOpenframeSso]);

  useEffect(() => {
    /* oxlint-disable-next-line react/set-state-in-effect -- The effect starts a network read, and the state is
     * written by that read's callback. Moving it to react-query is the real fix. */
    if (domainAccess === 'allowed') loadDomainData();
  }, [domainAccess, loadDomainData]);

  // Card rows: mobile keeps only the provider, status and the edit action; configuration folds in at tablet and the
  // allowed-domains list at desktop. Beside the card layout's `meta.width` each data column states what the grid
  // layout reads: a `size`, a one-line `gridCell`, a `label`.
  const columns = useMemo<ColumnDef<UiProviderRow>[]>(() => {
    /** The row's edit button, in the card row's form or the grid action column's. */
    const editButton = (row: Row<UiProviderRow>, grid: boolean) => {
      const openEditModal = () =>
        setModalState({
          open: true,
          mode: 'edit',
          providerKey: row.original.provider,
          displayName: row.original.displayName,
          clientId: row.original.original?.config?.clientId,
          clientSecret: row.original.original?.config?.clientSecret,
          msTenantId: row.original.original?.config?.msTenantId,
          autoProvisionUsers: row.original.autoProvisionUsers,
          allowedDomains: row.original.allowedDomains,
        });
      return (
        <EditProviderButton
          displayName={row.original.displayName}
          onEdit={openEditModal}
          grid={grid}
          requires={manage}
        />
      );
    };
    const statusTag = (row: Row<UiProviderRow>) => (
      <Tag
        className="self-start"
        label={row.original.status?.label}
        variant={row.original.status?.variant}
        // A loading placeholder row has no status: the tag draws its own loading form.
        loading={!row.original.status}
      />
    );
    const domainsText = (row: Row<UiProviderRow>) =>
      row.original.allowedDomains?.length ? row.original.allowedDomains.join(', ') : 'none';
    const configText = (row: Row<UiProviderRow>) => (row.original.hasConfig ? 'Configured' : 'Not configured');
    return [
      {
        accessorKey: 'provider',
        header: 'OAuth Provider',
        cell: ({ row }: { row: Row<UiProviderRow> }) => (
          <div className="flex min-w-0 items-center">
            <div className="flex min-w-0 flex-1 flex-col justify-center">
              <TruncateText>{row.original.displayName}</TruncateText>
              <TruncateText variant="h5" tone="secondary">
                {row.original.provider}
              </TruncateText>
            </div>
          </div>
        ),
        size: 300,
        meta: {
          width: 'flex-1 min-w-0',
          label: 'OAuth provider',
          gridCell: ({ row }: { row: Row<UiProviderRow> }) => (
            <GridText text={row.original.displayName} secondary={row.original.provider} />
          ),
        },
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }: { row: Row<UiProviderRow> }) => statusTag(row),
        size: 140,
        meta: {
          width: 'w-auto shrink-0 content-md:w-[120px]',
          label: 'Status',
          gridCell: ({ row }: { row: Row<UiProviderRow> }) => <DataTable.Cell tag={statusTag(row)} />,
        },
      },
      {
        accessorKey: 'allowedDomains',
        header: 'Allowed Domains',
        // One line already: the grid draws the same cell.
        cell: ({ row }: { row: Row<UiProviderRow> }) => <SecondaryText text={domainsText(row)} />,
        size: 280,
        meta: { width: 'w-[220px] shrink-0', hideAt: 'md', label: 'Allowed domains' },
      },
      {
        accessorKey: 'hasConfig',
        header: 'Configuration',
        cell: ({ row }: { row: Row<UiProviderRow> }) => <SecondaryText text={configText(row)} />,
        size: 180,
        // The tablet keeps Allowed Domains and folds Configuration first (design 1614-66094).
        meta: { width: 'w-[140px] shrink-0', hideAt: 'lg', label: 'Configuration' },
      },
      {
        id: 'actions',
        cell: ({ row }: { row: Row<UiProviderRow> }) => editButton(row, false),
        // The grid's action column, kept by hand: `actionColumn()` would replace the card layout's width. Never sorted
        // and never hidden, as `actionColumn()` states it.
        enableSorting: false,
        enableHiding: false,
        size: GRID_ACTION_COLUMN_SIZE,
        meta: {
          width: 'w-11 shrink-0 content-md:w-16',
          align: 'right',
          gridKind: 'action',
          gridCell: ({ row }: { row: Row<UiProviderRow> }) => editButton(row, true),
        },
      },
    ];
  }, [manage]);

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return providers;
    return providers.filter(p => p.displayName.toLowerCase().includes(term) || p.provider.toLowerCase().includes(term));
  }, [providers, searchTerm]);

  // The first read (no provider on screen yet): the table holds placeholder rows, drawn with their real cells
  // (`loadingCells`), each cell its own loading form. A reload keeps the providers on screen. Until the table flag is
  // answered the table is loading too: one layout is never drawn and then replaced by the other.
  const gateLoading = tableGate === 'loading';
  const loadingRows = gateLoading || (isLoading && filtered.length === 0);
  const layout = tableLayoutFor(tableGate);
  const data = useMemo(
    () => (loadingRows ? loadingPlaceholderRows<UiProviderRow>(SSO_SKELETON_ROWS) : filtered),
    [loadingRows, filtered],
  );
  const table = useDataTable<UiProviderRow>({
    data,
    columns,
    getRowId: (row: UiProviderRow) => row.id,
    enableSorting: false,
  });

  if (error) {
    return <PageError message={error} />;
  }

  return (
    <PageLayout
      title="SSO Configurations"
      className="bg-ods-bg px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      backButton={{ label: 'Back', onClick: handleBack }}
      // While the providers load, the add action is drawn as a placeholder: a workspace typically has a provider left
      // to configure, so the action is the likely header.
      loadingActions={isLoading}
      actions={
        isLoading || availableForCreate.length > 0
          ? [
              {
                label: 'Add SSO Configuration',
                icon: <PlusCircleIcon />,
                variant: 'accent',
                onClick: () => setModalState({ open: true, mode: 'create', providerKey: '', displayName: '' }),
                requires: manage,
              },
            ]
          : undefined
      }
    >
      {/* Tenant-wide sign-in options: built-in OpenFrame login + open access for the tenant domain */}
      <SignInOptionsCard
        loading={isOpenframeLoading || (domainAccess !== 'denied' && isDomainLoading)}
        openframeSso={openframeSso}
        tenantDomain={domainAccess === 'allowed' ? tenantDomain : null}
        isOpenframeUpdating={isOpenframeUpdating}
        isAutoProvisionUpdating={isAutoProvisionUpdating}
        onOpenframeCheckedChange={handleOpenframeCheckedChange}
        onAutoProvisionToggle={handleAutoProvisionToggle}
        openframeRequires={manage}
        openAccessRequires={openAccess}
      />

      {/* The search pins with the column header under it while the page scrolls. */}
      <DataTable.Frame className="flex flex-col">
        <SearchToolbar placeholder="Search for SSO" value={searchTerm} onChange={setSearchTerm} />

        {/* A handful of rows under the sign-in card and the search: the grid keeps its natural height and the page
            scrolls. Card rows do not read the settings. */}
        <DataTable table={table} layout={layout} settings={SSO_TABLE_SETTINGS}>
          {/* The grid's count sits above the table; the card header carries its own (`rightSlot`). */}
          {layout === 'grid' && (
            <DataTable.Meta>
              <DataTable.RowCount itemName="result" loading={loadingRows} />
            </DataTable.Meta>
          )}
          <DataTable.Header
            rightSlot={<DataTable.RowCount itemName="result" loading={loadingRows} />}
            loading={loadingRows}
          />
          <DataTable.Body
            loading={isLoading || gateLoading}
            loadingCells={loadingRows}
            skeletonRows={SSO_SKELETON_ROWS}
            emptyState={{
              icon: <PasscodeIcon />,
              title: 'No SSO configurations',
              description: 'Set up your first SSO provider',
            }}
            onRowClick={openDetails}
            rowClassName="mb-1"
          />
        </DataTable>
      </DataTable.Frame>
      <SsoConfigModal
        isOpen={Boolean(modalState?.open)}
        onClose={() => setModalState(null)}
        mode={modalState?.mode ?? 'edit'}
        providerOptions={availableForCreate}
        providerKey={modalState?.providerKey || ''}
        providerDisplayName={modalState?.displayName || ''}
        initialClientId={modalState?.clientId}
        initialClientSecret={modalState?.clientSecret}
        initialMsTenantId={modalState?.msTenantId}
        initialAutoProvisionUsers={modalState?.autoProvisionUsers}
        initialAllowedDomains={modalState?.allowedDomains}
        onSubmit={async ({ provider, clientId, clientSecret, msTenantId, autoProvisionUsers, allowedDomains }) => {
          if (!provider) return;
          await updateProviderConfig(provider, {
            clientId,
            clientSecret,
            msTenantId,
            autoProvisionUsers,
            allowedDomains,
          });
          // Also enable the provider after saving
          await toggleProviderEnabled(provider, true);
          // New onboarding has no SSO step, so the activation event fires on the
          // actual provider save+enable (SINGULAR — backend counts it once per user).
          trackDashboardActivity(EVENT_SUBTYPE.ADD_SSO_IDP);
          await loadData();
        }}
      />
      <DisableOpenframeSsoModal
        open={isDisableOpenframeOpen}
        onOpenChange={setIsDisableOpenframeOpen}
        isPending={isOpenframeUpdating}
        onConfirm={() => void setOpenframeEnabled(false)}
      />
      <SsoConfigurationDetailsModal
        isOpen={Boolean(detailsRow)}
        onClose={() => setDetailsRow(null)}
        details={
          detailsRow
            ? {
                provider: detailsRow.provider,
                displayName: detailsRow.displayName,
                isEnabled: detailsRow.status.label === 'ACTIVE',
                clientId: detailsRow.original?.config?.clientId,
                clientSecret: detailsRow.original?.config?.clientSecret,
                allowedDomains: detailsRow.allowedDomains,
              }
            : null
        }
        isPending={isProviderActionPending}
        onEnable={() => detailsRow && void setProviderEnabled(detailsRow.provider, detailsRow.displayName, true)}
        onDisableRequest={() => setProviderConfirm('disable')}
        onDeleteRequest={() => setProviderConfirm('delete')}
        requires={manage}
      />
      <ConfirmDialog
        open={providerConfirm === 'disable'}
        onOpenChange={open => {
          if (!open) setProviderConfirm(null);
        }}
        title="Confirm Disabling"
        description={
          <>
            Are you sure you want to deactivate <span className="text-ods-error">{detailsRow?.displayName}</span>? This
            SSO configuration will not be available for sign-in until you re-enable it.
          </>
        }
        confirmLabel="Disable Configuration"
        variant="destructive"
        isPending={isProviderActionPending}
        onConfirm={() => {
          if (detailsRow) void setProviderEnabled(detailsRow.provider, detailsRow.displayName, false);
        }}
      />
      <ConfirmDialog
        open={providerConfirm === 'delete'}
        onOpenChange={open => {
          if (!open) setProviderConfirm(null);
        }}
        title="Confirm Deleting"
        description={
          <>
            Are you sure you want to delete <span className="text-ods-error">{detailsRow?.displayName}</span>? This SSO
            configuration will instantly become unavailable for login.
          </>
        }
        confirmLabel="Delete Configuration"
        variant="destructive"
        isPending={isProviderActionPending}
        onConfirm={() => {
          if (detailsRow) void deleteProvider(detailsRow.provider, detailsRow.displayName);
        }}
      />
    </PageLayout>
  );
}

const OPTION_ROW_CLASS =
  'items-center rounded-none border-0 bg-transparent [&>:first-child]:mt-0 [&>button]:bg-transparent [&_label]:text-h4';
const OPENFRAME_SSO_TITLE = 'Enable OpenFrame SSO';
const OPENFRAME_SSO_DESCRIPTION = 'Allow users to sign up and sign in with an OpenFrame account.';
const OPEN_ACCESS_TITLE = 'Open access for your domains';
const OPEN_ACCESS_DESCRIPTION =
  'Anyone with an account on your allowed domains can sign in to OpenFrame without an invitation. Their account is created automatically the first time they sign in.';

interface SignInOptionsCardProps {
  /** The OpenFrame login or the tenant domain has not answered: the card draws its own skeleton. */
  loading: boolean;
  openframeSso: { enabled: boolean } | null;
  tenantDomain: TenantDomainInfo | null;
  isOpenframeUpdating: boolean;
  isAutoProvisionUpdating: boolean;
  onOpenframeCheckedChange: (checked: boolean) => void;
  onAutoProvisionToggle: (checked: boolean) => void;
  /** What each switch needs (RBAC): unmet, the switch is drawn disabled with the reason. */
  openframeRequires?: ActionRequirement;
  openAccessRequires?: ActionRequirement;
}

/** Tenant-wide sign-in options: the built-in OpenFrame login and open access for the tenant domain. */
function SignInOptionsCard({
  loading,
  openframeSso,
  tenantDomain,
  isOpenframeUpdating,
  isAutoProvisionUpdating,
  onOpenframeCheckedChange,
  onAutoProvisionToggle,
  openframeRequires,
  openAccessRequires,
}: SignInOptionsCardProps) {
  // While the two answers are on their way: both rows a workspace typically has, their copy real (the open-access
  // sentence a workspace's own domain gets), each checkbox a bar of the box's size (the lib's `loading`).
  const isLoading = useLoadingScope() || !!loading;
  if (!isLoading && !openframeSso && !tenantDomain) return null;
  return (
    <Card className="overflow-hidden border-ods-border bg-ods-card">
      {(isLoading || openframeSso) && (
        <RequirementTooltip requires={openframeRequires} className="block">
          <CheckboxWithDescription
            id="openframe-sso-enabled"
            checked={openframeSso?.enabled ?? false}
            onCheckedChange={onOpenframeCheckedChange}
            disabled={isOpenframeUpdating || isUnmet(openframeRequires)}
            title={OPENFRAME_SSO_TITLE}
            description={OPENFRAME_SSO_DESCRIPTION}
            className={OPTION_ROW_CLASS}
            loading={isLoading}
          />
        </RequirementTooltip>
      )}
      {(isLoading || tenantDomain) && (
        <RequirementTooltip requires={openAccessRequires} className="block">
          <CheckboxWithDescription
            id="shared-auto-provision"
            checked={tenantDomain?.autoAllow ?? false}
            onCheckedChange={onAutoProvisionToggle}
            disabled={tenantDomain?.generic || isAutoProvisionUpdating || isUnmet(openAccessRequires)}
            title={OPEN_ACCESS_TITLE}
            description={
              tenantDomain?.generic
                ? `Generic domains like ${tenantDomain.domain} cannot be used for open access.`
                : OPEN_ACCESS_DESCRIPTION
            }
            className={cn(OPTION_ROW_CLASS, (isLoading || openframeSso) && 'border-t border-ods-border')}
            loading={isLoading}
          />
        </RequirementTooltip>
      )}
    </Card>
  );
}
