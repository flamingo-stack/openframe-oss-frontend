'use client';

import {
  ExecutionStatusCell,
  ScriptExecutionResult,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect, useState } from 'react';
import { fetchQuery, graphql, useRelayEnvironment } from 'react-relay';
import type { testScriptExecutionModalQuery } from '@/__generated__/testScriptExecutionModalQuery.graphql';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { ScriptExecutionStatus } from '@/generated/schema-enums';
import { isAccessRefusal } from '@/lib/access';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { useSessionHealthStore } from '@/lib/session-health';
import { useCancelExecution } from '../../shared/hooks/use-cancel-execution';
import { executionOutput, isExecutionInFlight } from '../../shared/utils/execution-helpers';

const commandExecutionQuery = graphql`
  query testScriptExecutionModalQuery($machineId: String!, $executionId: ID!) {
    commandExecution(machineId: $machineId, executionId: $executionId) {
      status
      stdout
      stderr
      error
    }
  }
`;

const POLL_INTERVAL_MS = 2000;
const RESULT_GRACE_MS = 15000;

export interface TestScriptExecution {
  machineId: string;
  executionId: string;
  deviceName: string;
  scriptName: string;
  timeoutSeconds: number;
}

interface TestScriptExecutionModalProps {
  execution: TestScriptExecution;
  onClose: () => void;
  onViewLogs: () => void;
}

export function TestScriptExecutionModal({ execution, onClose, onViewLogs }: TestScriptExecutionModalProps) {
  const { machineId, executionId, deviceName, scriptName, timeoutSeconds } = execution;
  const environment = useRelayEnvironment();
  const subscriptionOpen = useSubscriptionOpen();
  const sessionHealthy = useSessionHealthStore(state => state.health === 'healthy');
  const permission = usePermissionGate('SCRIPT_RUNS_MANAGE');
  const { cancelExecution, isCancelling } = useCancelExecution();
  const [result, setResult] = useState<testScriptExecutionModalQuery['response']['commandExecution']>();
  const [readError, setReadError] = useState<string>();
  const [readRefused, setReadRefused] = useState(false);
  const [monitoringExpired, setMonitoringExpired] = useState(false);
  const canReadResult = permission === 'allowed' && !readRefused;
  const resultAccessDenied = permission === 'denied' || readRefused;
  const awaitingResult = result === undefined || isExecutionInFlight(result?.status);
  const resultUnavailable = awaitingResult && monitoringExpired;
  const inFlight = awaitingResult && !monitoringExpired;
  const output = result ? executionOutput({ stdout: result.stdout, stderr: result.stderr, error: result.error }) : null;

  useEffect(() => {
    if (!awaitingResult) return undefined;
    const timer = setTimeout(() => setMonitoringExpired(true), timeoutSeconds * 1000 + RESULT_GRACE_MS);
    return () => clearTimeout(timer);
  }, [awaitingResult, timeoutSeconds]);

  useEffect(() => {
    if (!canReadResult || !subscriptionOpen || !sessionHealthy || !inFlight) return undefined;

    let timer: ReturnType<typeof setTimeout>;
    let unsubscribe: (() => void) | undefined;

    function readResult() {
      const request = fetchQuery<testScriptExecutionModalQuery>(
        environment,
        commandExecutionQuery,
        { machineId, executionId },
        { fetchPolicy: 'network-only' },
      ).subscribe({
        next: data => {
          setReadError(undefined);
          setResult(data.commandExecution);
        },
        error: (error: unknown) => {
          if (isAccessRefusal(error)) {
            setReadRefused(true);
            return;
          }
          setReadError(getRelayErrorMessage(error, 'Could not load the execution result.'));
          scheduleRead();
        },
        complete: scheduleRead,
      });
      unsubscribe = () => request.unsubscribe();
    }

    function scheduleRead() {
      timer = setTimeout(readResult, POLL_INTERVAL_MS);
    }

    readResult();
    return () => {
      clearTimeout(timer);
      unsubscribe?.();
    };
  }, [canReadResult, environment, executionId, inFlight, machineId, sessionHealthy, subscriptionOpen]);

  return (
    <SimpleModal
      isOpen
      onClose={onClose}
      title="Test Script Execution"
      className="max-w-[600px]"
      contentClassName="min-h-0 overflow-y-auto"
      footer={
        <div className="flex flex-wrap gap-[var(--spacing-system-xs)]">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button variant="outline" onClick={onViewLogs}>
            View Logs
          </Button>
          {inFlight && canReadResult && (
            <Button
              variant="destructive"
              onClick={() => cancelExecution(machineId, executionId)}
              disabled={
                result?.status !== ScriptExecutionStatus.RUNNING || isCancelling || !sessionHealthy || !subscriptionOpen
              }
              loading={isCancelling}
            >
              Cancel execution
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-[var(--spacing-system-xs)]">
        <p className="text-ods-text-primary text-h4">
          {scriptName} on {deviceName}
        </p>
        <div role="status">
          {resultAccessDenied ? (
            <p>You do not have permission to view this execution.</p>
          ) : resultUnavailable ? (
            <p>The device has not confirmed the result.</p>
          ) : (
            <>
              {result === null ? (
                'Execution not found'
              ) : (
                <ExecutionStatusCell status={result?.status ?? ScriptExecutionStatus.QUEUED} />
              )}
              {readError && <p className="text-ods-text-secondary text-h5">{readError}</p>}
            </>
          )}
        </div>
        {canReadResult && result !== null && (
          <ScriptExecutionResult result={output} inFlight={inFlight} empty={EMPTY_VALUE} className="p-0" />
        )}
      </div>
    </SimpleModal>
  );
}
