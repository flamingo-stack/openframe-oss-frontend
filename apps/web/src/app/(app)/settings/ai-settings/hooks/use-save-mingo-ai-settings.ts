'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { handleApiError } from '@/lib/handle-api-error';
import type { AgentAiConfigInput } from '../types/ai-settings';
import { useUpdateAdminAiConfig } from './use-agent-ai-config';

export function useSaveMingoAiSettings(onSaved: () => void) {
  const { toast } = useToast();
  const { update, isPending } = useUpdateAdminAiConfig();

  function save(input: AgentAiConfigInput) {
    if (isPending) return;
    void update(input).then(
      () => {
        toast({ title: 'Saved', description: 'Mingo AI settings updated', variant: 'success' });
        onSaved();
      },
      error => handleApiError(error, toast, 'Save failed'),
    );
  }

  return { save, isPending };
}
