'use client';

import { AgentMark } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type ActionRequirement,
  type SplitButtonIconAction,
  unmetRequirement,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMingoHidden } from '@/app/hooks/use-mingo-access';
import type { DialogIntent } from '../../tickets/constants';
import { useMingoLauncherStore } from '../stores/mingo-launcher-store';

/**
 * "Generate with AI": the Mingo segment of a create button. It opens Mingo on a
 * new dialog created with `intent`, where Mingo greets first and walks the user
 * through creating that entity. Inert while no chat is mounted to receive it
 * (a locked workspace), like every other Mingo launcher. Mingo's mark is its
 * identity's (`AgentMark`), as every Mingo icon is.
 *
 * `requires` is the create button's own requirement (RBAC: Manage on the entity's area). The button's `requires`
 * disables only its main half, and Mingo would go on to create the entity for someone who may not, so unmet, this half
 * is inert too; the button's tooltip already says why.
 *
 * `undefined` for a person without Mingo (`useMingoHidden`): the create button is then a plain one.
 */
export function useGenerateWithAiAction(
  intent: DialogIntent,
  requires?: ActionRequirement,
): SplitButtonIconAction | undefined {
  const noMingo = useMingoHidden();
  const canOpenMingo = useMingoLauncherStore(state => state.dockMounted);
  const startIntentChat = useMingoLauncherStore(state => state.startIntentChat);

  if (noMingo) return undefined;
  return {
    // In the button's own colour, as the icon beside it: dark on an accent (an empty list's create
    // button), secondary on an outline one.
    icon: <AgentMark agent="mingo" className="h-6 w-6" color="currentColor" />,
    'aria-label': 'Generate with AI',
    onClick: () => startIntentChat(intent),
    disabled: !canOpenMingo || unmetRequirement(requires) !== undefined,
  };
}
