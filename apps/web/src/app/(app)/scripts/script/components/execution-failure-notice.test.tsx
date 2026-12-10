import { SCRIPT_EXECUTION_FAILURE_REASON_HINTS } from '@flamingo-stack/openframe-frontend-core/components/features';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ExecutionFailureReason } from '@/generated/schema-enums';
import { ExecutionFailureNotice } from './execution-failure-notice';

const markup = (failureReason: string | null) =>
  renderToStaticMarkup(<ExecutionFailureNotice failureReason={failureReason} />).replaceAll('&#x27;', "'");

describe('ExecutionFailureNotice', () => {
  it('says why a failed run stopped and what to do next, as an alert', () => {
    const html = markup(ExecutionFailureReason.AGENT_TIMED_OUT);
    expect(html).toContain('role="alert"');
    expect(html).toContain('>Timed out<');
    expect(html).toContain(SCRIPT_EXECUTION_FAILURE_REASON_HINTS.AGENT_TIMED_OUT);
  });

  it('explains every reason the schema has', () => {
    for (const reason of Object.values(ExecutionFailureReason)) {
      expect(markup(reason)).toContain(SCRIPT_EXECUTION_FAILURE_REASON_HINTS[reason]);
    }
  });

  it('draws nothing for a run with no reason, or one the lib does not explain', () => {
    expect(markup(null)).toBe('');
    expect(markup('SOME_NEW_REASON')).toBe('');
  });
});
