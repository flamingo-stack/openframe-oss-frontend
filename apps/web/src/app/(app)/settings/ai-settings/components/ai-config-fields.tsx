'use client';
'use no memo';

import { NamedIcon } from '@flamingo-stack/openframe-frontend-core/components';
import {
  RadioGroupBlock,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller, type FieldValues } from 'react-hook-form';
import { getProviderModelLabel, type SupportedModelsByProvider } from '../hooks/use-supported-models';
import type { AiLogicFormValues } from '../types/ai-logic.types';
import type { AIProvider, AnswerStyle } from '../types/ai-settings';
import {
  ANSWER_STYLE_OPTIONS,
  LLM_PROVIDER_ICON,
  LLM_PROVIDER_LABEL,
  LLM_PROVIDER_OPTIONS,
} from '../utils/ai-settings-display';

interface AiProviderModelFieldsProps<T extends AiLogicFormValues & FieldValues> {
  control: Control<T>;
  /** Watched provider; drives the model option list. */
  llmProvider: AIProvider;
  modelsByProvider: SupportedModelsByProvider | undefined;
  /** Clears the selected model when the provider changes. */
  onProviderChange: () => void;
  /** Provider select's label and accessible name ("Default Model Provider" on the Mingo tab). */
  providerLabel?: string;
  /** Model select's label and accessible name ("Default Model" on the Mingo tab). */
  modelLabel?: string;
}

/** A provider's mark and name, as the provider select draws it in its menu and in its trigger. */
function ProviderLabel({ provider }: { provider: AIProvider }) {
  return (
    <span className="flex items-center gap-2">
      <NamedIcon icon={LLM_PROVIDER_ICON[provider]} className="h-5 w-5" />
      {LLM_PROVIDER_LABEL[provider]}
    </span>
  );
}

/**
 * LLM Provider + Provider Model selects, rendered side by side. Split out from
 * the answer-style fields so hosts can place it independently (e.g. the customer
 * tab keeps it in the top block, above the previews, per design).
 */
export function AiProviderModelFields<T extends AiLogicFormValues & FieldValues>({
  control,
  llmProvider,
  modelsByProvider,
  onProviderChange,
  providerLabel = 'LLM Provider',
  modelLabel = 'Provider Model',
}: AiProviderModelFieldsProps<T>) {
  // The generic constraint guarantees the form has the AI-logic fields; cast
  // narrows Control to that shape for type-safe field names.
  const aiControl = control as unknown as Control<AiLogicFormValues>;
  const providerOptions = LLM_PROVIDER_OPTIONS.filter(provider => modelsByProvider?.[provider]?.length);
  const modelOptions = modelsByProvider?.[llmProvider] ?? [];

  return (
    <div className="flex flex-row gap-[var(--spacing-system-l)]">
      <div className="min-w-0 flex-1">
        <Controller
          name="llmProvider"
          control={aiControl}
          render={({ field, fieldState }) => (
            <Select
              value={field.value}
              disabled={providerOptions.length === 0}
              onValueChange={value => {
                field.onChange(value);
                onProviderChange();
              }}
            >
              <SelectTrigger
                aria-label={providerLabel}
                label={providerLabel}
                labelVariant="large"
                error={fieldState.error?.message}
              >
                <SelectValue placeholder="Select a provider">
                  {/* Drawn here, not from the selected item, so a saved provider the catalog no longer offers
                      (or a catalog still loading) looks the same as a live one. Known providers only:
                      NamedIcon throws on an icon it does not hold. */}
                  {LLM_PROVIDER_OPTIONS.includes(field.value) ? <ProviderLabel provider={field.value} /> : undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {providerOptions.map(provider => (
                  <SelectItem key={provider} value={provider}>
                    <ProviderLabel provider={provider} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <div className="min-w-0 flex-1">
        <Controller
          name="providerModel"
          control={aiControl}
          render={({ field, fieldState }) => (
            <Select value={field.value} onValueChange={field.onChange} disabled={modelOptions.length === 0}>
              <SelectTrigger
                aria-label={modelLabel}
                label={modelLabel}
                labelVariant="large"
                error={fieldState.error?.message}
              >
                <SelectValue placeholder="Select a model">
                  {field.value ? getProviderModelLabel(modelsByProvider, llmProvider, field.value) : undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {modelOptions.map(model => (
                  <SelectItem key={model.value} value={model.value}>
                    {model.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </div>
    </div>
  );
}

interface AiAnswerStyleFieldsProps<T extends AiLogicFormValues & FieldValues> {
  control: Control<T>;
  /** Watched answer style; CUSTOM reveals the custom prompt field. */
  answerStyle: AnswerStyle;
}

/** Answer Style radio group + the conditional custom-prompt textarea. */
export function AiAnswerStyleFields<T extends AiLogicFormValues & FieldValues>({
  control,
  answerStyle,
}: AiAnswerStyleFieldsProps<T>) {
  const aiControl = control as unknown as Control<AiLogicFormValues>;

  return (
    <>
      <Controller
        name="answerStyle"
        control={aiControl}
        render={({ field, fieldState }) => (
          <div className="flex flex-col gap-1">
            <span className="text-ods-text-primary text-h4">Answer Style</span>
            <RadioGroupBlock
              variant="grouped"
              value={field.value}
              onValueChange={field.onChange}
              options={ANSWER_STYLE_OPTIONS}
              itemClassName="p-[var(--spacing-system-sf)] gap-[var(--spacing-system-s)] [&>button]:size-4 content-md:[&>button]:size-6"
              error={fieldState.error?.message}
            />
          </div>
        )}
      />

      {answerStyle === 'CUSTOM' && (
        <Controller
          name="customPrompt"
          control={aiControl}
          render={({ field, fieldState }) => (
            <Textarea
              {...field}
              label="AI Model Custom Prompt"
              labelVariant="large"
              error={fieldState.error?.message}
              rows={6}
            />
          )}
        />
      )}
    </>
  );
}
