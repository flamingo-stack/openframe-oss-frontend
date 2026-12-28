import { describe, expect, it } from 'vitest';
import { ExecutionFailureReason, ScriptExecutionStatus } from '@/generated/schema-enums';
import { executionFailureReasonLabel, executionStatusLabel, executionStatusVariant } from './execution-helpers';

describe('execution status and failure reason labels', () => {
  it('tells a script’s own error from a run OpenFrame could not finish', () => {
    expect(executionStatusLabel(ScriptExecutionStatus.SCRIPT_ERROR)).toBe('Script error');
    expect(executionStatusVariant(ScriptExecutionStatus.SCRIPT_ERROR)).toBe('error');
    expect(executionStatusLabel(ScriptExecutionStatus.FAILED)).toBe('Failed');
  });

  it('labels every failure reason the schema has', () => {
    for (const reason of Object.values(ExecutionFailureReason)) {
      expect(executionFailureReasonLabel(reason)).not.toBe(reason);
    }
    expect(executionFailureReasonLabel(ExecutionFailureReason.AGENT_TIMED_OUT)).toBe('Timed out');
  });

  it('reads no reason as none, and one this build does not know as its raw value', () => {
    expect(executionFailureReasonLabel(null)).toBeUndefined();
    expect(executionFailureReasonLabel(undefined)).toBeUndefined();
    expect(executionFailureReasonLabel('SOME_NEW_REASON')).toBe('SOME_NEW_REASON');
  });
});
