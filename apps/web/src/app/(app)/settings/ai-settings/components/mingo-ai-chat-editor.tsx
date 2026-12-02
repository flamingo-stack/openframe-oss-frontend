'use client';
'use no memo';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { collectFormErrorMessages } from '@/lib/collect-form-error-messages';
import { scrollToFirstInvalidField } from '@/lib/scroll-to-first-invalid-field';
import type { SupportedModelsByProvider } from '../hooks/use-supported-models';
import type { AgentAiConfig, AgentAiConfigInput, AiQuickAction } from '../types/ai-settings';
import {
  getMingoAiChatDefaults,
  MINGO_AI_CHAT_FORM_ID,
  type MingoAiChatFormValues,
  mingoAiChatSchema,
  toMingoAiChatSubmit,
} from '../types/mingo-ai-chat.types';
import { MINGO_DEFAULT_MODEL_LABELS } from '../utils/ai-settings-display';
import { AiAnswerStyleFields, AiProviderModelFields } from './ai-config-fields';
import { MINGO_QUICK_ACTIONS_CONFIG } from './ai-settings-quick-actions';
import { AiSettingsQuickActionsEditor } from './ai-settings-quick-actions-editor';

interface MingoAiChatEditorProps {
  aiConfig?: AgentAiConfig;
  modelsByProvider?: SupportedModelsByProvider;
  defaultActions?: AiQuickAction[];
  onSubmit?: (input: AgentAiConfigInput) => void;
}

export function MingoAiChatEditor({ aiConfig, modelsByProvider, defaultActions, onSubmit }: MingoAiChatEditorProps) {
  const { toast } = useToast();
  const form = useForm<MingoAiChatFormValues>({
    resolver: zodResolver(mingoAiChatSchema),
    defaultValues: aiConfig && getMingoAiChatDefaults(aiConfig),
  });
  const initialValues = form.formState.defaultValues;
  const llmProvider = form.watch('llmProvider');
  const answerStyle = form.watch('answerStyle');
  const submit = form.handleSubmit(
    values => {
      if (!aiConfig || !onSubmit) return;
      const { llmProvider: provider, providerModel, ...settings } = toMingoAiChatSubmit(values);
      const includesModel =
        !aiConfig.id || provider !== initialValues?.llmProvider || providerModel !== initialValues?.providerModel;
      onSubmit(includesModel ? { ...settings, llmProvider: provider, providerModel } : settings);
    },
    errors => {
      if (!onSubmit) return;
      // The message names the field, so a screen reader hears what to fix from the toast; focus then lands on it.
      const messages = [...new Set(collectFormErrorMessages(errors))];
      toast({
        title: 'Check the settings fields',
        description: messages.length > 0 ? messages.join(', ') : 'Complete the highlighted fields and save again.',
        variant: 'destructive',
      });
      scrollToFirstInvalidField();
    },
  );

  return (
    <form id={MINGO_AI_CHAT_FORM_ID} onSubmit={submit} className="flex flex-col gap-[var(--spacing-system-l)]">
      <AiProviderModelFields
        control={form.control}
        llmProvider={llmProvider}
        modelsByProvider={modelsByProvider}
        onProviderChange={() => form.setValue('providerModel', '')}
        {...MINGO_DEFAULT_MODEL_LABELS}
      />

      <AiAnswerStyleFields control={form.control} answerStyle={answerStyle} />

      <AiSettingsQuickActionsEditor
        control={form.control}
        title="Mingo Quick Actions"
        agentConfig={MINGO_QUICK_ACTIONS_CONFIG}
        defaultActions={defaultActions}
        className="mt-8"
      />
    </form>
  );
}
