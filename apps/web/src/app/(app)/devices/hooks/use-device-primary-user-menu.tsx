'use client';

import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core';
import { getDeviceName, isArchiveLifecycle } from '@flamingo-stack/openframe-frontend-core/components/features';
import { UserXmarkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useEffect, useEffectEvent } from 'react';
import { graphql } from 'react-relay';
import type { useDevicePrimaryUserMenuQuery as UseDevicePrimaryUserMenuQueryType } from '@/__generated__/useDevicePrimaryUserMenuQuery.graphql';
import { useClientIdentityGate } from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { FreeMachineUse, MachineUse } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { sessionPollsAllowed } from '@/lib/session-poll';
import { useLastKnown } from '../mdm/hooks/use-last-known';
import type { Device } from '../types/device.types';
import { type DevicePrimaryUser, readDevicePrimaryUser } from '../utils/device-primary-user-fields';
import { useClearPrimaryUser } from './use-clear-primary-user';
import { SET_DEVICE_FAILED, useSetMachineUse } from './use-set-machine-use';

/** How often an open page reads the primary user again: as often as it reads the device (`useDeviceDetails`). */
export const PRIMARY_USER_POLL_MS = 10_000;

const useDevicePrimaryUserMenuQuery = graphql`
  query useDevicePrimaryUserMenuQuery($machineId: String!, $list: Boolean!) {
    device(machineId: $machineId) @include(if: $list) {
      machineId
      ...devicePrimaryUserFields_machine
    }
  }
`;

/** What the device card draws of the primary user: the answer, or that there is none yet, or that it failed. */
export type DevicePrimaryUserCard = DevicePrimaryUser | 'loading' | 'unread';

export interface DevicePrimaryUserMenu {
  /** Remove Primary User, or the marks the device can take; empty until the answer lands. */
  items: ActionsMenuItem[];
  /**
   * Null while client identity is off: the card is drawn without a primary user. `unanswered` until its flag says:
   * the card may still be either, and draws only what both have.
   */
  card: DevicePrimaryUserCard | 'unanswered' | null;
}

const MARK_ITEMS = {
  [FreeMachineUse.SPARE]: {
    id: 'mark-as-spare',
    label: 'Mark as Spare',
    description: 'Offered first when a technician assigns a device.',
  },
  [FreeMachineUse.SHARED]: {
    id: 'mark-as-shared',
    label: 'Mark as Shared',
    description: 'On new tickets, nobody is suggested as the requester for this device.',
  },
} satisfies Record<FreeMachineUse, Pick<ActionsMenuItem, 'id' | 'label' | 'description'>>;

/** A device with a primary user takes no mark (`MACHINE_HAS_PRIMARY_USER`); there is no way back to "nobody decided". */
const MARKS_OFFERED = {
  [MachineUse.PRIMARY_USER]: [],
  [MachineUse.SPARE]: [FreeMachineUse.SHARED],
  [MachineUse.SHARED]: [FreeMachineUse.SPARE],
  [MachineUse.UNASSIGNED]: [FreeMachineUse.SPARE, FreeMachineUse.SHARED],
} satisfies Record<MachineUse, FreeMachineUse[]>;

/**
 * The device's primary user, read apart from the device while the client identity gate is on, by the id in the page's
 * address, so both are asked for together. `null` while the gate is off, `unanswered` until it answers.
 * Anyone can change it while the page is open, and Remove clears whoever it is by then, so it is read again every
 * `PRIMARY_USER_POLL_MS` while `mayPoll`, in a visible tab, a healthy session and an open subscription. A failed read
 * keeps the last answer.
 */
function useDevicePrimaryUserCard(machineId: string, mayPoll: boolean): DevicePrimaryUserMenu['card'] {
  const gate = useClientIdentityGate();
  const enabled = gate === 'on' && machineId !== '';
  const { data, isLoading, refetch } = useNonSuspendingQuery<UseDevicePrimaryUserMenuQueryType>(
    useDevicePrimaryUserMenuQuery,
    { machineId, list: true },
    enabled,
    'store-and-network',
  );

  // The query keeps showing its last answer until the next one lands: the page moving to another device must not draw
  // the previous one's person on it.
  const answer = enabled && data.device?.machineId === machineId ? data.device : null;
  // The page's other reads write the same record, and one that failed empties it for this one too.
  const known = useLastKnown(machineId, answer);

  const subscriptionOpen = useSubscriptionOpen();
  const polls = enabled && mayPoll && !isLoading && subscriptionOpen;
  const readAgain = useEffectEvent(() => {
    if (document.visibilityState !== 'visible' || !sessionPollsAllowed()) return;
    refetch().catch(() => undefined);
  });
  useEffect(() => {
    if (!polls) return undefined;
    const timer = setInterval(() => readAgain(), PRIMARY_USER_POLL_MS);
    return () => clearInterval(timer);
  }, [polls]);

  if (gate === 'loading') return 'unanswered';
  if (!enabled) return null;
  if (known) return readDevicePrimaryUser(known);
  return isLoading ? 'loading' : 'unread';
}

/**
 * The primary user on the device's page (17tkuw6hr64; Figma IAM, row 6): the header menu's own group, and what the
 * device card draws of it (`card`), from one read. Every item needs Manage on Devices (RBAC). A device in the Trash,
 * and a decommissioned one, gets no items: the backend refuses them as gone (`MACHINE_NOT_FOUND`).
 */
export function useDevicePrimaryUserMenu(
  machineId: string,
  device: Device | null | undefined,
  { iconSize }: { iconSize: string },
): DevicePrimaryUserMenu {
  const { toast } = useToast();
  const requires = usePermissionRequirement('DEVICES_MANAGE');
  const name = (device && getDeviceName(device)) || machineId;
  const { setUse, setting } = useSetMachineUse({ machineId, name });
  const { clear, clearing } = useClearPrimaryUser();
  const changing = setting || clearing;
  // Not on a page without the device: one that does not exist answers empty for good. Not beside a change either: a
  // read answered before it and landing after it would put the old state back.
  const card = useDevicePrimaryUserCard(machineId, !!device && !changing);

  if (!device || isArchiveLifecycle(device) || card === null || typeof card === 'string') return { items: [], card };

  const { person } = card;
  const remove = () =>
    clear({
      machineId,
      personId: person?.id ?? null,
      onCleared: () =>
        toast({
          title: 'Primary user removed',
          description: [person && `${person.name} is no longer the primary user.`, `${name} is a spare now.`]
            .filter(Boolean)
            .join(' '),
          variant: 'success',
        }),
      onFailed: reason => toast({ title: SET_DEVICE_FAILED, description: reason, variant: 'destructive' }),
    });

  const item = (own: Pick<ActionsMenuItem, 'id' | 'label' | 'description' | 'onClick'>): ActionsMenuItem => ({
    ...own,
    icon: <UserXmarkIcon className={cn(iconSize, !changing && requires.met && 'text-ods-text-secondary')} />,
    disabled: changing,
    requires,
  });

  const marks: readonly FreeMachineUse[] = presentationFor(MARKS_OFFERED, card.use) ?? [];
  const items = marks.map(use => item({ ...MARK_ITEMS[use], onClick: () => setUse(use) }));
  if (card.use === MachineUse.PRIMARY_USER) {
    items.push(
      item({
        id: 'remove-primary-user',
        label: 'Remove Primary User',
        description: `${name} becomes a spare.`,
        onClick: remove,
      }),
    );
  }
  return { items, card };
}
