'use client';

import { accessStateTag } from '@flamingo-stack/openframe-frontend-core/components/features';
import { FloatingTooltip, Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { accessStateHint, isReadable } from '../../utils/tenant-presentation';

/** The access state chip; a tenant that cannot be read says why, on hover and to a screen reader. */
export function TenantAccessTag({ state }: { state: string }) {
  const tag = <Tag {...accessStateTag(state)} />;
  if (isReadable(state)) return tag;
  const hint = accessStateHint(state);
  return (
    <FloatingTooltip content={hint} as="span">
      {tag}
      <span className="sr-only">{hint}</span>
    </FloatingTooltip>
  );
}
