'use client';

import type { ReactNode } from 'react';
import { AreaGate } from './area-gate';

/**
 * The gate of a MeshCentral page (remote desktop, terminal, files, watch live): Manage on Remote sessions, whatever the
 * role. No area gate stands above these pages (they are a device's), so View is asked first: "Read-only access" is said
 * only to someone who has it. They open a tunnel or ask the device's user for access on their own, so each of them also
 * waits for the loading scope.
 */
export function RemoteToolsGate({ children }: { children: ReactNode }) {
  return (
    <AreaGate permission="REMOTE_SESSIONS_VIEW">
      <AreaGate permission="REMOTE_SESSIONS_MANAGE">{children}</AreaGate>
    </AreaGate>
  );
}
