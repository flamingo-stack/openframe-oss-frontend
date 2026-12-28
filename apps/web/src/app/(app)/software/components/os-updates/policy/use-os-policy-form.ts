'use no memo';
'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { collectFormErrorMessages } from '@/lib/collect-form-error-messages';
import {
  limitedOsPolicySchema,
  type OsPolicyFormValues,
  osPolicySchema,
  type PolicyDevicesInput,
} from './os-policy-schema';
import { devicesToMove, type PolicyDevice } from './policy-device';
import { usePolicyDeviceSelection } from './use-policy-device-selection';

/** A validated form, ready to save. */
export interface OsPolicySave {
  values: OsPolicyFormValues;
  devices: PolicyDevicesInput;
  /** The picks another policy names now: the save takes them from it. */
  moved: readonly PolicyDevice[];
}

/**
 * The policy form's state: its fields (react-hook-form + the schema) and its devices, kept apart because the picker
 * holds them (`usePolicyDeviceSelection`). `submit` validates both and hands the save to `onValid`.
 */
export function useOsPolicyForm(
  initialValues: OsPolicyFormValues,
  initialMachineIds: readonly string[],
  onValid: (save: OsPolicySave) => void,
) {
  const { toast } = useToast();
  const limit = useCustomerLimit();
  const schema = limit === 'limited' ? limitedOsPolicySchema : osPolicySchema;
  const form = useForm<OsPolicyFormValues>({ resolver: zodResolver(schema), defaultValues: initialValues });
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
      const moved = devicesToMove(selection.added);
      onValid({ values, devices: { machineIds: [...machineIds], moveDevices: moved.length > 0 }, moved });
    },
    errors => {
      toast({
        title: 'Check the policy',
        description: collectFormErrorMessages(errors).join(', '),
        variant: 'destructive',
      });
    },
  );

  return {
    form,
    selection,
    submit,
    /** Not known yet whether the policy needs a customer: nothing is saved until it is. */
    isLoadingAccess: limit === 'loading',
  };
}
