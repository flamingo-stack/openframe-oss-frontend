'use client';

import { Button, ModalV2Content } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { turnOnForAllPreviewQuery as TurnOnForAllPreviewQueryType } from '@/__generated__/turnOnForAllPreviewQuery.graphql';
import { pluralize } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { CantManageDevicesTable } from '../cant-manage-devices-table';
import { ModalConfirmFooter } from '../modal-confirm-footer';
import { ModalTable } from '../modal-table';
import { useTurnOnForAll } from '../use-turn-on-for-all';
import { TURN_ON_FOR_ALL_LABEL, TURN_ON_TARGET_COLUMNS, turnOnTargetRowId } from './turn-on-target-columns';
import { readTurnOnTarget, turnOnIntro, turnOnSummary } from './turn-on-targets';

/**
 * What Turn On for All would do: the policies the devices go to, new ones made with the defaults, and the devices that
 * stay out, those OpenFrame can't manage listed with why (design U1d). The devices that join are counts per policy: the
 * backend does not list them yet.
 */
const turnOnForAllPreviewQuery = graphql`
  query turnOnForAllPreviewQuery($organizationIds: [String!]) {
    osUpdatePolicyTurnOnPreview(organizationIds: $organizationIds) {
      targets {
        ...turnOnTargets_target
      }
      notManageableDeviceCount
      notManageableDevices {
        ...cantManageDevicesTable_devices
      }
      productTypeNotReportedDeviceCount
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
  const { turnOn, isTurningOn } = useTurnOnForAll(() => {
    onTurnedOn();
    onClose();
  });
  const notManageable = preview.notManageableDeviceCount;
  const notReported = preview.productTypeNotReportedDeviceCount;

  return (
    <>
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-m)]">
        {targets.length === 0 ? (
          <p className="text-ods-text-secondary text-h6">Every device OpenFrame can manage already has auto-update.</p>
        ) : (
          <>
            <p className="text-ods-text-secondary text-h6">{turnOnIntro(targets)}</p>
            <h3 className="text-ods-text-primary text-h4">{pluralize(added, 'device')} get auto-update</h3>
            <ModalTable rows={targets} columns={TURN_ON_TARGET_COLUMNS} getRowId={turnOnTargetRowId} />
          </>
        )}
        {notManageable > 0 && (
          <>
            <h3 className="text-ods-text-primary text-h4">
              {pluralize(notManageable, 'device')} stay out: OpenFrame can&apos;t manage{' '}
              {notManageable === 1 ? 'it' : 'them'}
            </h3>
            <CantManageDevicesTable devices={preview.notManageableDevices} />
          </>
        )}
        {notReported > 0 && (
          <p className="text-ods-text-secondary text-h6">
            {pluralize(notReported, 'device')} stay out: their agent doesn&apos;t report whether{' '}
            {notReported === 1 ? 'it is' : 'they are'} a workstation or a server.
          </p>
        )}
        <p className="text-ods-text-secondary text-h6">
          You can change the policies later in{' '}
          <Button
            variant="link"
            size="compact"
            className="underline underline-offset-2"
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
        disabled={targets.length === 0}
        busy={isTurningOn}
        onConfirm={() => turnOn(organizationIds, { description: turnOnSummary(targets) })}
      />
    </>
  );
}
