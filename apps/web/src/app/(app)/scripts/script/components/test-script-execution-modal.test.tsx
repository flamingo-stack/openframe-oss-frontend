import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, type FetchFunction, Network, RecordSource, Store } from 'relay-runtime';
import { expect, it, vi } from 'vitest';
import { useSessionHealthStore } from '@/lib/session-health';
import { type TestScriptExecution, TestScriptExecutionModal } from './test-script-execution-modal';

const { permissionGate, toast } = vi.hoisted(() => ({
  permissionGate: vi.fn<() => 'allowed' | 'denied'>(() => 'allowed'),
  toast: vi.fn(),
}));
vi.mock('react-relay', async importOriginal => {
  const [relay, query, mutation] = await Promise.all([
    importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>(),
    import('@/__generated__/testScriptExecutionModalQuery.graphql'),
    import('@/__generated__/useCancelExecutionMutation.graphql'),
  ]);
  return {
    ...relay.default,
    ...relay,
    graphql: (strings: TemplateStringsArray) => {
      if (strings[0]?.includes('testScriptExecutionModalQuery')) return query.default;
      if (strings[0]?.includes('useCancelExecutionMutation')) return mutation.default;
      throw new Error('Unexpected Relay operation');
    },
  };
});

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => true }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ usePermissionGate: permissionGate }));
vi.mock('@/app/components/shared/simple-modal', () => ({
  SimpleModal: ({ children, footer }: { children: ReactNode; footer: ReactNode }) => (
    <>
      {children}
      {footer}
    </>
  ),
}));

async function withExecutionModal(
  network: FetchFunction,
  assert: (container: HTMLElement, execution: TestScriptExecution) => Promise<void>,
) {
  vi.useFakeTimers();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const execution = {
    machineId: 'test-machine',
    executionId: 'test-execution',
    deviceName: 'Test device',
    scriptName: 'Test script',
    timeoutSeconds: 10,
  };
  const environment = new Environment({ network: Network.create(network), store: new Store(new RecordSource()) });

  try {
    await act(async () => {
      root.render(
        <RelayEnvironmentProvider environment={environment}>
          <TestScriptExecutionModal execution={execution} onClose={vi.fn()} onViewLogs={vi.fn()} />
        </RelayEnvironmentProvider>,
      );
    });
    await assert(container, execution);
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  }
}

function cancelButton(container: HTMLElement) {
  return Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Cancel Execution');
}

it('waits for the device result after the cancel request and shows the partial output', async () => {
  let commandExecution: { status: string; stdout: string | null; stderr: null; error: null } = {
    status: 'QUEUED',
    stdout: null,
    stderr: null,
    error: null,
  };
  const network = vi.fn<FetchFunction>(async operation => ({
    data:
      operation.operationKind === 'mutation'
        ? { cancelExecution: { executionId: 'test-execution' } }
        : { commandExecution },
  }));
  await withExecutionModal(network, async (container, execution) => {
    expect(container.textContent).toContain('Queued');
    expect(cancelButton(container)?.disabled).toBe(true);

    const partialOutput = 'Progress before cancellation';
    commandExecution = { ...commandExecution, status: 'RUNNING', stdout: partialOutput };
    await act(async () => vi.advanceTimersByTimeAsync(2000));

    expect(container.textContent).toContain('Running');
    expect(container.textContent).toContain(partialOutput);
    const button = cancelButton(container);
    expect(button).toBeDefined();
    await act(async () => button?.click());

    expect(network.mock.calls.map(([operation, variables]) => [operation.text, variables])).toContainEqual([
      expect.stringContaining('cancelExecution(input: $input)'),
      { input: { machineId: execution.machineId, executionId: execution.executionId } },
    ]);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cancellation requested' }));
    expect(container.textContent).toContain('Running');
    expect(container.textContent).not.toContain('Cancelled');
    expect(container.textContent).toContain(partialOutput);

    commandExecution = { ...commandExecution, status: 'CANCELLED' };
    await act(async () => vi.advanceTimersByTimeAsync(2000));

    expect(container.textContent).toContain('Cancelled');
    expect(container.textContent).toContain(partialOutput);
    expect(cancelButton(container)).toBeUndefined();
    const requestsAfterCompletion = network.mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(network).toHaveBeenCalledTimes(requestsAfterCompletion);
  });
});

it('stops polling an unconfirmed outcome after the deadline and retains the output', async () => {
  const partialOutput = 'Output from the last read';
  const network = vi.fn<FetchFunction>(async () => ({
    data: { commandExecution: { status: 'RUNNING', stdout: partialOutput, stderr: null, error: null } },
  }));
  await withExecutionModal(network, async (container, execution) => {
    expect(cancelButton(container)?.disabled).toBe(false);
    await act(async () => vi.advanceTimersByTimeAsync(execution.timeoutSeconds * 1000 + 15000));

    expect(container.textContent).toContain('The device has not confirmed the result.');
    expect(container.textContent).toContain(partialOutput);
    expect(container.textContent).not.toContain('Failed');
    expect(container.textContent).not.toContain('Cancelled');
    expect(cancelButton(container)).toBeUndefined();
    const requestsAfterDeadline = network.mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(network).toHaveBeenCalledTimes(requestsAfterDeadline);
  });
});

it('reads the result once more when the session recovers after the deadline', async () => {
  let status = 'RUNNING';
  const network = vi.fn<FetchFunction>(async () => ({
    data: { commandExecution: { status, stdout: 'Final output', stderr: null, error: null } },
  }));
  const initialHealth = useSessionHealthStore.getState();
  try {
    await withExecutionModal(network, async (container, execution) => {
      await act(async () => useSessionHealthStore.setState({ health: 'paused', pauseReason: 'transient' }));
      status = 'SUCCESS';
      await act(async () => vi.advanceTimersByTimeAsync(execution.timeoutSeconds * 1000 + 20000));
      await act(async () => useSessionHealthStore.setState(initialHealth, true));

      expect(container.textContent).not.toContain('The device has not confirmed the result.');
      expect(container.textContent).toContain('Final output');
      expect(cancelButton(container)).toBeUndefined();
    });
  } finally {
    useSessionHealthStore.setState(initialHealth, true);
  }
});

it('shows the read error instead of blaming the device when the last read fails', async () => {
  const network = vi.fn<FetchFunction>(async () => {
    throw new Error('Connection lost');
  });
  await withExecutionModal(network, async (container, execution) => {
    await act(async () => vi.advanceTimersByTimeAsync(execution.timeoutSeconds * 1000 + 15000));

    expect(cancelButton(container)).toBeUndefined();
    expect(container.textContent).toContain('Connection lost');
    expect(container.textContent).not.toContain('The device has not confirmed the result.');
  });
});

it('keeps waiting when a read does not find the execution yet', async () => {
  const running = { status: 'RUNNING', stdout: 'Progress so far', stderr: null, error: null };
  let commandExecution: typeof running | null = null;
  const network = vi.fn<FetchFunction>(async () => ({ data: { commandExecution } }));
  await withExecutionModal(network, async container => {
    expect(container.textContent).toContain('Queued');
    expect(container.textContent).not.toContain('Execution not found');

    commandExecution = running;
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(container.textContent).toContain('Running');
    expect(cancelButton(container)?.disabled).toBe(false);

    commandExecution = null;
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(container.textContent).toContain('Running');
    expect(container.textContent).toContain('Progress so far');
    expect(cancelButton(container)?.disabled).toBe(false);
  });
});

it('says the execution was not found when no read finds it before the deadline', async () => {
  const network = vi.fn<FetchFunction>(async () => ({ data: { commandExecution: null } }));
  await withExecutionModal(network, async (container, execution) => {
    await act(async () => vi.advanceTimersByTimeAsync(execution.timeoutSeconds * 1000 + 15000));

    expect(container.textContent).toContain('Execution not found');
    expect(container.textContent).not.toContain('The device has not confirmed the result.');
    expect(cancelButton(container)).toBeUndefined();
    const requestsAfterDeadline = network.mock.calls.length;
    expect(requestsAfterDeadline).toBeGreaterThan(1);
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(network).toHaveBeenCalledTimes(requestsAfterDeadline);
  });
});

it('tells the technician when the cancel request is refused', async () => {
  const network = vi.fn<FetchFunction>(async operation =>
    operation.operationKind === 'mutation'
      ? { data: { cancelExecution: null }, errors: [{ message: 'Device not found' }] }
      : { data: { commandExecution: { status: 'RUNNING', stdout: null, stderr: null, error: null } } },
  );
  await withExecutionModal(network, async container => {
    await act(async () => cancelButton(container)?.click());

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Could not request cancellation', variant: 'destructive' }),
    );
    expect(cancelButton(container)?.disabled).toBe(false);
  });
});

it('does not request the execution when script-run management is denied', async () => {
  permissionGate.mockReturnValue('denied');
  const network = vi.fn<FetchFunction>(async () => ({ data: { commandExecution: null } }));
  try {
    await withExecutionModal(network, async container => {
      expect(network).not.toHaveBeenCalled();
      expect(cancelButton(container)).toBeUndefined();
    });
  } finally {
    permissionGate.mockReturnValue('allowed');
  }
});

it('stops after the backend refuses the result read', async () => {
  const network = vi.fn<FetchFunction>(async () => ({
    errors: [{ message: 'Access denied', extensions: { code: 'FORBIDDEN' } }],
  }));
  await withExecutionModal(network, async container => {
    expect(container.textContent).toContain('You do not have permission to view this execution.');
    expect(cancelButton(container)).toBeUndefined();
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(network).toHaveBeenCalledTimes(1);
  });
});
