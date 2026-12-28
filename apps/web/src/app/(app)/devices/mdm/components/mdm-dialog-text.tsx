import type { ReactNode } from 'react';

/** The body text of the device's MDM modals, inside `MdmDialog`. */
export function MdmDialogText({ children }: { children: ReactNode }) {
  return <p className="text-ods-text-secondary text-h6">{children}</p>;
}
