'use client';

import { useState } from 'react';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { getFullImageUrl } from '@/lib/image-url';
import { queryState } from '@/lib/query-state';
import { useTenantInfo, useUpdateTenantInfo } from '../hooks/use-tenant-info';
import type { UpdateTenantInfoInput } from '../types/tenant-info';
import { EditOrganizationModal } from './edit-organization-modal';
import { MspOrganizationCard } from './msp-organization-card';
import { ProfileCard } from './profile-card';

interface AccountSettingsCardProps {
  onEditProfile: () => void;
}

/**
 * Wrapper that groups the MSP organization row and the user {@link ProfileCard}
 * into a single bordered, rounded container. The wrapper owns the outer border
 * and corner radius; the inner rows are borderless and separated by a divider.
 */
export function AccountSettingsCard({ onEditProfile }: AccountSettingsCardProps) {
  const tenantQuery = useTenantInfo();
  const tenantInfo = tenantQuery.data;
  // `hasData`, not `isLoading`: a PAUSED query reports not-loading with no
  // data, which let the card fall back to the fabricated name "Your Organization"
  // and let Edit open a modal seeded from nothing — Save then wrote
  // `{ name: '', website: '' }` over the real organization.
  const { hasData: tenantLoaded } = queryState(tenantQuery);
  const updateTenantInfo = useUpdateTenantInfo();
  const [isOrgModalOpen, setIsOrgModalOpen] = useState(false);
  // The organization's name, website and logo are the tenant's settings (`updateTenantInfo`): Settings Manage, and
  // every customer, who all share them (RBAC). The row shows all three, so without them the dialog has nothing to add.
  const editOrganization = useEveryCustomerRequirement('SETTINGS_MANAGE');

  const orgName = tenantInfo?.name ?? '';
  const orgWebsite = tenantInfo?.website ?? '';
  const orgLogoUrl = getFullImageUrl(tenantInfo?.image?.imageUrl, tenantInfo?.image?.hash);

  const handleSaveOrganization = async (data: UpdateTenantInfoInput) => {
    await updateTenantInfo.mutateAsync(data);
  };

  return (
    <div className="overflow-hidden rounded-md border border-ods-border">
      {/* MSP organization row keeps a transparent background so the page surface
          (ods-bg) shows through, matching the design. */}
      <div className="border-b border-ods-border">
        <MspOrganizationCard
          name={orgName}
          website={orgWebsite}
          logoUrl={orgLogoUrl}
          loading={!tenantLoaded}
          onEditOrganization={tenantLoaded ? () => setIsOrgModalOpen(true) : undefined}
          editRequires={editOrganization}
        />
      </div>

      <div className="bg-ods-card">
        <ProfileCard onEditProfile={onEditProfile} />
      </div>

      <EditOrganizationModal
        isOpen={isOrgModalOpen}
        onClose={() => setIsOrgModalOpen(false)}
        organization={{ name: orgName, website: orgWebsite, image: tenantInfo?.image }}
        onSave={handleSaveOrganization}
        isSaving={updateTenantInfo.isPending}
      />
    </div>
  );
}
