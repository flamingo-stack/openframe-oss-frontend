'use client';
'use no memo';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { graphql, useMutation } from 'react-relay';
import type { useAddContactFormMutation as AddContactMutationType } from '@/__generated__/useAddContactFormMutation.graphql';
import { useGuardedSubmit } from '@/lib/form-save';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { scrollToFirstInvalidField } from '@/lib/scroll-to-first-invalid-field';
import { type ContactFormData, placeContactErrors } from '../user-edit/contact-form';
import { ADD_CONTACT_DEFAULT_VALUES, addContactSchema, toCreateContactInput } from './add-contact-form';

const addContactMutation = graphql`
  mutation useAddContactFormMutation($input: CreateContactInput!) {
    createContact(input: $input) {
      profile {
        id
        displayName
        customers {
          name
        }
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

/** "Sam Okafor is now a contact at Acme Corp." (Figma "IAM" 7.1). */
function addedDescription({ displayName, customers }: { displayName: string; customers: readonly { name: string }[] }) {
  const [customer] = customers;
  return customer ? `${displayName} is now a contact at ${customer.name}.` : `${displayName} is now a contact.`;
}

/**
 * The Add Contact form. On success `onAdded` closes the window and the contact's page opens; the Users list behind it is
 * read again (`markListChanged`: the new person lands on a page the server sorts).
 */
export function useAddContactForm(organizationId: string | undefined, onAdded: () => void) {
  const { toast } = useToast();
  const router = useRouter();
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
          toast({ title: 'Contact added', description: addedDescription(profile), variant: 'success' });
          onAdded();
          router.push(routes.users.details(profile.id));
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
