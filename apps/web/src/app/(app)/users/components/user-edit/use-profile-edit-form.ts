'use client';
'use no memo';

import { leavePage } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { graphql, useMutation } from 'react-relay';
import type { useProfileEditFormMutation as ProfileEditMutationType } from '@/__generated__/useProfileEditFormMutation.graphql';
import { useSeedForm } from '@/app/hooks/use-seed-form';
import { useGuardedSubmit } from '@/lib/form-save';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { scrollToFirstInvalidField } from '@/lib/scroll-to-first-invalid-field';
import { CONTACT_DEFAULT_VALUES, type ContactFormData, contactFieldsSchema, placeContactErrors } from './contact-form';
import { type ProfileEditRecord, profileEditSchema, toUpdateProfileInput } from './profile-edit-form';

// Selects what the user page and this form read: a profile has an id, so the page shows the change as soon as the
// form closes onto it.
const profileEditMutation = graphql`
  mutation useProfileEditFormMutation($input: UpdateProfileInput!) {
    updateProfile(input: $input) {
      profile {
        ...profilePage_profile
        ...profileEditForm_profile
      }
      userErrors {
        code
        message
        field
      }
    }
  }
`;

const SAVE_FAILED = 'Could not save the profile';

/**
 * The Edit Profile form: real from the first paint, seeded from `loaded` by its `useForm` owner. `record` is the one
 * the form was seeded from: the page draws the fields and their locks from it, and Save validates and diffs against
 * it (as Edit User does: a refetch landing on a dirty form does not become Save's baseline).
 */
export function useProfileEditForm(loaded: ProfileEditRecord | null) {
  const { toast } = useToast();
  const router = useRouter();
  const [commit, isSaving] = useMutation<ProfileEditMutationType>(profileEditMutation);
  const submit = useGuardedSubmit();

  // Assigned below: validation runs after the render, by when this is the record the render seeded.
  let record: ProfileEditRecord | null = null;
  const form = useForm<ContactFormData>({
    resolver: (values, context, options) =>
      record
        ? zodResolver(profileEditSchema(record))(values, context, options)
        : zodResolver(contactFieldsSchema())(values, context, options),
    defaultValues: CONTACT_DEFAULT_VALUES,
    mode: 'onChange',
  });
  record = useSeedForm(form, loaded, seeded => seeded.values);

  const save = (stored: ProfileEditRecord, values: ContactFormData) => {
    const leave = () => leavePage(router, routes.users.details(stored.id));
    const input = toUpdateProfileInput(stored, values);
    if (!input) {
      leave();
      return;
    }
    commit({
      variables: { input },
      onCompleted: ({ updateProfile: { profile, userErrors } }) => {
        if (userErrors.length === 0 && profile) {
          // A name, an address, a phone or a customer can move the person in or out of the Users list's search and
          // funnels, so its page (paged on the server) is read again.
          markListChanged('directoryUsers');
          const name = input.displayName ?? stored.displayName;
          toast({ title: 'Profile updated', description: `${name} was updated.`, variant: 'success' });
          leave();
          return;
        }
        // Nothing was written (`profile` is null exactly when `userErrors` is not empty): each refusal at its field.
        const description = placeContactErrors(
          userErrors,
          input.phones?.length ?? 0,
          (field, message) => form.setError(field, { type: 'server', message }),
          stored.directory,
        );
        toast({ title: SAVE_FAILED, description, variant: 'destructive' });
        scrollToFirstInvalidField();
      },
      onError: error => {
        toast({
          title: SAVE_FAILED,
          description: getRelayErrorMessage(error, 'Try again in a moment.'),
          variant: 'destructive',
        });
      },
    });
  };

  const handleSave = () => {
    const stored = record;
    // The seeded record outlives the read: once a refetch finds no profile, there is nothing left to save against.
    if (!loaded || !stored) return;
    submit<ContactFormData>(
      'Cannot save yet',
      (pass, fail) => void form.handleSubmit(pass, fail)(),
      values => save(stored, values),
    );
  };

  return { form, record, isSubmitting: isSaving, handleSave };
}
