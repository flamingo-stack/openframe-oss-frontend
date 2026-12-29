'use client';

import { type ActionRequirement, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { routes } from '@/lib/routes';
import type { SessionMemoryEntry } from '../api/memory-chat-api';

export function KeepSessionMemoryAction({
  entry,
  onKeep,
  requires,
}: {
  entry: SessionMemoryEntry;
  onKeep: () => void;
  requires: ActionRequirement;
}) {
  const { savedCopy } = entry;
  if (savedCopy) {
    return (
      <Button
        variant="link"
        size="compact"
        noPaddingX
        href={routes.mingo.memory({ tab: savedCopy.kind === 'NOTE' ? 'notes' : 'rules', entry: savedCopy.id })}
      >
        Saved to Memory
      </Button>
    );
  }
  return (
    <RequirementTooltip requires={requires}>
      <Button type="button" variant="outline" size="compact" disabled={isUnmet(requires)} onClick={onKeep}>
        Keep
      </Button>
    </RequirementTooltip>
  );
}
