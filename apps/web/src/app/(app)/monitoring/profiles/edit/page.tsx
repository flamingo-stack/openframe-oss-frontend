'use client';

import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';
import { EditProfile } from '../profile-edit';

export default function EditMdmProfilePage() {
  const id = useRequiredIdParam(routes.monitoring.profiles);
  return id ? <EditProfile id={id} /> : null;
}
