'use client';

import { useOpeningKey } from '@/app/components/shared/use-opening-key';
import { NewRoleForm, type NewRoleFormProps } from './new-role-form';

/** Makes a role from another one's levels, to be edited on the page. One form for each opening. */
export function NewRoleModal(props: NewRoleFormProps) {
  const openingKey = useOpeningKey(props.isOpen);
  return openingKey > 0 ? <NewRoleForm key={openingKey} {...props} /> : null;
}
