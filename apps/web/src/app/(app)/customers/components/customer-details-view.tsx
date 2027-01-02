/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import {
  LoadError,
  NotFoundError,
  type PageActionButton,
  PageLayout,
  TabContent,
  TabNavigation,
} from '@flamingo-stack/openframe-frontend-core';
import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  BoxArchiveIcon,
  PenEditIcon,
  Refresh01RightIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { useTenantManagementV2Gate } from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import { useIncidentGroupsGate } from '@/app/(app)/incidents/hooks/use-incidents-gate';
import { ViewGate } from '@/app/components/access/view-gate';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { usePermissionLookup, usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { useAddressRouter } from '@/lib/address-router';
import { drawsNewForm, type FeatureFlagGate } from '@/lib/feature-flags';
import { getFullImageUrl } from '@/lib/image-url';
import { markListChanged } from '@/lib/list-refresh';
import { type CustomerDetailTab, type CustomerEditTab, routes } from '@/lib/routes';
import { runtimeEnv } from '@/lib/runtime-config';
import { useTrackOpenView } from '../../mingo/context/use-track-open-view';
import { useCustomerArchive } from '../hooks/use-customer-archive';
import { customerDetailsQueryKeys, useCustomerDetails } from '../hooks/use-customer-details';
import { useCustomerDeviceGuardrailsGate } from '../hooks/use-customer-device-guardrails-gate';
import { customersQueryKeys } from '../hooks/use-customers';
import { isArchivedCustomer } from '../utils/map-organization';
import { ArchiveCustomerModal } from './archive-customer-modal';
import {
  CUSTOM_AI_ASSISTANT_TAB_ID,
  CUSTOMER_DEVICE_GUARDRAILS_TAB_ID,
  CUSTOMER_GROUPS_TAB_ID,
  CUSTOMER_GUARDRAILS_TAB_ID,
  CUSTOMER_INCIDENT_SETTINGS_TAB_ID,
  CUSTOMER_MEMORY_TAB_ID,
  CUSTOMER_USERS_TAB_ID,
  customerTabView,
  getCustomerTabComponent,
  getCustomerTabs,
} from './details-tabs/customer-tabs';
import { RestoreCustomerModal } from './restore-customer-modal';

interface CustomerDetailsViewProps {
  id: string;
}

// Details-page tabs with a counterpart on the edit page ("Edit Customer"
// deep-links into it); unmapped tabs land on the edit page's Details tab.
const DETAIL_TO_EDIT_TAB: Partial<Record<CustomerDetailTab, CustomerEditTab>> = {
  [CUSTOM_AI_ASSISTANT_TAB_ID]: 'ai-configuration',
  [CUSTOMER_GUARDRAILS_TAB_ID]: 'guardrails',
  [CUSTOMER_DEVICE_GUARDRAILS_TAB_ID]: 'device-guardrails',
};

/**
 * The failed state's frame: the padding the page's content has at every width (the page splits it between its frame
 * from `content-md` and its content below, around its card header; the failed state has no card).
 */
const FAILED_PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

export function CustomerDetailsView({ id }: CustomerDetailsViewProps) {
  const router = useAddressRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedTab = searchParams?.get('tab') ?? 'devices';

  // Controlled mode for TabNavigation: derive activeTab from URL directly.
  // This avoids a flicker bug in TabNavigation's `urlSync` mode where its
  // internal URL-sync effect fires after an urgent state update but before
  // `router.replace` has propagated, briefly resetting the active tab to the
  // URL's previous value.
  const handleTabChange = useCallback(
    (tabId: string) => {
      const params = new URLSearchParams(searchParams?.toString() ?? '');
      params.set('tab', tabId);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  const { organization, isLoading, error, missing } = useCustomerDetails(id);

  // The customer AI-assistant and guardrails tabs read per-org settings from the
  // openframe-saas-ai-agent service (/chat/graphql), so they're saas-tenant only.
  const isSaasTenant = runtimeEnv.appMode() === 'saas-tenant';
  // Not saas-gated: the remote access permission is in the OSS tenant too (MeshCentral runs there). Tri-state gate: the
  // tab is kept while the gate reads (its likely answer; a deep link to it draws it in a loading scope below); it hides
  // only on 'off'.
  const deviceGuardrailsGate = useCustomerDeviceGuardrailsGate();
  const showDeviceGuardrails = deviceGuardrailsGate !== 'off';
  // Directory users and groups (Tenant Management Phase 2, SaaS only): on in every SaaS environment, so kept while the
  // gate reads, as the guardrails above.
  const directoryGate = useTenantManagementV2Gate();
  const showDirectory = isSaasTenant && drawsNewForm(directoryGate);
  // Mingo Memory and Incident Settings (they come with grouped incidents) are not on everywhere: while their gate reads
  // only a link to one keeps it, or the strip would draw a tab that then goes.
  const memoryGate = useFeatureFlagGate('ai-mingo-conversation-memory-management');
  const showMemory =
    isSaasTenant && (memoryGate === 'on' || (memoryGate === 'loading' && requestedTab === CUSTOMER_MEMORY_TAB_ID));
  const incidentGroupsGate = useIncidentGroupsGate();
  const showIncidentSettings =
    incidentGroupsGate === 'on' ||
    (incidentGroupsGate === 'loading' && requestedTab === CUSTOMER_INCIDENT_SETTINGS_TAB_ID);
  // A tab whose gate is still reading draws its loading form and reads nothing.
  const tabGates: Record<string, FeatureFlagGate> = {
    [CUSTOMER_DEVICE_GUARDRAILS_TAB_ID]: deviceGuardrailsGate,
    [CUSTOMER_USERS_TAB_ID]: directoryGate,
    [CUSTOMER_GROUPS_TAB_ID]: directoryGate,
    [CUSTOMER_MEMORY_TAB_ID]: memoryGate,
    [CUSTOMER_INCIDENT_SETTINGS_TAB_ID]: incidentGroupsGate,
  };
  // RBAC (CU-17tkuw6b73x): a tab whose View the person does not have is left out; while the answer is read it stays, as
  // most people keep it, and `ViewGate` below holds its panel.
  const access = usePermissionLookup();
  const tabs = useMemo(
    () =>
      getCustomerTabs({
        showDirectory,
        showCustomAiAssistant: isSaasTenant,
        showGuardrails: isSaasTenant,
        showDeviceGuardrails,
        showMemory,
        showIncidentSettings,
        access,
      }),
    [showDirectory, isSaasTenant, showDeviceGuardrails, showMemory, showIncidentSettings, access],
  );
  // The first tab there is (Devices, unless it is left out) when the link names none, or one that is not here.
  const activeTab = (tabs.some(tab => tab.id === requestedTab) ? requestedTab : tabs[0].id) as CustomerDetailTab;

  // Register this organization as the Mingo "open view".
  useTrackOpenView(
    organization ? { type: OPENFRAME_RECORD_KIND.ORGANIZATION, id, label: organization.name || id } : null,
    { loading: isLoading },
  );
  const { checkCanArchive, archiveOrganization, restoreOrganization } = useCustomerArchive();
  // RBAC: archiving, restoring and editing the customer need Manage on Customers; drawn disabled with the reason.
  const manageCustomers = usePermissionRequirement('CUSTOMERS_MANAGE');
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [canArchive, setCanArchive] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isPending, setIsPending] = useState(false);

  const isArchived = isArchivedCustomer(organization);

  const customersList = isArchived ? routes.customers.list({ tab: 'archived' }) : routes.customers.list();
  const handleBack = useSafeBack(customersList);

  const handleArchiveClick = useCallback(async () => {
    if (!organization) return;
    setIsChecking(true);
    try {
      const result = await checkCanArchive(organization.organizationId);
      setCanArchive(result);
      setArchiveModalOpen(true);
    } catch {
      setCanArchive(false);
      setArchiveModalOpen(true);
    } finally {
      setIsChecking(false);
    }
  }, [organization, checkCanArchive]);

  const handleArchiveConfirm = useCallback(async () => {
    if (!organization) return;
    setIsPending(true);
    try {
      await archiveOrganization(organization.organizationId);
      // The customers list pages through Relay: it reads its page again (the customer leaves Active, joins Archived).
      markListChanged('customers');
      await queryClient.invalidateQueries({ queryKey: customersQueryKeys.all });
      await queryClient.invalidateQueries({ queryKey: customerDetailsQueryKeys.detail(id) });
      toast({ title: 'Customer archived', description: `${organization.name} was archived` });
      router.push(routes.customers.list({ tab: 'archived' }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to archive customer';
      toast({ title: 'Archive failed', description: msg, variant: 'destructive' });
    } finally {
      setIsPending(false);
    }
  }, [organization, archiveOrganization, queryClient, id, toast, router]);

  const handleRestoreConfirm = useCallback(async () => {
    if (!organization) return;
    setIsPending(true);
    try {
      await restoreOrganization(organization.organizationId);
      markListChanged('customers');
      await queryClient.invalidateQueries({ queryKey: customersQueryKeys.all });
      await queryClient.invalidateQueries({ queryKey: customerDetailsQueryKeys.detail(id) });
      toast({ title: 'Customer restored', description: `${organization.name} was restored` });
      router.push(routes.customers.list());
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to restore customer';
      toast({ title: 'Restore failed', description: msg, variant: 'destructive' });
    } finally {
      setIsPending(false);
    }
  }, [organization, restoreOrganization, queryClient, id, toast, router]);

  const actions = useMemo<PageActionButton[]>(() => {
    if (!organization) return [];
    const archiveAction: PageActionButton = isArchived
      ? {
          label: 'Restore Customer',
          variant: 'outline',
          icon: <Refresh01RightIcon className="h-5 w-5 text-ods-text-secondary" />,
          onClick: () => setRestoreModalOpen(true),
          disabled: organization.isDefault,
          requires: manageCustomers,
        }
      : {
          label: 'Archive Customer',
          variant: 'outline',
          icon: <BoxArchiveIcon className="h-5 w-5 text-ods-text-secondary" />,
          onClick: handleArchiveClick,
          disabled: organization.isDefault || isChecking,
          loading: isChecking,
          requires: manageCustomers,
        };

    // Land on the edit tab matching the currently open details tab; tabs
    // without an edit counterpart fall back to the edit page's default.
    const editHref = routes.customers.edit(id, { tab: DETAIL_TO_EDIT_TAB[activeTab] });
    // A client-side push, not `href`: the save on the edit page returns with
    // `router.back()`, and only an in-document navigation keeps the details
    // page on the query cache the save has just updated. A link that opens a
    // new document comes back from the browser's back-forward cache instead,
    // with the values from before the save.
    const editAction: PageActionButton = {
      label: 'Edit Customer',
      variant: 'outline',
      icon: <PenEditIcon className="h-5 w-5 text-ods-text-secondary" />,
      onClick: () => router.push(editHref),
      requires: manageCustomers,
    };

    return [archiveAction, editAction];
  }, [organization, isArchived, isChecking, handleArchiveClick, id, activeTab, router, manageCustomers]);

  // While the customer loads the page draws itself in a loading scope (`LoadingWhen` below): the header its own
  // skeleton, the tab strip for real (static labels), and the open tab its own loading state. A tab that needs only
  // the id has it from the URL, so its read starts at once.
  const loading = useLoadingScope() || isLoading;

  // A customer that could not be read: the error under the page's title, so the header keeps its section and crumb.
  if (!loading && error && !missing) {
    return (
      <PageLoadFailure title="Customer" listHref={customersList} className={FAILED_PAGE_CLASS}>
        <LoadError message={`Error loading customer: ${error}`} />
      </PageLoadFailure>
    );
  }

  if (!loading && !organization) {
    return (
      <PageLoadFailure title="Customer" listHref={customersList} className={FAILED_PAGE_CLASS}>
        <NotFoundError message="Customer not found" />
      </PageLoadFailure>
    );
  }

  const subtitleParts = [organization?.website, organization?.industry].filter(Boolean);
  // `''` while loading: the header draws the subtitle row as a skeleton.
  const subtitle = loading ? '' : subtitleParts.length > 0 ? subtitleParts.join(' • ') : undefined;

  const logoSrc = organization ? getFullImageUrl(organization.imageUrl, organization.imageHash) : undefined;

  return (
    <>
      <LoadingWhen loading={loading}>
        <PageLayout
          loading={loading}
          loadingActions={loading}
          title={organization ? organization.name || 'Customer' : ''}
          subtitle={subtitle}
          image={{ src: logoSrc || '', alt: organization?.name || 'Customer' }}
          className="content-md:px-[var(--spacing-system-l)] content-md:pb-[var(--spacing-system-l)]"
          backButton={{
            label: 'Back',
            onClick: handleBack,
          }}
          actions={actions}
          contentClassName="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)] content-md:px-0 content-md:pb-0"
          headerVariant="card"
        >
          <TabNavigation tabs={tabs} activeTab={activeTab} onTabChange={handleTabChange} staticLabels>
            {tab => (
              // The layout of the tables in the tabs (Tickets, Users, Groups). No `fill`: a tab is one section of the
              // customer's page, so the page scrolls, not the table.
              <TableLayoutScope>
                <ViewGate permission={customerTabView(tab)}>
                  <LoadingWhen loading={tabGates[tab] === 'loading'}>
                    <TabContent
                      activeTab={tab}
                      TabComponent={getCustomerTabComponent(tab)}
                      componentProps={{ organizationId: id, organization }}
                    />
                  </LoadingWhen>
                </ViewGate>
              </TableLayoutScope>
            )}
          </TabNavigation>
        </PageLayout>
      </LoadingWhen>

      <ArchiveCustomerModal
        open={archiveModalOpen}
        onOpenChange={setArchiveModalOpen}
        canArchive={canArchive}
        onConfirm={handleArchiveConfirm}
        isPending={isPending}
      />

      <RestoreCustomerModal
        open={restoreModalOpen}
        onOpenChange={setRestoreModalOpen}
        onConfirm={handleRestoreConfirm}
        isPending={isPending}
      />
    </>
  );
}
