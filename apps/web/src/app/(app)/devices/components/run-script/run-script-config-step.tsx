'use client';
'use no memo';

import { ScriptArguments } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  Button,
  CheckboxBlock,
  Input,
  Label,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useLazyLoadQuery, useMutation } from 'react-relay';
import { z } from 'zod';
import type { batchRunScriptMutation as BatchRunScriptMutationType } from '@/__generated__/batchRunScriptMutation.graphql';
import type {
  scriptDetailRelayQuery as ScriptDetailQueryType,
  scriptDetailRelayQuery$data,
} from '@/__generated__/scriptDetailRelayQuery.graphql';
import { ScriptSummaryCard } from '@/app/(app)/scripts/script/components/script-summary-card';
import { scriptArgumentSchema } from '@/app/(app)/scripts/shared/types/edit-script.types';
import { initiatorName } from '@/app/(app)/scripts/shared/utils/execution-helpers';
import { parseKeyValues, serializeKeyValues } from '@/app/(app)/scripts/shared/utils/script-key-values';
import {
  envVarsToInput,
  envVarsToPairs,
  platformsToIds,
  shellToId,
} from '@/app/(app)/scripts/shared/utils/script-mappers';
import { NO_ITEMS, useRetryKey } from '@/app/components/shared';
import { batchRunScriptMutation } from '@/graphql/scripts/batch-run-script-mutation';
import { scriptDetailRelayQuery } from '@/graphql/scripts/script-detail-relay';

const runFormSchema = z.object({
  timeout: z.number().min(1, 'Timeout must be at least 1 second').max(86400, 'Timeout cannot exceed 24 hours'),
  runAsUser: z.boolean(),
  scriptArgs: z.array(scriptArgumentSchema),
  envVars: z.array(scriptArgumentSchema),
});

type RunFormData = z.infer<typeof runFormSchema>;

/** The one empty row each list shows when the script has no saved values (empty rows are dropped on submit). */
const EMPTY_ARG_ROW = { id: 'arg-0', key: '', value: '' };
const EMPTY_ENV_ROW = { id: 'env-0', key: '', value: '' };

interface RunScriptConfigStepProps {
  scriptId: string;
  machineId: string;
  onBack: () => void;
  /** Script dispatched — advance to the "Scripts Running" confirmation. */
  onRan: () => void;
}

/**
 * Step 2 of the run-script modal — a mini "run script" view for a single device.
 * Shows the selected script's details and lets the user override the per-run
 * variables (timeout, privilege, arguments, env vars) before dispatching a
 * `batchRunScript` to this one machine. With its own boundary: in its scope the
 * reader draws its own loading form.
 */
export function RunScriptConfigStep(props: RunScriptConfigStepProps) {
  return (
    <LoadingSuspense label="Loading script settings">
      <RunScriptConfigStepReader {...props} />
    </LoadingSuspense>
  );
}

function RunScriptConfigStepReader(props: RunScriptConfigStepProps) {
  // In a loading scope (its boundary's fallback) it reads nothing: the step over no script, every part its own
  // loading state.
  if (useLoadingScope()) return <RunScriptConfigStepView {...props} script={null} />;
  return <RunScriptConfigStepLive {...props} />;
}

/** Suspends on the detail query. */
function RunScriptConfigStepLive(props: RunScriptConfigStepProps) {
  const data = useLazyLoadQuery<ScriptDetailQueryType>(
    scriptDetailRelayQuery,
    { id: props.scriptId },
    { fetchPolicy: 'store-and-network', fetchKey: useRetryKey() },
  );
  return <RunScriptConfigStepView {...props} script={data.script ?? null} />;
}

/**
 * The step over the script it is handed. In a loading scope it is drawn with no script (every part its own loading
 * state), so loading and loaded are one layout.
 */
function RunScriptConfigStepView({
  scriptId,
  machineId,
  onBack,
  onRan,
  script,
}: RunScriptConfigStepProps & { script: scriptDetailRelayQuery$data['script'] | null }) {
  const { toast } = useToast();
  const loading = useLoadingScope();
  const [commitBatchRun, isRunning] = useMutation<BatchRunScriptMutationType>(batchRunScriptMutation);

  const { control, handleSubmit, reset } = useForm<RunFormData>({
    resolver: zodResolver(runFormSchema),
    defaultValues: { timeout: 90, runAsUser: false, scriptArgs: [EMPTY_ARG_ROW], envVars: [EMPTY_ENV_ROW] },
  });

  // Seed the overridable fields from the script's saved defaults once it loads.
  // Show one empty row when there are none so the inputs are visible (the same row
  // the form starts with, so nothing appears when the script arrives); empty rows
  // are dropped on submit.
  useEffect(() => {
    if (!script) return;
    const parsedArgs = parseKeyValues(script.defaultArgs ? [...script.defaultArgs] : [], ' ');
    const parsedEnv = envVarsToPairs(script.envVars);
    reset({
      timeout: script.defaultTimeoutSeconds ?? 90,
      runAsUser: script.privilegeLevel === 'USER',
      scriptArgs: parsedArgs.length > 0 ? parsedArgs : [EMPTY_ARG_ROW],
      envVars: parsedEnv.length > 0 ? parsedEnv : [EMPTY_ENV_ROW],
    });
  }, [script, reset]);

  const onValid = (formData: RunFormData) => {
    commitBatchRun({
      variables: {
        input: {
          machineIds: [machineId],
          scriptId,
          privilegeLevel: formData.runAsUser ? 'USER' : 'ADMIN',
          args: serializeKeyValues(formData.scriptArgs, ' '),
          timeoutSeconds: formData.timeout,
          envVars: envVarsToInput(formData.envVars),
        },
      },
      onCompleted: () => onRan(),
      onError: err => {
        toast({
          title: 'Run failed',
          description: err instanceof Error ? err.message : 'Failed to dispatch script',
          variant: 'destructive',
        });
      },
    });
  };

  const onInvalid = (errors: Record<string, { message?: string }>) => {
    const firstError = Object.values(errors)[0];
    if (firstError?.message) {
      toast({ title: 'Validation error', description: firstError.message, variant: 'destructive' });
    }
  };

  if (!loading && !script) {
    return <p className="text-ods-text-secondary text-h6">Script not found.</p>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[var(--spacing-system-l)]">
      <div className="min-h-0 flex-1 space-y-[var(--spacing-system-l)] overflow-y-auto">
        <ScriptSummaryCard
          name={script?.name ?? ''}
          description={script?.description}
          shellId={script ? shellToId(script.shell) : ''}
          platforms={script ? platformsToIds(script.supportedPlatforms) : NO_ITEMS}
          author={script?.author ? initiatorName(script.author) : null}
          showTimeout={false}
        />

        <div className="grid grid-cols-1 items-end gap-[var(--spacing-system-l)] content-lg:grid-cols-2">
          <div>
            <Label className="text-ods-text-primary text-h4">Timeout</Label>
            <Controller
              name="timeout"
              control={control}
              render={({ field }) => (
                // In the loading scope the field draws its saved timeout as a bar and takes no input yet.
                <Input
                  type="number"
                  className="w-full"
                  value={field.value}
                  disabled={loading}
                  onChange={e => field.onChange(Number(e.target.value) || 0)}
                  endAdornment={<span className="text-ods-text-secondary text-h6">Seconds</span>}
                />
              )}
            />
          </div>

          <Controller
            name="runAsUser"
            control={control}
            render={({ field }) => (
              <CheckboxBlock
                checked={field.value}
                onCheckedChange={checked => field.onChange(checked === true)}
                label="Run as User"
                disabled={loading}
              />
            )}
          />
        </div>

        <div className="flex flex-col gap-[var(--spacing-system-l)]">
          <Controller
            name="scriptArgs"
            control={control}
            render={({ field }) => (
              <ScriptArguments
                arguments={field.value}
                onArgumentsChange={field.onChange}
                keyPlaceholder="Key"
                valuePlaceholder="Enter Value (empty=flag)"
                addButtonLabel="Add Script Argument"
                titleLabel="Script Arguments"
                labelVariant="large"
              />
            )}
          />
          <Controller
            name="envVars"
            control={control}
            render={({ field }) => (
              <ScriptArguments
                arguments={field.value}
                onArgumentsChange={field.onChange}
                keyPlaceholder="Key"
                valuePlaceholder="Enter Value"
                addButtonLabel="Add Variable"
                addSecretButtonLabel="Add Secret"
                titleLabel="Environment Vars"
                labelVariant="large"
              />
            )}
          />
        </div>
      </div>

      <div className="flex shrink-0 gap-[var(--spacing-system-mf)] border-t border-ods-border pt-[var(--spacing-system-mf)]">
        <Button variant="outline" onClick={onBack} disabled={loading || isRunning} className="flex-1">
          Back
        </Button>
        <Button
          variant="accent"
          onClick={handleSubmit(onValid, onInvalid)}
          disabled={loading || isRunning}
          loading={isRunning}
          className="flex-1"
        >
          {isRunning ? 'Running...' : 'Run Script'}
        </Button>
      </div>
    </div>
  );
}
