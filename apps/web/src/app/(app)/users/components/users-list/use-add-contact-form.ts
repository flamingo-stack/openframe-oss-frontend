'use client';
'use no memo';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { graphql, useMutation } from 'react-relay';
import type { useAddContactFormMutation as AddContactMutationType } from '@/__generated__/useAddContactFormMutation.graphql';
import { useGuardedSubmit } from '@/lib/form-save';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { scrollToFirstInvalidField } from '@/lib/scroll-to-first-invalid-field';
import { type ContactFormData, placeContactErrors } from '../user-edit/contact-form';
import { ADD_CONTACT_DEFAULT_VALUES, addContactSchema, toCreateContactInput } from './add-contact-form';

const addContactMutation = graphql`
  mutation useAddContactFormMutation($input: CreateContactInput!) {
    createContact(input: $input) {
      profile {
        id
        displayName
      }
      userErrors {
        code
        message
        field
      }
    }
  }
`;

const ADD_FAILED = 'Could not add the contact';

/**
 * The Add Contact form. On success the Users list is read again (`markListChanged`: the new person lands on a page
 * the server sorts) and `onAdded` closes the window.
 */
export function useAddContactForm(organizationId: string | undefined, onAdded: () => void) {
  const { toast } = useToast();
  const [commit, isSaving] = useMutation<AddContactMutationType>(addContactMutation);
  const submit = useGuardedSubmit();
  const form = useForm<ContactFormData>({
    resolver: zodResolver(addContactSchema(organizationId)),
    defaultValues: ADD_CONTACT_DEFAULT_VALUES,
    mode: 'onChange',
  });

  const save = (values: ContactFormData) => {
    const input = toCreateContactInput(values, organizationId);
    commit({
      variables: { input },
      onCompleted: ({ createContact: { profile, userErrors } }) => {
        if (userErrors.length === 0 && profile) {
          markListChanged('directoryUsers');
          toast({ title: 'Contact added', description: `${profile.displayName} was added.`, variant: 'success' });
          onAdded();
          return;
        }
        // Nothing was written (`profile` is null exactly when `userErrors` is not empty): each refusal at its field.
        const description = placeContactErrors(userErrors, input.phones?.length ?? 0, (field, message) =>
          form.setError(field, { type: 'server', message }),
        );
        toast({ title: ADD_FAILED, description, variant: 'destructive' });
        scrollToFirstInvalidField();
      },
      onError: error => {
        toast({
          title: ADD_FAILED,
          description: getRelayErrorMessage(error, 'Try again in a moment.'),
          variant: 'destructive',
        });
      },
    });
  };

  const handleAdd = () =>
    submit<ContactFormData>('Cannot add yet', (pass, fail) => void form.handleSubmit(pass, fail)(), save);

  return { form, isSubmitting: isSaving, handleAdd };
}
