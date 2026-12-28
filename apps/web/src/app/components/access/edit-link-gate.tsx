'use client';

import { useSearchParams } from 'next/navigation';
import { EditFormGate, type EditFormGateProps } from './edit-form-gate';

/**
 * `?edit=true` opens a settings page in its edit form (the customers' "Edit Default Appearance" and "Edit Default
 * Guardrails" link so). That form only changes the area, so it needs the area's Manage (RBAC, CU-17tkuw6b73x), and it
 * changes what every customer shares, so it needs every customer (CU-17tkuw6b742): without either the link shows the
 * access message rather than an editor whose Save the backend refuses. Without the param the page needs nothing here:
 * its View is the layout's, and its Edit draws its own requirement.
 */
export function EditLinkGate(props: EditFormGateProps) {
  const editLink = useSearchParams().get('edit') === 'true';
  return editLink ? <EditFormGate {...props} /> : props.children;
}
