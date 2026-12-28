'use no memo';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { MdmProfileSeverity } from '@/generated/schema-enums';
import { type ProfileForm, profileFormSchema } from './profile-contract';

/** What the form holds while the record it starts from is read: drawn in the loading scope, never sent. */
const LOADING_PROFILE_FORM: ProfileForm = {
  name: '',
  organizationIds: [],
  payload: '',
  incidentRule: {
    createIncident: true,
    severity: MdmProfileSeverity.MEDIUM,
    createTicket: false,
    ticketStatusId: null,
    ticketAssigneeId: null,
  },
};

/**
 * The profile form's state, New and Edit alike. `loaded` is what the form starts from, undefined while it is read; the
 * placeholder is drawn in the loading scope meanwhile. react-hook-form applies `values` only after a paint, so the page
 * mounts a new form when `loaded` lands (the loading scope's form and the loaded one are different elements): its first
 * frame then holds it. A later refetch updates only the fields the user has not changed.
 */
export function useProfileForm(loaded: ProfileForm | undefined): UseFormReturn<ProfileForm> {
  return useForm<ProfileForm>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: loaded ?? LOADING_PROFILE_FORM,
    values: loaded,
    resetOptions: { keepDirtyValues: true },
  });
}
