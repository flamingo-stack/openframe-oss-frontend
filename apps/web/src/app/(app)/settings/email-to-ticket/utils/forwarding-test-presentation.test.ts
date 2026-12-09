import { describe, expect, it } from 'vitest';
import {
  ForwardingTestCheckKind,
  ForwardingTestCheckResult,
  ForwardingTestFailureReason,
  ForwardingTestState,
} from '@/generated/schema-enums';
import {
  type FailedTest,
  forwardingTestButtonLabel,
  forwardingTestChecks,
  forwardingTestFailure,
  forwardingTestTag,
} from './forwarding-test-presentation';

function failed(test: Partial<FailedTest>): FailedTest {
  return { failureReason: null, ndrStatus: null, evidence: null, notSent: false, ...test };
}

describe('forwardingTestTag', () => {
  it('has no tag before the first run and one per run state after it', () => {
    expect(forwardingTestTag(ForwardingTestState.IDLE)).toBeNull();
    expect(forwardingTestTag(ForwardingTestState.WAITING)).toEqual({
      label: 'Waiting for the test email',
      tone: 'waiting',
    });
    expect(forwardingTestTag(ForwardingTestState.PASSED)?.tone).toBe('success');
    expect(forwardingTestTag(ForwardingTestState.FAILED)?.tone).toBe('error');
    expect(forwardingTestTag('SOMETHING_NEW')).toBeNull();
  });
});

describe('forwardingTestButtonLabel', () => {
  it('sends a test first and sends again after', () => {
    expect(forwardingTestButtonLabel(ForwardingTestState.IDLE)).toBe('Send Test Email');
    expect(forwardingTestButtonLabel(ForwardingTestState.FAILED)).toBe('Send Again');
    expect(forwardingTestButtonLabel(ForwardingTestState.PASSED)).toBe('Send Again');
  });
});

describe('forwardingTestFailure', () => {
  it('explains the Microsoft 365 block of outside forwarding', () => {
    const failure = forwardingTestFailure(
      failed({ failureReason: ForwardingTestFailureReason.FORWARDING_BOUNCED, ndrStatus: '5.7.520', evidence: 'x' }),
    );
    expect(failure.title).toBe("The test email didn't come back");
    expect(failure.description).toMatch(/^5\.7\.520: your organisation blocks forwarding/);
  });

  it('quotes the delivery report of any other bounce', () => {
    const failure = forwardingTestFailure(
      failed({
        failureReason: ForwardingTestFailureReason.FORWARDING_BOUNCED,
        ndrStatus: '5.1.1',
        evidence: ' Mailbox does not exist ',
      }),
    );
    expect(failure.description).toBe('5.1.1: Mailbox does not exist');
  });

  it('says tests are stopped when the test email was never sent', () => {
    const failure = forwardingTestFailure(
      failed({
        failureReason: ForwardingTestFailureReason.FORWARDING_BOUNCED,
        evidence: 'Inactive recipient',
        notSent: true,
      }),
    );
    expect(failure.description).toMatch(/^Tests to the support address are stopped/);
  });

  it('has a sentence for every failure reason', () => {
    for (const reason of Object.values(ForwardingTestFailureReason)) {
      const failure = forwardingTestFailure(failed({ failureReason: reason }));
      expect(failure.title).not.toBe('');
      expect(failure.description).not.toBe('');
    }
  });
});

describe('forwardingTestFailure on the Mailbox page (QA Q7)', () => {
  it('keeps the setup copy pointing at the steps', () => {
    expect(
      forwardingTestFailure(failed({ failureReason: ForwardingTestFailureReason.NOTHING_ARRIVED })).description,
    ).toBe(
      'Nothing arrived within a minute. Forwarding may be off, go to another address, or be blocked for outside addresses by your organisation. Check steps 1 and 2, then test again.',
    );
  });

  it('names the forwarding rule, the address and the spam folder instead of steps', () => {
    const { description } = forwardingTestFailure(
      failed({ failureReason: ForwardingTestFailureReason.NOTHING_ARRIVED }),
      'mailbox',
    );
    expect(description).toMatch(/forwarding rule/);
    expect(description).toMatch(/Forwards to/);
    expect(description).toMatch(/spam folder/);
    expect(description).not.toMatch(/step \d/);
  });

  it('never points at steps for any reason or bounce', () => {
    const tests = [
      ...Object.values(ForwardingTestFailureReason).map(reason => failed({ failureReason: reason })),
      failed({ failureReason: ForwardingTestFailureReason.FORWARDING_BOUNCED, ndrStatus: '5.7.520' }),
      failed({ failureReason: ForwardingTestFailureReason.FORWARDING_BOUNCED, evidence: 'No such user' }),
      failed({ failureReason: ForwardingTestFailureReason.FORWARDING_BOUNCED, notSent: true }),
      failed({ failureReason: 'SOMETHING_NEW' as FailedTest['failureReason'] }),
    ];
    for (const test of tests) {
      expect(forwardingTestFailure(test, 'mailbox').description).toMatch(/Check Forwarding\.$/);
    }
  });
});

describe('forwardingTestChecks', () => {
  it('lists the checks in the order the test makes them, each with its outcome', () => {
    expect(
      forwardingTestChecks([
        { kind: ForwardingTestCheckKind.ORIGINAL_SENDER_KEPT, result: ForwardingTestCheckResult.UNKNOWN },
        { kind: ForwardingTestCheckKind.CAME_BACK, result: ForwardingTestCheckResult.FAILED },
        { kind: ForwardingTestCheckKind.SENT, result: ForwardingTestCheckResult.PASSED },
      ]).map(({ label, outcome }) => [label, outcome]),
    ).toEqual([
      ['Test email sent', 'passed'],
      ['Came back through forwarding', 'failed'],
      ['Original sender kept', 'unknown'],
    ]);
  });
});
