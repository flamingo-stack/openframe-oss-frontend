'use no memo';
'use client';

import { type Control, Controller } from 'react-hook-form';
import { OrganizationFilter } from '@/app/(app)/tickets/components/organization-filter';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { routes } from '@/lib/routes';
import { OsNotice } from '../shared/os-notice';
import { PRODUCT_TYPE_OPTIONS } from './os-policy-options';
import type { OsPolicyFormValues } from './os-policy-schema';
import { OsPolicySection } from './os-policy-section';
import { OsPolicySelect } from './os-policy-select';

const HINT = `New devices of these customers and this type join this policy by themselves, and "Auto-update all devices" in Settings puts devices here too. A policy for one customer comes before the one for all customers. These fields don't change the device list below.`;

interface OsPolicyScopeFieldsProps {
  control: Control<OsPolicyFormValues>;
  disabled: boolean;
  /** The backend's word on another policy that covers the same or names a picked device, from the last save. */
  conflict: string | null;
}

/** Customers and Device Type (design P2b): whose new devices of which type join the policy by themselves. */
export function OsPolicyScopeFields({ control, disabled, conflict }: OsPolicyScopeFieldsProps) {
  const limited = useCustomerLimit() === 'limited';
  return (
    <OsPolicySection title="Customers and Device Type" hint={HINT}>
      {conflict && (
        <OsNotice
          tone="warning"
          title="This conflicts with another policy"
          description={conflict}
          actions={[{ label: 'Open Settings', href: routes.software.osSettings }]}
        />
      )}
      <div className="grid grid-cols-1 gap-[var(--spacing-system-m)] content-md:grid-cols-2">
        <div className="flex flex-col gap-[var(--spacing-system-xs)]">
          <span className="text-ods-text-primary text-h6">Customers</span>
          <Controller
            name="organizationIds"
            control={control}
            render={({ field, fieldState }) => (
              <OrganizationFilter
                value={field.value}
                onChange={field.onChange}
                disabled={disabled}
                placeholder={limited ? 'Select Customers' : undefined}
                error={fieldState.error?.message}
              />
            )}
          />
        </div>
        <OsPolicySelect
          control={control}
          name="osProductType"
          label="Device Type"
          options={PRODUCT_TYPE_OPTIONS}
          disabled={disabled}
        />
      </div>
    </OsPolicySection>
  );
}
