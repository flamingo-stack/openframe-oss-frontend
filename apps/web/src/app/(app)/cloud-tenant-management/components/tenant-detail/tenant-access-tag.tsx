'use client';

import { accessStateTag } from '@flamingo-stack/openframe-frontend-core/components/features';
import { FloatingTooltip, Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { accessStateHint, isReadable } from '../../utils/tenant-presentation';

/** The access state chip; a tenant that cannot be read says why on hover. */
export function TenantAccessTag({ state }: { state: string }) {
  const tag = <Tag {...accessStateTag(state)} />;
  if (isReadable(state)) return tag;
  return (
    <FloatingTooltip content={accessStateHint(state)} as="span">
      {tag}
    </FloatingTooltip>
  );
}
