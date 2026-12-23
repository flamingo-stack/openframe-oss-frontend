'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { type ActionRequirement, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { graphql } from 'react-relay';
import type { useDiskEncryptionCardQuery as UseDiskEncryptionCardQueryType } from '@/__generated__/useDiskEncryptionCardQuery.graphql';
import { useWindowsMdmProfilesGate } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { MdmDeviceAction } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import type { Device } from '../../types/device.types';
import { isWindowsDevice } from '../../utils/device-action-utils';
import { type RecoveryKey, RecoveryKeyDialog, useRevealRecoveryKey } from '../components/recovery-key-dialog';
import {
  DISK_ENCRYPTION_ROW,
  type DiskEncryptionCard,
  diskEncryptionCard,
  type DiskEncryptionTone,
} from '../utils/disk-encryption-card';
import { useLastKnown } from './use-last-known';
import { useWindowsMdmGate } from './use-windows-mdm-gate';

const useDiskEncryptionCardQuery = graphql`
  query useDiskEncryptionCardQuery($machineId: String!, $list: Boolean!) {
    device(machineId: $machineId) @include(if: $list) {
      machineId
      mdm {
        status
        actions {
          action
          available
        }
        wipe {
          wipedAt
        }
        diskEncryption {
          state
          bitLockerOn
          error
          drive
          protectors
          keyProtectorId
          recoveryKeyStored
          recoveryKeyStoredAt
          recoveryKeyLastViewedAt
          recoveryKeyLastViewedBy
        }
      }
    }
  }
`;

/** The Security tab's Disk Encryption card as Windows MDM reports it, ready to draw. */
export interface MdmDiskEncryptionCard {
  /** Its values are still read: drawn in the loading form, every value a bar. */
  readonly loading: boolean;
  readonly alert: ReactNode;
  readonly description?: string;
  readonly rows: ReadonlyArray<{ label: string; value: ReactNode; status?: DiskEncryptionTone }>;
}

/** While the card is read: the rows every state draws. */
const LOADING_CARD: MdmDiskEncryptionCard = {
  loading: true,
  alert: null,
  rows: [DISK_ENCRYPTION_ROW.status, DISK_ENCRYPTION_ROW.drive, DISK_ENCRYPTION_ROW.requiredBy].map(label => ({
    label,
    value: '',
  })),
};

function drawnCard(
  { alert, description, rows }: DiskEncryptionCard,
  showKey: () => void,
  revealing: boolean,
  // The Disk encryption page lives among the configuration profiles (`windows-mdm-profiles`).
  profilesOn: boolean,
  // Revealing the key is an audited change the backend guards with Manage on Devices (RBAC).
  requires: ActionRequirement,
): MdmDiskEncryptionCard {
  return {
    loading: false,
    alert: alert && <AttentionAlert variant={alert.variant} title={alert.title} description={alert.description} />,
    description: description ?? undefined,
    rows: rows.map(({ label, value, tone, action }) => ({
      label,
      status: tone,
      value:
        action === 'reveal-key' ? (
          <RequirementTooltip requires={requires}>
            <Button
              type="button"
              variant="link"
              size="wrap"
              data-state="active"
              onClick={showKey}
              disabled={revealing || isUnmet(requires)}
            >
              {value}
            </Button>
          </RequirementTooltip>
        ) : action === 'open-disk-encryption' && profilesOn ? (
          <Link href={routes.monitoring.diskEncryption} className="text-ods-accent hover:underline">
            {value}
          </Link>
        ) : (
          value
        ),
    })),
  };
}

/**
 * The Disk Encryption card of a Windows PC while Windows MDM is on (`windows-mdm`), read apart from the device: it
 * replaces the device's own encryption row and never shows beside it. Null off Windows, with the flag off, or for a
 * PC MDM does not manage: the tab keeps that row.
 */
export function useDiskEncryptionCard(device: Device | null): {
  card: MdmDiskEncryptionCard | null;
  dialogs: ReactNode;
} {
  const gate = useWindowsMdmGate();
  const profilesGate = useWindowsMdmProfilesGate();
  const { reveal, isRevealing } = useRevealRecoveryKey();
  const revealRequires = usePermissionRequirement('DEVICES_MANAGE');
  const [shownKey, setShownKey] = useState<{ machineId: string; key: RecoveryKey } | null>(null);

  const machineId = device?.machineId ?? '';
  // A key belongs to the device it was asked for: the page moving to another device drops it, and a late answer for
  // the previous one is never shown on this one.
  if (shownKey && shownKey.machineId !== machineId) setShownKey(null);
  const windows = !!device && isWindowsDevice(device) && machineId !== '';
  const enabled = gate === 'on' && windows;
  // Asked on every visit: BitLocker moves on its own as the PC checks in (Pending, Encrypting, Encrypted). The last
  // answer is drawn meanwhile, so switching back to the tab does not move what is under the card.
  const { data, isLoading, refetch } = useNonSuspendingQuery<UseDiskEncryptionCardQueryType>(
    useDiskEncryptionCardQuery,
    { machineId, list: true },
    enabled,
    'store-and-network',
  );
  // The query keeps its last answer until the next lands: another device's answer is never drawn on this one.
  const answer = data.device?.machineId === machineId ? (data.device.mdm ?? null) : null;
  // Undefined, not null: a record only another query has filled says nothing of the encryption.
  const mdm = useLastKnown(machineId, answer?.diskEncryption === undefined ? null : answer);

  const showKey = () =>
    reveal(machineId, key => {
      setShownKey({ machineId, key });
      // Last viewed is now this view; a failed read leaves the card as it was.
      void refetch().catch(() => undefined);
    });
  const dialogs = (
    <RecoveryKeyDialog
      open={shownKey?.machineId === machineId}
      onClose={() => setShownKey(null)}
      recoveryKey={shownKey?.machineId === machineId ? shownKey.key : null}
    />
  );

  if (!device || !windows || gate === 'off') return { card: null, dialogs };
  if (gate === 'loading' || isLoading) return { card: LOADING_CARD, dialogs };
  const card =
    mdm &&
    diskEncryptionCard(
      {
        status: mdm.status,
        wipedAt: mdm.wipe?.wipedAt,
        canViewKey: mdm.actions.some(
          ({ action, available }) => action === MdmDeviceAction.VIEW_RECOVERY_KEY && available,
        ),
        encryption: mdm.diskEncryption
          ? {
              state: mdm.diskEncryption.state,
              bitLockerOn: mdm.diskEncryption.bitLockerOn,
              error: mdm.diskEncryption.error,
              drive: mdm.diskEncryption.drive,
              protectors: mdm.diskEncryption.protectors,
              keyProtectorId: mdm.diskEncryption.keyProtectorId,
              recoveryKeyStored: mdm.diskEncryption.recoveryKeyStored,
              recoveryKeyStoredAt: mdm.diskEncryption.recoveryKeyStoredAt,
              recoveryKeyLastViewedAt: mdm.diskEncryption.recoveryKeyLastViewedAt,
              recoveryKeyLastViewedBy: mdm.diskEncryption.recoveryKeyLastViewedBy,
            }
          : null,
      },
      { deviceName: getDeviceName(device) || 'This device', organization: device.organization },
    );
  return { card: card ? drawnCard(card, showKey, isRevealing, profilesGate === 'on', revealRequires) : null, dialogs };
}
