'use client';

import { PathsDisplay, WarningBlock } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { OSPlatformId } from '@flamingo-stack/openframe-frontend-core/utils';
import { useClientDownload } from '../hooks/use-client-download';
import { buildDoctorCommand } from '../utils/device-command-utils';

interface DoctorModeWarningProps {
  platform: OSPlatformId;
}

/**
 * Add device's "Device not appearing or stuck pending?": a command that downloads the client from this tenant, the
 * same download as the install command, and runs its `doctor` health check (CU-17tkuw6f2ab). It needs no
 * registration secret, so it never waits for one.
 */
export function DoctorModeWarning({ platform }: DoctorModeWarningProps) {
  const { copy } = useCopyToClipboard({
    successTitle: 'Command copied',
    successDescription: 'Doctor command copied to clipboard',
    errorTitle: 'Copy failed',
    errorDescription: 'Could not copy command',
  });
  const { downloadBaseUrl, machineId, rotateMachineId } = useClientDownload();
  const command = buildDoctorCommand({ platform, downloadBaseUrl, machineId });

  const copyCommand = (text: string) => {
    void copy(text);
    // The copied command carries this id; the one now on screen gets a fresh one, as the install command does.
    rotateMachineId();
  };

  return (
    <WarningBlock title="Device not appearing or stuck pending?">
      <p className="text-ods-text-primary text-h4">
        Run the doctor command to diagnose installation issues and repair the agent. It works even if the agent
        didn&apos;t install correctly.
      </p>
      <PathsDisplay paths={[command]} onCopyPath={copyCommand} />
    </WarningBlock>
  );
}
