'use client';

import { AgentMark, InteractiveSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMingoPinnedCommands } from '../hooks/use-mingo-pinned-commands';

/**
 * What the hub pins ("What to ask?"), as buttons under a greeting. While they load, each one that is known has its
 * loading form in its place, and one stands in until the hub has answered; none pinned, none drawn. `live` off (the shell holds
 * the page): the loading form too, as a click there would queue a request no dock takes, sent only after a session bound
 * for `/setup` is through the wizard.
 */
export function PinnedCommandButtons({ live, className }: { live: boolean; className?: string }) {
  const { commands, loading: isLoading, onStart } = useMingoPinnedCommands();
  const loading = useLoadingScope() || isLoading;
  if (loading || (!live && commands.length > 0))
    return (commands.length > 0 ? commands.map(command => command.id) : ['first']).map(id => (
      <InteractiveSkeleton.Button key={id} data-pinned-place className={className} />
    ));
  return commands.map(command => (
    <Button
      key={command.id}
      variant="outline"
      onClick={() => onStart(command)}
      leftIcon={<AgentMark agent="mingo" className="size-5" />}
      className={className}
    >
      {command.label}
    </Button>
  ));
}
