'use no memo';

import type { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { UseFormReturn } from 'react-hook-form';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import type { ProfileForm } from './profile-contract';

/** The API's refusal of a name or a file goes under that field; anything else under the form and in a toast. */
export function showProfileSaveError(
  form: UseFormReturn<ProfileForm>,
  error: unknown,
  toast: ReturnType<typeof useToast>['toast'],
) {
  const message = getRelayErrorMessage(error, 'Failed to save the profile.');
  if (message.toLowerCase().includes('profile with this name')) {
    form.setError('name', { message }, { shouldFocus: true });
    return;
  }
  if (/syncml|bitlocker|locuri|xml/i.test(message)) {
    form.setError('payload', { message }, { shouldFocus: true });
    return;
  }
  form.setError('root', { message });
  toast({ title: 'Could not save the profile', description: message, variant: 'destructive' });
}
