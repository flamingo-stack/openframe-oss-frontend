'use client';

import { ImageUploader, type ImageUploaderProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { useEveryCustomerOnly } from '@/app/hooks/use-every-customer-requirement';

const MAX_LOGO_SIZE = 5 * 1024 * 1024;

/**
 * The company's logo, wherever it is set: Edit Organization and the two first-setup steps. Every customer sees it, so
 * the backend takes it only from a person with every customer (RBAC customer scope, CU-17tkuw6b742): for a limited one
 * the control is disabled with the reason, as the name and website beside it are.
 *
 * `disabled` on the uploader itself, not a disabled fieldset around it: that one does not stop a dropped file.
 */
export function TenantLogoUploader(props: Omit<ImageUploaderProps, 'disabled' | 'objectFit' | 'maxSize'>) {
  const requires = useEveryCustomerOnly();
  return (
    <RequirementTooltip requires={requires} className="block w-full">
      <ImageUploader {...props} objectFit="cover" maxSize={MAX_LOGO_SIZE} disabled={isUnmet(requires)} />
    </RequirementTooltip>
  );
}
