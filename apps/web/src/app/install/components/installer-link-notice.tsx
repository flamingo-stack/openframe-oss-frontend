import type { ReactNode } from 'react';

/** The installer page when it offers no download: what happened, what to do, and the one action that helps. */
export function InstallerLinkNotice({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <>
      <header className="flex flex-col gap-[var(--spacing-system-xsf)]">
        <h1 className="text-ods-text-primary text-h2">{title}</h1>
        <p className="text-ods-text-secondary text-h4">{text}</p>
      </header>
      {children}
    </>
  );
}
