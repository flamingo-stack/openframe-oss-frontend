'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, LoadingWhen, Tag, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  devicePrimaryUserSectionQuery$data,
  devicePrimaryUserSectionQuery as DevicePrimaryUserSectionQueryType,
} from '@/__generated__/devicePrimaryUserSectionQuery.graphql';
import { useClientIdentityGate } from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import {
  canSetMachineUse,
  howItBecameTheirs,
  machineName,
  machineUseTag,
  spareLine,
} from '@/app/(app)/users/utils/primary-user-presentation';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ContentErrorBoundary, SectionLoadError, useRetryKey } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { FreeMachineUse, MachineUse } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { routes } from '@/lib/routes';
import { useSetMachineUse } from '../hooks/use-set-machine-use';

/**
 * The primary user of a device and its mark (17tkuw6e7w4; CONTRACT.md 0.15 t6, "Device"): who the device is for, how
 * it became theirs, or that it is spare, shared, or that nobody decided. Mark as Spare / Shared only on a device with
 * no primary user (`MACHINE_HAS_PRIMARY_USER` otherwise); the person is given or taken a device on their own page.
 * Read on its own, behind `client-identity`: the device page's own read does not have these fields where it is off.
 *
 * TODO(FE question #6, PM and design): the older Figma "openframe - users" draws a Users tab and a PRIMARY badge here.
 * Unanswered; this follows the contract's rows (no frame draws them).
 */
const devicePrimaryUserSectionQuery = graphql`
  query devicePrimaryUserSectionQuery($machineId: String!) {
    device(machineId: $machineId) {
      id
      machineId
      nickname
      displayName
      hostname
      use
      spareSince
      organization {
        name
      }
      primaryUser {
        source
        setAt
        setBy {
          firstName
          lastName
          email
        }
        person {
          id
          displayName
        }
      }
    }
  }
`;

type Machine = NonNullable<devicePrimaryUserSectionQuery$data['device']>;

const SECTION_TITLE = 'Primary User';

function Frame({
  tag,
  actions,
  children,
}: {
  tag?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-s)]" aria-label={SECTION_TITLE}>
      <div className="flex min-w-0 items-center justify-between gap-[var(--spacing-system-s)]">
        <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
          <p className="text-ods-text-secondary text-h5">{SECTION_TITLE}</p>
          {tag}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-[var(--spacing-system-xs)]">{actions}</div>}
      </div>
      <div className="flex flex-col gap-[var(--spacing-system-s)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-sf)] content-md:flex-row content-md:p-[var(--spacing-system-m)]">
        {children}
      </div>
    </section>
  );
}

/** Spare / Shared: the other one of the two, and both on a device nobody decided on. Manage on Devices (RBAC). */
function UseActions({ machine }: { machine: Machine }) {
  const { setUse, setting } = useSetMachineUse({ machineId: machine.machineId, name: machineName(machine) });
  const requires = usePermissionRequirement('DEVICES_MANAGE');
  if (!canSetMachineUse(machine.use)) return null;
  const disabled = setting || isUnmet(requires);
  return (
    <>
      {machine.use !== MachineUse.SPARE && (
        <RequirementTooltip requires={requires}>
          <Button variant="outline" size="small" disabled={disabled} onClick={() => setUse(FreeMachineUse.SPARE)}>
            Mark as Spare
          </Button>
        </RequirementTooltip>
      )}
      {machine.use !== MachineUse.SHARED && (
        <RequirementTooltip requires={requires}>
          <Button variant="outline" size="small" disabled={disabled} onClick={() => setUse(FreeMachineUse.SHARED)}>
            Mark as Shared
          </Button>
        </RequirementTooltip>
      )}
    </>
  );
}

/** What the device is when nobody is its primary user. */
const NO_PRIMARY_USER_LINES = {
  [MachineUse.SPARE]: machine => spareLine(machine.use, machine.spareSince, machine.organization?.name ?? null),
  [MachineUse.SHARED]: () => 'Shared on purpose: nobody is its primary user, and it is not offered as a spare.',
  [MachineUse.UNASSIGNED]: () => 'Nobody decided, and the directory names nobody.',
} satisfies Record<Exclude<MachineUse, typeof MachineUse.PRIMARY_USER>, (machine: Machine) => string>;

function PrimaryUserBody({ machine }: { machine: Machine }) {
  const tag = machineUseTag(machine.use);
  const primaryUser = machine.primaryUser;
  return (
    <Frame tag={<Tag label={tag.label} variant={tag.variant} />} actions={<UseActions machine={machine} />}>
      {primaryUser ? (
        <>
          <div className="min-w-0 flex-1">
            <InfoCell
              label="Person"
              value={
                <Link
                  href={routes.users.details(primaryUser.person.id)}
                  className="text-ods-accent underline hover:opacity-80"
                >
                  {primaryUser.person.displayName}
                </Link>
              }
            />
          </div>
          <div className="min-w-0 flex-[2]">
            <InfoCell
              label="How it became theirs"
              value={howItBecameTheirs(primaryUser.source, primaryUser.setBy, primaryUser.setAt)}
            />
          </div>
        </>
      ) : (
        <InfoCell
          label="No primary user"
          value={presentationFor(NO_PRIMARY_USER_LINES, machine.use)?.(machine) ?? null}
        />
      )}
    </Frame>
  );
}

function PrimaryUserQuery({ machineId }: { machineId: string }) {
  const retryKey = useRetryKey();
  const { device } = useLazyLoadQuery<DevicePrimaryUserSectionQueryType>(
    devicePrimaryUserSectionQuery,
    { machineId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  if (!device) return null;
  return <PrimaryUserBody machine={device} />;
}

/** In a loading scope the section draws its frame and a loading line, and reads nothing. */
function PrimaryUserReader({ machineId }: { machineId: string | null }) {
  const loading = useLoadingScope();
  if (loading || !machineId) {
    return (
      <Frame tag={<Tag label="" loading />}>
        <InfoCell label="Person" value={null} />
      </Frame>
    );
  }
  return <PrimaryUserQuery machineId={machineId} />;
}

/** The section's one boundary: the reader draws its own loading form in the scope it opens. */
function PrimaryUserLoading({ machineId }: { machineId: string | null }) {
  return (
    <LoadingSuspense label="Loading the primary user">
      <PrimaryUserReader machineId={machineId} />
    </LoadingSuspense>
  );
}

/**
 * The section on the device's Overview: drawn while the client identity gate is on, in its loading form while the gate
 * (or the device) is read, not at all once the gate answered off. A failed read costs this section only.
 */
export function DevicePrimaryUserSection({ machineId }: { machineId: string | null }) {
  const gate = useClientIdentityGate();
  if (gate === 'off') return null;
  return (
    <ContentErrorBoundary
      fallback={retry => <SectionLoadError message="Couldn't read the primary user of this device." onRetry={retry} />}
    >
      <LoadingWhen loading={gate === 'loading'} label="Loading the primary user">
        <PrimaryUserLoading machineId={machineId} />
      </LoadingWhen>
    </ContentErrorBoundary>
  );
}
