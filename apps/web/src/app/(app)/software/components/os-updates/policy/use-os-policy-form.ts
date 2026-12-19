'use no memo';
'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { collectFormErrorMessages } from '@/lib/collect-form-error-messages';
import { type OsPolicyFormValues, osPolicySchema } from './os-policy-schema';
import { usePolicyDeviceSelection } from './use-policy-device-selection';

/**
 * The policy form's state: its fields (react-hook-form + the schema) and its devices, kept apart because the picker
 * holds them (`usePolicyDeviceSelection`). `submit` validates both and hands the values to `onValid`.
 */
export function useOsPolicyForm(
  initialValues: OsPolicyFormValues,
  initialMachineIds: readonly string[],
  onValid: (values: OsPolicyFormValues, machineIds: readonly string[]) => void,
) {
  const { toast } = useToast();
  const form = useForm<OsPolicyFormValues>({ resolver: zodResolver(osPolicySchema), defaultValues: initialValues });
  const selection = usePolicyDeviceSelection(initialMachineIds);
  const { machineIds } = selection;

  const submit = form.handleSubmit(
    values => {
      if (machineIds.size === 0) {
        toast({
          title: 'No devices selected',
          description: 'A policy needs at least one device.',
          variant: 'destructive',
        });
        return;
      }
      onValid(values, [...machineIds]);
    },
    errors => {
      toast({
        title: 'Check the policy',
        description: collectFormErrorMessages(errors).join(', '),
        variant: 'destructive',
      });
    },
  );

  return { form, selection, submit };
}
