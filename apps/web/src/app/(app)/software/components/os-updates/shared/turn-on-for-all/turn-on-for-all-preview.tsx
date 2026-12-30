'use client';

import { Button, ModalV2Content } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { turnOnForAllPreviewQuery as TurnOnForAllPreviewQueryType } from '@/__generated__/turnOnForAllPreviewQuery.graphql';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { pluralize } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { CANT_MANAGE_COLUMNS, CantManageDevicesTable } from '../cant-manage-devices-table';
import { ModalConfirmFooter } from '../modal-confirm-footer';
import { ModalTable } from '../modal-table';
import { useTurnOnForAll } from '../use-turn-on-for-all';
import {
  ADDED_DEVICE_COLUMNS,
  addedDeviceHref,
  addedDeviceRowId,
  addedDeviceRows,
  TURN_ON_FOR_ALL_LABEL,
} from './added-device-columns';
import { nothingToAddNote, readTurnOnTarget, turnOnIntro, turnOnSummary } from './turn-on-targets';

/**
 * What Turn On for All would do: the devices that join, each with the policy that takes it (new ones made with the
 * defaults), and the devices that stay out, those OpenFrame can't manage listed with why (design U1d).
 */
const turnOnForAllPreviewQuery = graphql`
  query turnOnForAllPreviewQuery($organizationIds: [String!]) {
    osUpdatePolicyTurnOnPreview(organizationIds: $organizationIds) {
      targets {
        ...turnOnTargets_target
        ...addedDeviceColumns_target
      }
      notManageableDeviceCount
      notManageableDevices {
        ...cantManageDevicesTable_devices
      }
      productTypeNotReportedDeviceCount
    }
    osUpdateSettings {
      addNewDevicesAutomatically
    }
    osUpdatePolicies {
      id
    }
  }
`;

interface TurnOnForAllPreviewProps {
  organizationIds: readonly string[];
  onClose: () => void;
  onTurnedOn: () => void;
}

export function TurnOnForAllPreview({ organizationIds, onClose, onTurnedOn }: TurnOnForAllPreviewProps) {
  const data = useLazyLoadQuery<TurnOnForAllPreviewQueryType>(
    turnOnForAllPreviewQuery,
    { organizationIds: organizationIds.length > 0 ? [...organizationIds] : null },
    { fetchPolicy: 'network-only' },
  );
  const preview = data.osUpdatePolicyTurnOnPreview;
  const targets = preview.targets.map(readTurnOnTarget);
  const added = targets.reduce((sum, target) => sum + target.addedDeviceCount, 0);
  const rows = addedDeviceRows(preview.targets);
  const { turnOn, isTurningOn } = useTurnOnForAll(() => {
    onTurnedOn();
    onClose();
  });
  // A policy made here and the setting for new devices are for every customer; joining the policies there are is not.
  const everyCustomer = useEveryCustomerRequirement('SOFTWARE_MANAGE');
  const makesPolicy = targets.some(target => target.newPolicy);
  // No device to add, but new ones do not join yet: confirming turns that on. With no policy there is none to join.
  const hasPolicies = data.osUpdatePolicies.length > 0;
  const settingOnly = targets.length === 0 && hasPolicies && !data.osUpdateSettings.addNewDevicesAutomatically;
  const notManageable = preview.notManageableDeviceCount;
  const notReported = preview.productTypeNotReportedDeviceCount;

  return (
    <>
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-m)]">
        {targets.length === 0 ? (
          <p className="text-ods-text-secondary text-h6">{nothingToAddNote(hasPolicies, settingOnly)}</p>
        ) : (
          <>
            <p className="text-ods-text-secondary text-h6">{turnOnIntro(targets)}</p>
            <h3 className="text-ods-text-primary text-h4">{pluralize(added, 'device')} get auto-update</h3>
            <ModalTable
              rows={rows}
              columns={ADDED_DEVICE_COLUMNS}
              getRowId={addedDeviceRowId}
              rowHref={addedDeviceHref}
            />
            {added > rows.length && (
              <p className="text-ods-text-secondary text-h6">
                {`Showing the first ${pluralize(rows.length, 'device')} of ${added}.`}
              </p>
            )}
          </>
        )}
        {notManageable > 0 && (
          <>
            <h3 className="text-ods-text-primary text-h4">
              {pluralize(notManageable, 'device')} {notManageable === 1 ? 'stays' : 'stay'} out: OpenFrame can&apos;t
              manage {notManageable === 1 ? 'it' : 'them'}
            </h3>
            <CantManageDevicesTable devices={preview.notManageableDevices} columns={CANT_MANAGE_COLUMNS} />
          </>
        )}
        {notReported > 0 && (
          <p className="text-ods-text-secondary text-h6">
            {pluralize(notReported, 'device')} {notReported === 1 ? 'stays' : 'stay'} out: their agent doesn&apos;t
            report whether {notReported === 1 ? 'it is' : 'they are'} a workstation or a server.
          </p>
        )}
        <p className="text-ods-text-secondary text-h6">
          You can change the policies later in{' '}
          <Button
            variant="link"
            size="compact"
            noPaddingX
            // In the sentence's own line, as the coverage line's link is.
            className="h-auto align-baseline underline underline-offset-2"
            href={routes.software.osSettings}
          >
            Settings
          </Button>
          .
        </p>
      </ModalV2Content>
      <ModalConfirmFooter
        confirmLabel={TURN_ON_FOR_ALL_LABEL}
        onClose={onClose}
        disabled={targets.length === 0 && !settingOnly}
        busy={isTurningOn}
        requires={makesPolicy || settingOnly ? everyCustomer : undefined}
        onConfirm={() => turnOn(organizationIds, { description: turnOnSummary(targets) })}
      />
    </>
  );
}
