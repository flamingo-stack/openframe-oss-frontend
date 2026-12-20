import {
  type TextLinesByBreakpoint,
  TextLinesByBreakpointSkeleton,
} from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';

/** One text of Mingo's incident summary, or in a loading scope the bars that stand for it. */
export function IncidentMingoSummaryText({ text, lines }: { text?: string; lines: TextLinesByBreakpoint }) {
  return useLoadingScope() ? <TextLinesByBreakpointSkeleton as="span" lines={lines} /> : text;
}
